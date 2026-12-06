import { addDays, formatDay, todayInChicago } from '@/lib/dates';
import { comingSunday, liturgicalDay } from '@/lib/liturgical/calendar';
import { defaultMass, massSections } from '@/lib/mass-options';
import type { BulletinSummary, CatechismConnection, DailyReadings, ReadingStudy, ReflectionInsights, Season, StudyGuide, VerseMark } from '@/lib/types';
import { verseRuns, withVerseLabels } from '@/lib/verses';
import { buildSundayEpub } from '@/lib/jobs/sunday-epub';

export interface SundayEmailContent {
  sunday: string;
  readings: DailyReadings | null;
  /** The short homily. */
  reflection: string | null;
  questions: string[] | null;
  insights?: ReflectionInsights | null;
  /** Study notes, shown under each reading. */
  study?: StudyGuide | null;
  /** The reader's personal reflection for the Sunday. */
  personal?: string | null;
  /** The newest bulletin, when it is this Sunday's or the one before. */
  bulletin: { sundayDate: string; summary: BulletinSummary | null } | null;
  siteUrl: string;
}

export interface Attachment {
  filename: string;
  content: Uint8Array;
}

export interface Email {
  subject: string;
  text: string;
  html: string;
  attachments?: Attachment[];
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Email clients ignore most CSS: a table layout with inline styles and web-safe fallbacks for the app's fonts.
const SERIF = "'Playfair Display', Georgia, 'Times New Roman', serif";
const BODY_SERIF = "Georgia, 'Times New Roman', serif";
const SANS = "'Source Sans 3', -apple-system, 'Segoe UI', Helvetica, Arial, sans-serif";
const INK = '#1A1A1A';
const MUTED = '#6B6B6B';
const GOLD = '#B8860B';
const GOLD_INK = '#8A6508';
const RULE = '#E8E4DA';

const SEASON_NAMES: Record<Season, string> = {
  advent: 'Advent',
  christmas: 'Christmas Time',
  ordinary: 'Ordinary Time',
  lent: 'Lent',
  triduum: 'Sacred Paschal Triduum',
  easter: 'Easter Time',
};

const smallCaps = (t: string, color = MUTED) =>
  `<p style="margin:0;font-family:${SANS};font-size:12px;line-height:1.5;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:${color}">${esc(t)}</p>`;
const aiNote = (t: string) => `<p style="margin:4px 0 14px;font-family:${SANS};font-size:13px;line-height:1.5;font-style:italic;color:${MUTED}">${esc(t)}</p>`;
const paras = (s: string, font = BODY_SERIF, size = 17, verses?: VerseMark[]) =>
  verseRuns(s, verses)
    .map((r) => (r.label ? verseSup(r.label) : '') + esc(r.text))
    .join('')
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 12px;font-family:${font};font-size:${size}px;line-height:1.65;color:${INK}">${p.trim().replace(/\n/g, '<br>')}</p>`)
    .join('');

/** A verse number before its verse: small gold sans-serif superscript. */
const verseSup = (label: string) =>
  `<sup style="font-family:${SANS};font-size:10px;font-weight:600;line-height:0;color:${GOLD_INK};margin-right:2px">${esc(label)}</sup>`;

/** One titled section of the card: a gold small-caps label over a rule, then its content. */
function section(title: string, content: string): string {
  return `<tr><td style="padding:28px 32px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td style="border-bottom:1px solid ${RULE};padding-bottom:8px">${smallCaps(title, GOLD_INK)}</td></tr></table>
<div style="height:14px;line-height:14px">&nbsp;</div>${content}</td></tr>`;
}

/** Label/value rows for the at-a-glance box. */
function glanceRows(rows: [string, string][]): string {
  return rows
    .map(
      ([k, v]) =>
        `<tr><td valign="top" style="padding:4px 12px 4px 0;font-family:${SANS};font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:${MUTED};white-space:nowrap">${esc(k)}</td><td valign="top" style="padding:4px 0;font-family:${SANS};font-size:15px;line-height:1.5;color:${INK}">${v}</td></tr>`,
    )
    .join('');
}

const list = (items: string[]) => items.map((t) => esc(t)).join('<br>');

const subhead = (t: string) =>
  `<p style="margin:14px 0 4px;font-family:${SANS};font-size:12px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:${MUTED}">${esc(t)}</p>`;

/** One reading's study notes, in a tinted box under the reading. */
function studyBox(st: ReadingStudy): string {
  const ctx = (['who', 'when', 'where', 'why'] as const)
    .filter((k) => st.context[k])
    .map((k) => `<strong>${k[0].toUpperCase()}${k.slice(1)}:</strong> ${esc(st.context[k])}`)
    .join('<br>');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 8px;background:#FAF8F3;border-left:3px solid ${GOLD};border-radius:4px"><tr><td style="padding:12px 16px">
${smallCaps('Study notes · written by AI', GOLD_INK)}
${ctx ? subhead('Context') + `<p style="margin:0;font-family:${SANS};font-size:15px;line-height:1.6;color:${INK}">${ctx}</p>` : ''}
${subhead('Explanation')}${paras(st.explanation, SANS, 15)}
${st.reflection ? subhead('Reflection') + paras(st.reflection, SANS, 15) : ''}
</td></tr></table>`;
}

/** One Catechism connection: the AI's sentence, then the paragraph's verbatim text quoted under it when known. */
function catechismHtml(x: CatechismConnection): string {
  const line = `<p style="margin:0 0 6px;font-family:${SANS};font-size:16px;line-height:1.6;color:${INK}"><strong>CCC ${x.paragraph}</strong> · ${esc(x.connection)}</p>`;
  if (!x.text) return line + '<div style="height:6px;line-height:6px">&nbsp;</div>';
  return `${line}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr><td style="border-left:2px solid ${GOLD};padding:2px 0 2px 14px">
<p style="margin:0;font-family:${BODY_SERIF};font-size:16px;line-height:1.65;color:${INK}">${esc(x.text)}</p>
<p style="margin:4px 0 0;font-family:${SANS};font-size:13px;color:${MUTED}">Catechism of the Catholic Church, ${x.paragraph}</p>
</td></tr></table>`;
}

/** Study notes as plain text. */
function studyText(st: ReadingStudy): string[] {
  const out = ['Study notes (written by AI):'];
  for (const k of ['who', 'when', 'where', 'why'] as const) if (st.context[k]) out.push(`${k[0].toUpperCase()}${k.slice(1)}: ${st.context[k]}`);
  out.push(`Explanation: ${st.explanation}`);
  if (st.reflection) out.push(`Reflection: ${st.reflection}`);
  return out;
}

/**
 * The Saturday email: the coming Sunday at a glance, every reading in full with its study notes, the short homily,
 * the deeper notes, the reader's own reflection, the questions, and the bulletin.
 */
export function buildSundayEmail(c: SundayEmailContent): Email {
  const day = formatDay(c.sunday);
  const title = c.readings?.feast || 'This Sunday';
  const lit = liturgicalDay(c.sunday);
  const link = `${c.siteUrl.replace(/\/$/, '')}/sunday?date=${c.sunday}`;
  const sections = c.readings ? massSections(c.readings.sections, defaultMass(c.readings.sections)) : [];
  const gospel = sections.find((s) => s.section.kind === 'gospel')?.section;
  const summary = c.bulletin?.summary;
  const bulletinDay = c.bulletin ? formatDay(c.bulletin.sundayDate) : '';
  const studyFor = (index: number) => c.study?.readings.find((r) => r.index === index);

  // Plain-text part, for clients that don't show HTML.
  const text: string[] = [title, `${day} · ${SEASON_NAMES[lit.season]} · Year ${lit.sundayCycle}`, ''];
  if (sections.length) {
    for (const s of sections) {
      const st = studyFor(s.index);
      text.push(`${s.label.toUpperCase()} · ${s.section.citation}`, withVerseLabels(s.section.text, s.section.verses), '', ...(st ? [...studyText(st), ''] : []));
    }
  } else text.push("The readings for this Sunday aren't saved yet.", '');
  if (c.reflection) text.push('SHORT HOMILY (written by AI, not Scripture or Church teaching)', c.reflection, '');
  if (c.insights?.theology) text.push('HOW THE READINGS CONNECT', c.insights.theology, '');
  if (c.insights?.catechism.length) text.push('CATECHISM CONNECTIONS', ...c.insights.catechism.flatMap((x) => [`CCC ${x.paragraph}: ${x.connection}`, ...(x.text ? [`"${x.text}" (Catechism of the Catholic Church, ${x.paragraph})`] : []), '']));
  if (c.insights?.prayer) text.push('PRAYER PROMPT', c.insights.prayer, '');
  if (c.personal) text.push('FOR YOU (written by AI from your notes and intentions)', c.personal, '');
  if (c.questions?.length) text.push('QUESTIONS TO PRAY WITH', ...c.questions.map((q, i) => `${i + 1}. ${q}`), '');
  if (summary) {
    text.push(`BULLETIN · ${bulletinDay} (summarized by AI)`);
    text.push(...summary.massTimes.map((t) => `Mass: ${t}`), ...summary.confession.map((t) => `Confession: ${t}`));
    for (const a of summary.announcements) text.push(`- ${[a.title, a.text].filter(Boolean).join(': ')}`);
    text.push('');
  }
  text.push(`Open Sunday prep: ${link}`);
  if (c.readings?.sourceUrl) text.push(`Readings: NABRE, from USCCB (${c.readings.sourceUrl})`);

  const rows: string[] = [];

  // Header
  rows.push(`<tr><td style="padding:36px 32px 8px;text-align:center">
${smallCaps(`Sunday prep · ${day}`)}
<h1 style="margin:12px 0 0;font-family:${SERIF};font-size:30px;line-height:1.2;font-weight:400;color:${INK}">${esc(title)}</h1>
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0" style="margin:16px auto"><tr><td width="64" height="1" style="background:${GOLD};font-size:0;line-height:0">&nbsp;</td></tr></table>
${smallCaps(`${SEASON_NAMES[lit.season]} · Year ${lit.sundayCycle}`)}
</td></tr>`);

  // At a glance
  const glance: [string, string][] = [];
  if (gospel?.citation) glance.push(['Gospel', esc(gospel.citation)]);
  if (summary?.massTimes.length) glance.push(['Mass', list(summary.massTimes)]);
  if (summary?.confession.length) glance.push(['Confession', list(summary.confession)]);
  if (glance.length) {
    rows.push(`<tr><td style="padding:20px 32px 0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#FBF7EC;border:1px solid #EADFC2;border-radius:8px"><tr><td style="padding:16px 20px">
${smallCaps('At a glance', GOLD_INK)}
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:8px">${glanceRows(glance)}</table>
</td></tr></table></td></tr>`);
  }

  // Readings, in full
  rows.push(
    section(
      'The readings',
      sections.length
        ? sections
            .map(
              (s, i) => `<p style="margin:${i ? '22px' : '0'} 0 2px;font-family:${SERIF};font-size:20px;line-height:1.3;color:${INK}">${esc(s.label)}</p>
<p style="margin:0 0 10px;font-family:${SANS};font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${MUTED}">${esc(s.section.citation)}</p>
${paras(s.section.text, BODY_SERIF, 17, s.section.verses)}${studyFor(s.index) ? studyBox(studyFor(s.index)!) : ''}`,
            )
            .join('')
        : paras("The readings for this Sunday aren't saved yet. They arrive about a week ahead.", SANS, 16),
    ),
  );

  if (c.reflection) {
    rows.push(section('Short homily', aiNote('Written by AI. Not Scripture and not Church teaching.') + paras(c.reflection, SANS, 16)));
  }

  const ins = c.insights;
  if (ins) {
    const parts = [
      ins.theology && subhead('How the readings connect') + paras(ins.theology, SANS, 16),
      ins.catechism.length &&
        subhead('Catechism connections') +
          ins.catechism.map(catechismHtml).join(''),
      ins.prayer && subhead('Prayer prompt') + paras(ins.prayer, SANS, 16),
    ].filter(Boolean);
    if (parts.length) rows.push(section('Going deeper', aiNote('Written by AI. Not Scripture and not Church teaching.') + parts.join('')));
  }

  if (c.personal) {
    rows.push(section('For you', aiNote('Written by AI from your notes and intentions.') + paras(c.personal, SANS, 16)));
  }

  if (c.questions?.length) {
    rows.push(
      section(
        'Questions to pray with',
        `<ol style="margin:0;padding-left:22px">${c.questions
          .map((q) => `<li style="margin:0 0 10px;font-family:${SANS};font-size:16px;line-height:1.6;color:${INK}">${esc(q)}</li>`)
          .join('')}</ol>`,
      ),
    );
  }

  if (summary && summary.announcements.length) {
    rows.push(
      section(
        `From the bulletin · ${bulletinDay}`,
        aiNote('Summarized by AI. Check the bulletin before you rely on a time.') +
          summary.announcements
            .map(
              (a) =>
                `<p style="margin:0 0 12px;font-family:${SANS};font-size:15px;line-height:1.55;color:${INK}">${a.title ? `<strong>${esc(a.title)}</strong><br>` : ''}${a.text ? `<span style="color:${MUTED}">${esc(a.text)}</span>` : ''}</p>`,
            )
            .join(''),
      ),
    );
  }

  // Button and footer
  rows.push(`<tr><td style="padding:28px 32px 36px;text-align:center">
<table role="presentation" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td style="background:${GOLD};border-radius:6px">
<a href="${esc(link)}" style="display:inline-block;padding:13px 26px;font-family:${SANS};font-size:15px;font-weight:600;letter-spacing:.04em;color:${INK};text-decoration:none">Open Sunday prep</a>
</td></tr></table>
${c.readings?.sourceUrl ? `<p style="margin:20px 0 0;font-family:${SANS};font-size:12px;color:${MUTED}">Readings: NABRE · <a href="${esc(c.readings.sourceUrl)}" style="color:${MUTED}">Source: USCCB</a></p>` : ''}
</td></tr>`);

  const preheader = [gospel?.citation && `Gospel ${gospel.citation}`, summary?.massTimes[0] && `Mass ${summary.massTimes[0]}`].filter(Boolean).join(' · ');

  return {
    subject: `Sunday prep: ${title}`,
    text: text.join('\n'),
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(`Sunday prep: ${title}`)}</title></head>
<body style="margin:0;padding:0;background:#F3F1EC">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#F3F1EC"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;background:#FFFFFF;border:1px solid ${RULE};border-radius:10px">
${rows.join('\n')}
</table>
<p style="margin:16px 0 0;font-family:${SANS};font-size:12px;color:${MUTED}">Catholica · sent every Saturday morning</p>
</td></tr></table>
</body></html>`,
  };
}

