/**
 * The Saturday Sunday prep as an e-book, for a Kindle: the same content as the email, one chapter per reading so the
 * Kindle's table of contents can jump between them.
 */
import { formatDay } from '@/lib/dates';
import { buildEpub, xesc, type EpubChapter } from '@/lib/epub';
import { liturgicalDay } from '@/lib/liturgical/calendar';
import { defaultMass, massSections } from '@/lib/mass-options';
import type { ReadingStudy, VerseMark } from '@/lib/types';
import { verseRuns } from '@/lib/verses';
import type { SundayEmailContent } from '@/lib/jobs/sunday-email';

const SEASONS = { advent: 'Advent', christmas: 'Christmas Time', ordinary: 'Ordinary Time', lent: 'Lent', triduum: 'Sacred Paschal Triduum', easter: 'Easter Time' } as const;

// Kindle readers choose their own font, size and spacing: no font sizes or line heights on body text, so the
// reader's settings paginate it. Each chapter is its own file, so each starts on a new page; headings stay with the text
// after them and single lines aren't stranded at a page's top or bottom.
const CSS = `h1, h2, h3 { page-break-after: avoid; break-after: avoid; }
h1 { text-align: center; margin: 1.5em 0 .3em; }
h2 { margin: 0 0 .3em; }
h3 { margin: 1.2em 0 .3em; }
p { margin: 0 0 .6em; text-indent: 0; orphans: 2; widows: 2; }
.center { text-align: center; }
.caps { font-variant: small-caps; letter-spacing: .05em; }
.cite { font-variant: small-caps; margin: 0 0 1em; }
.note { font-style: italic; }
.study { margin: 1.2em 0 0; padding-left: .8em; border-left: 3px solid #999; }
blockquote { margin: .4em 0 1em 1.2em; }
sup { font-size: .6em; font-weight: bold; line-height: 0; }
`;

