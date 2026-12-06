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

// Kindle readers set their own font and size; keep styling light so the reader's choices win.
const CSS = `body { line-height: 1.5; }
h1 { font-size: 1.6em; text-align: center; margin: 1em 0 .3em; }
h2 { font-size: 1.3em; margin: 1.2em 0 .2em; }
h3 { font-size: .85em; text-transform: uppercase; letter-spacing: .08em; margin: 1.2em 0 .3em; }
p { margin: 0 0 .7em; text-indent: 0; }
.center { text-align: center; }
.caps { font-size: .8em; text-transform: uppercase; letter-spacing: .1em; }
.cite { font-size: .85em; text-transform: uppercase; letter-spacing: .06em; margin-bottom: 1em; }
.note { font-style: italic; font-size: .9em; }
.study { margin: 1.2em 0; padding: .6em 0 .6em .8em; border-left: 3px solid #999; }
sup { font-size: .6em; font-weight: bold; }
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

function studyBlock(st: ReadingStudy): string {
  const ctx = (['who', 'when', 'where', 'why'] as const)
    .filter((k) => st.context[k])
    .map((k) => `<p><b>${k[0].toUpperCase()}${k.slice(1)}:</b> ${xesc(st.context[k])}</p>`)
    .join('\n');
  return `<div class="study">
<p class="caps">Study notes · written by AI</p>
${ctx ? `<h3>Context</h3>\n${ctx}` : ''}
<h3>Explanation</h3>
${paras(st.explanation)}
${st.reflection ? `<h3>Reflection</h3>\n${paras(st.reflection)}` : ''}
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
    body: `<p class="center caps">Sunday prep · ${xesc(day)}</p>
<h1>${xesc(title)}</h1>
<p class="center caps">${SEASONS[lit.season]} · Year ${lit.sundayCycle}</p>
${glance.length ? `<h3>At a glance</h3>\n${glance.join('\n')}` : ''}`,
  });

  if (sections.length) {
    for (const s of sections) {
      const st = c.study?.readings.find((r) => r.index === s.index);
      chapters.push({
        title: s.label,
        body: `<h2>${xesc(s.label)}</h2>
<p class="cite">${xesc(s.section.citation)}</p>
${paras(s.section.text, s.section.verses)}
${st ? studyBlock(st) : ''}`,
      });
    }
  } else {
    chapters.push({ title: 'The readings', body: `<h2>The readings</h2>\n<p>The readings for this Sunday aren't saved yet.</p>` });
  }

  if (c.reflection) chapters.push({ title: 'Short homily', body: `<h2>Short homily</h2>\n${AI_NOTE}\n${paras(c.reflection)}` });

  const ins = c.insights;
  if (ins && (ins.theology || ins.catechism.length || ins.prayer)) {
    chapters.push({
      title: 'Going deeper',
      body: `<h2>Going deeper</h2>
${AI_NOTE}
${ins.theology ? `<h3>How the readings connect</h3>\n${paras(ins.theology)}` : ''}
${ins.catechism.length ? `<h3>Catechism connections</h3>\n${ins.catechism.map((x) => `<p><b>CCC ${x.paragraph}</b> · ${xesc(x.connection)}</p>`).join('\n')}` : ''}
${ins.prayer ? `<h3>Prayer prompt</h3>\n${paras(ins.prayer)}` : ''}`,
    });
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