export interface SundayEmailDeps {
  getReadings: (date: string) => Promise<DailyReadings | null>;
  getReflection: (date: string) => Promise<string | null>;
  getQuestions: (date: string) => Promise<string[] | null>;
  getInsights?: (date: string) => Promise<ReflectionInsights | null>;
  getStudy?: (date: string) => Promise<StudyGuide | null>;
  /** A Catechism paragraph's verbatim text, for connections saved before their text was stored. */
  getCatechismText?: (paragraph: number) => Promise<string | null>;
  /** The reader's personal reflection for the date, if one is written. */
  getPersonal?: (date: string) => Promise<string | null>;
  latestBulletin: () => Promise<{ sundayDate: string } | null>;
  getBulletinSummary: (date: string) => Promise<BulletinSummary | null>;
  /** Sends the email; false when email isn't set up (no Resend key or address). */
  send: (email: Email) => Promise<boolean>;
  /**
   * Sends the e-book to the reader's Kindle; false when Kindle delivery isn't set up. Left out, nothing goes to a
   * Kindle. A failure here is logged but never holds back the email.
   */
  sendKindle?: (book: Attachment, title: string) => Promise<boolean>;
  logRun: (job: 'sunday-email', status: 'ok' | 'error', message: string) => Promise<void>;
  siteUrl: string;
  now: Date;
}