/** Paragraphs of text, with verse numbers as superscripts. */
function paras(s: string, verses?: VerseMark[]): string {
  return verseRuns(s, verses)
    .map((r) => (r.label ? `<sup>${xesc(r.label)}</sup>` : '') + xesc(r.text))
    .join('')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${p.replace(/\n/g, '<br/>')}</p>`)
    .join('\n');
}

function studyBlock(st: ReadingStudy, id: string): string {
  const ctx = (['who', 'when', 'where', 'why'] as const)
    .filter((k) => st.context[k])
    .map((k) => `<p><b>${k[0].toUpperCase()}${k.slice(1)}:</b> ${xesc(st.context[k])}</p>`)
    .join('\n');
  return `<div class="study">
<h3 id="${id}">Study notes</h3>
<p class="note">Written by AI.</p>
${ctx ? `<p><b>Context</b></p>\n${ctx}` : ''}
<p><b>Explanation</b></p>
${paras(st.explanation)}
${st.reflection ? `<p><b>Reflection</b></p>\n${paras(st.reflection)}` : ''}
</div>`;
}

const AI_NOTE = '<p class="note">Written by AI. Not Scripture and not Church teaching.</p>';

/** The e-book for the coming Sunday, and a file name for it. */
export function buildSundayEpub(c: SundayEmailContent, now: Date = new Date()): { filename: string; bytes: Uint8Array } {
  const day = formatDay(c.sunday);
  const title = c.readings?.feast || 'This Sunday';
  const lit = liturgicalDay(c.sunday);
  const sections = c.readings ? massSections(c.readings.sections, defaultMass(c.readings.sections)) : [];
  const summary = c.bulletin?.summary;
  const chapters: EpubChapter[] = [];

  const glance: string[] = [];
  const gospel = sections.find((s) => s.section.kind === 'gospel')?.section;
  if (gospel?.citation) glance.push(`<p><b>Gospel:</b> ${xesc(gospel.citation)}</p>`);
  if (summary?.massTimes.length) glance.push(`<p><b>Mass:</b> ${summary.massTimes.map(xesc).join('; ')}</p>`);
  if (summary?.confession.length) glance.push(`<p><b>Confession:</b> ${summary.confession.map(xesc).join('; ')}</p>`);
  chapters.push({
    title: 'This Sunday',
    sections: glance.length ? [{ id: 'glance', title: 'At a glance' }] : undefined,
    body: `<p class="center caps">Sunday prep · ${xesc(day)}</p>
<h1>${xesc(title)}</h1>
<p class="center caps">${SEASONS[lit.season]} · Year ${lit.sundayCycle}</p>
${glance.length ? `<h3 id="glance">At a glance</h3>\n${glance.join('\n')}` : ''}`,
  });

  if (sections.length) {
    sections.forEach((s, i) => {
      const st = c.study?.readings.find((r) => r.index === s.index);
      const id = `study${i + 1}`;
      chapters.push({
        part: 'The readings',
        title: s.label,
        sections: st ? [{ id, title: 'Study notes' }] : undefined,
        body: `<h2>${xesc(s.label)}</h2>
<p class="cite">${xesc(s.section.citation)}</p>
${paras(s.section.text, s.section.verses)}
${st ? studyBlock(st, id) : ''}`,
      });
    });
  } else {
    chapters.push({ title: 'The readings', body: `<h2>The readings</h2>\n<p>The readings for this Sunday aren't saved yet.</p>` });
  }

  if (c.reflection) chapters.push({ title: 'Short homily', body: `<h2>Short homily</h2>\n${AI_NOTE}\n${paras(c.reflection)}` });

  const ins = c.insights;
  const deeper = 'Going deeper';
  if (ins?.theology) {
    chapters.push({ part: deeper, title: 'How the readings connect', body: `<h2>How the readings connect</h2>\n${AI_NOTE}\n${paras(ins.theology)}` });
  }
  if (ins?.catechism.length) {
    chapters.push({
      part: deeper,
      title: 'Catechism connections',
      sections: ins.catechism.map((x) => ({ id: `ccc${x.paragraph}`, title: `CCC ${x.paragraph}` })),
      body: `<h2>Catechism connections</h2>
<p class="note">The connections are written by AI. The quoted paragraphs are the Catechism's own text.</p>
${ins.catechism
  .map(
    (x) => `<h3 id="ccc${x.paragraph}">CCC ${x.paragraph}</h3>
<p>${xesc(x.connection)}</p>
${x.text ? `<blockquote>${paras(x.text)}<p class="note">Catechism of the Catholic Church, ${x.paragraph}</p></blockquote>` : ''}`,
  )
  .join('\n')}`,
    });
  }
  if (ins?.prayer) {
    chapters.push({ part: deeper, title: 'Prayer prompt', body: `<h2>Prayer prompt</h2>\n${AI_NOTE}\n${paras(ins.prayer)}` });
  }

  if (c.personal) {
    chapters.push({ title: 'For you', body: `<h2>For you</h2>\n<p class="note">Written by AI from your notes and intentions.</p>\n${paras(c.personal)}` });
  }

  if (c.questions?.length) {
    chapters.push({ title: 'Questions to pray with', body: `<h2>Questions to pray with</h2>\n<ol>${c.questions.map((q) => `<li><p>${xesc(q)}</p></li>`).join('')}</ol>` });
  }

  if (summary && summary.announcements.length) {
    chapters.push({
      title: 'From the bulletin',
      body: `<h2>From the bulletin · ${xesc(formatDay(c.bulletin!.sundayDate))}</h2>
<p class="note">Summarized by AI. Check the bulletin before you rely on a time.</p>
${summary.announcements.map((a) => `<p>${a.title ? `<b>${xesc(a.title)}</b><br/>` : ''}${xesc(a.text)}</p>`).join('\n')}`,
    });
  }

  const link = `${c.siteUrl.replace(/\/$/, '')}/sunday?date=${c.sunday}`;
  chapters[chapters.length - 1].body += `\n<p class="note">Readings: NABRE, from USCCB. Sunday prep online: ${xesc(link)}</p>`;

  const bytes = buildEpub({
    id: `urn:catholica:sunday:${c.sunday}`,
    title: `Sunday prep: ${title} (${c.sunday})`,
    author: 'Catholica',
    modified: now.toISOString(),
    css: CSS,
    chapters,
  });
  return { filename: `sunday-prep-${c.sunday}.epub`, bytes };
}
