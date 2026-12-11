import { strFromU8, unzipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { buildSundayEpub } from '@/lib/jobs/sunday-epub';
import { runSundayEmailJob, type SundayEmailDeps } from '@/lib/jobs/sunday-email';
import type { DailyReadings } from '@/lib/types';

const SAT = new Date('2026-10-24T13:00:00Z');
const SUNDAY = '2026-10-25';
const readings: DailyReadings = {
  date: SUNDAY,
  feast: 'Thirtieth Sunday in Ordinary Time',
  lectionary: '148',
  sections: [
    { kind: 'reading1', title: 'Reading 1', citation: 'Ex 22:20-26', text: 'Thus says the Lord' },
    { kind: 'gospel', title: 'Gospel', citation: 'Mt 22:34-40', text: 'You shall love the Lord <your> God\nwith all your heart.', verses: [{ at: 0, chapter: 22, verse: 37 }] },
  ],
  sourceUrl: 'https://bible.usccb.org/bible/readings/102526.cfm',
  fetchedAt: SAT.toISOString(),
};
const content = {
  sunday: SUNDAY,
  readings,
  reflection: 'Love is the whole law.',
  questions: ['Whom do I find hard to love?'],
  insights: { theology: 'One law', catechism: [{ paragraph: 2055, connection: 'Two commandments', text: 'When someone asks him, "Which commandment in the Law is the greatest?"' }], prayer: 'Pray' },
  study: { level: 'full' as const, readings: [{ index: 1, context: { who: 'Matthew', when: '', where: '', why: '' }, explanation: 'Two commands.', reflection: '' }] },
  bulletin: { sundayDate: SUNDAY, summary: { massTimes: ['Sun 9:00 AM'], confession: [], announcements: [{ title: 'Food drive', text: 'Cans & soup' }] } },
  siteUrl: 'https://x.test',
};

describe('buildSundayEpub', () => {
  it('makes a valid EPUB: mimetype first and stored, a package, and one chapter per reading', () => {
    const { filename, bytes } = buildSundayEpub(content, SAT);
    expect(filename).toBe('sunday-prep-2026-10-25.epub');
    // The first zip entry must be "mimetype", uncompressed (method 0).
    expect(strFromU8(bytes.slice(30, 38))).toBe('mimetype');
    expect(bytes[8] | (bytes[9] << 8)).toBe(0);
    const files = unzipSync(bytes);
    expect(strFromU8(files.mimetype)).toBe('application/epub+zip');
    expect(strFromU8(files['META-INF/container.xml'])).toContain('OEBPS/content.opf');
    const opf = strFromU8(files['OEBPS/content.opf']);
    expect(opf).toContain('Sunday prep: Thirtieth Sunday in Ordinary Time');
    expect(opf).toContain('2026-10-24T13:00:00Z');
    const nav = strFromU8(files['OEBPS/nav.xhtml']);
    for (const t of ['First Reading', 'Gospel', 'Short homily', 'Going deeper', 'Questions to pray with', 'From the bulletin']) expect(nav).toContain(t);
    const all = Object.entries(files)
      .filter(([k]) => k.endsWith('.xhtml'))
      .map(([, v]) => strFromU8(v))
      .join('\n');
    expect(all).toContain('&lt;your&gt;');
    expect(all).not.toContain('<your>');
    expect(all).toContain('<sup>22:37</sup>');
    expect(all).toContain('Study notes');
    expect(all).toContain('CCC 2055');
    expect(all).toContain('Cans &amp; soup');
    expect(all).toContain('<blockquote><p>When someone asks him, &quot;Which commandment');
  });

  it('gives every section its own chapter, grouped and nested in the table of contents', () => {
    const files = unzipSync(buildSundayEpub(content, SAT).bytes);
    const nav = strFromU8(files['OEBPS/nav.xhtml']);
    const toc = nav.slice(nav.indexOf('<nav epub:type="toc"'), nav.indexOf('</nav>'));
    // Parts hold their chapters; chapters hold their sub-sections.
    expect(toc).toMatch(/<a href="ch02.xhtml">The readings<\/a><ol>\s*<li><a href="ch02.xhtml">First Reading<\/a><\/li>/);
    expect(toc).toContain('<a href="ch03.xhtml#study2">Study notes</a>');
    expect(toc).toMatch(/>Going deeper<\/a><ol>\s*<li><a href="ch\d+.xhtml">How the readings connect/);
    expect(toc).toMatch(/#ccc2055">CCC 2055</);
    for (const t of ['Catechism connections', 'Prayer prompt']) expect(toc).toContain(`>${t}</a>`);
    // The same nesting in the EPUB 2 table of contents, and the contents page in the reading order.
    const ncx = strFromU8(files['OEBPS/toc.ncx']);
    expect(ncx).toMatch(/<text>The readings<\/text><\/navLabel><content src="ch02.xhtml"\/><navPoint/);
    const opf = strFromU8(files['OEBPS/content.opf']);
    expect(opf).toMatch(/<itemref idref="ch1"\/>\s*<itemref idref="nav"\/>/);
    // No fixed font sizes or line heights on text, so the Kindle's own settings paginate it.
    const css = strFromU8(files['OEBPS/style.css']);
    expect(css).not.toMatch(/line-height:\s*1|font-size:\s*\.[789]/);
    expect(css).toContain('page-break-after: avoid');
  });
});

function deps(over: Partial<SundayEmailDeps> = {}): SundayEmailDeps {
  return {
    getReadings: vi.fn(async () => readings),
    getReflection: vi.fn(async () => 'Homily'),
    getQuestions: vi.fn(async () => ['Q?']),
    latestBulletin: vi.fn(async () => null),
    getBulletinSummary: vi.fn(async () => null),
    send: vi.fn(async () => true),
    logRun: vi.fn(async () => {}),
    siteUrl: 'https://x.test',
    now: SAT,
    ...over,
  };
}

describe('runSundayEmailJob and the Kindle', () => {
  it('attaches the e-book to the email and sends it to the Kindle', async () => {
    const sendKindle = vi.fn(async () => true);
    const d = deps({ sendKindle });
    const res = await runSundayEmailJob(d);
    const email = vi.mocked(d.send).mock.calls[0][0];
    expect(email.attachments?.[0].filename).toBe('sunday-prep-2026-10-25.epub');
    expect(sendKindle).toHaveBeenCalledWith(expect.objectContaining({ filename: 'sunday-prep-2026-10-25.epub' }), 'Sunday prep: Thirtieth Sunday in Ordinary Time');
    expect(res.message).toContain('sent to Kindle');
    expect(d.logRun).toHaveBeenCalledWith('sunday-email', 'ok', expect.any(String));
  });

  it('still sends the email when the Kindle fails, and logs the failure', async () => {
    const d = deps({ sendKindle: vi.fn(async () => { throw new Error('SMTP refused'); }) });
    const res = await runSundayEmailJob(d);
    expect(res.status).toBe('sent');
    expect(d.logRun).toHaveBeenCalledWith('sunday-email', 'error', expect.stringContaining('Kindle failed: SMTP refused'));
  });
});