/** Fills in the text of any Catechism connection saved without it. A lookup that fails leaves just the number. */
async function withCatechismText(
  ins: ReflectionInsights | null,
  lookup?: (paragraph: number) => Promise<string | null>,
): Promise<ReflectionInsights | null> {
  if (!ins || !lookup) return ins;
  const catechism = await Promise.all(
    ins.catechism.map(async (c) => (c.text ? c : { ...c, text: (await lookup(c.paragraph).catch(() => null)) ?? undefined })),
  );
  return { ...ins, catechism };
}

/** Builds and sends the email for the coming Sunday. Missing pieces are left out rather than holding the email back. */
export async function runSundayEmailJob(deps: SundayEmailDeps): Promise<{ status: 'sent' | 'not-configured' | 'error'; sunday: string; message?: string }> {
  const sunday = comingSunday(todayInChicago(deps.now));
  try {
    const none = async () => null;
    const [readings, reflection, questions, saved, study, personal, newest] = await Promise.all([
      deps.getReadings(sunday),
      deps.getReflection(sunday),
      deps.getQuestions(sunday),
      (deps.getInsights ?? none)(sunday),
      (deps.getStudy ?? none)(sunday),
      (deps.getPersonal ?? none)(sunday).catch(() => null),
      deps.latestBulletin().catch(() => null),
    ]);
    const insights = await withCatechismText(saved, deps.getCatechismText);
    const week = newest && newest.sundayDate >= addDays(sunday, -7) ? newest : null;
    const bulletin = week ? { sundayDate: week.sundayDate, summary: await deps.getBulletinSummary(week.sundayDate) } : null;
    const content = { sunday, readings, reflection, questions, insights, study, personal, bulletin, siteUrl: deps.siteUrl };
    const email = buildSundayEmail(content);
    // The same prep as an e-book, attached to the email (forward it to a Kindle) and sent to the Kindle when set up.
    const epub = buildSundayEpub(content, deps.now);
    const book = { filename: epub.filename, content: epub.bytes };
    const sent = await deps.send({ ...email, attachments: [book] });
    let kindle = '';
    let kindleFailed = false;
    if (deps.sendKindle) {
      try {
        kindle = (await deps.sendKindle(book, email.subject)) ? '; sent to Kindle' : '';
      } catch (e) {
        kindleFailed = true;
        kindle = `; Kindle failed: ${e instanceof Error ? e.message : String(e)}`;
      }
    }
    const missing = [!readings && 'readings', !reflection && 'reflection', deps.getStudy && !study && 'study guide', !questions && 'questions'].filter(Boolean);
    const message = `${sent ? 'sent' : 'not sent (email not set up)'} for ${sunday}${kindle}${missing.length ? `; missing ${missing.join(', ')}` : ''}`;
    await deps.logRun('sunday-email', sent && !kindleFailed ? 'ok' : 'error', message);
    return { status: sent ? 'sent' : 'not-configured', sunday, message };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    await deps.logRun('sunday-email', 'error', `failed for ${sunday}: ${message}`);
    return { status: 'error', sunday, message };
  }
}
