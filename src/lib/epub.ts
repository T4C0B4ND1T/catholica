/**
 * A minimal EPUB 3 writer (with an EPUB 2 table of contents for older Kindles). Pure: chapters in, file bytes out.
 * Kindle's Send to Kindle service accepts EPUB and converts it for the device.
 */
import { strToU8, zipSync, type Zippable } from 'fflate';

export interface EpubChapter {
  /** Shown in the table of contents. */
  title: string;
  /** The chapter's body, as XHTML (escaped, well-formed). */
  body: string;
  /**
   * The part this chapter belongs to, e.g. "The readings". Consecutive chapters with the same part are grouped under
   * it in the table of contents.
   */
  part?: string;
  /** Sub-entries in the table of contents: elements in the body with these ids. */
  sections?: { id: string; title: string }[];
}

export interface EpubBook {
  /** A stable identifier, e.g. "urn:catholica:sunday:2026-12-06". */
  id: string;
  title: string;
  author: string;
  /** ISO time, used as dcterms:modified. */
  modified: string;
  lang?: string;
  css?: string;
  chapters: EpubChapter[];
}

/** Escapes text for XHTML. */
export const xesc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const page = (title: string, body: string, lang: string) => `<?xml version="1.0" encoding="utf-8"?>
<!DOCTYPE html>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="${lang}" lang="${lang}">
<head><meta charset="utf-8"/><title>${xesc(title)}</title><link rel="stylesheet" type="text/css" href="style.css"/></head>
<body>
${body}
</body>
</html>`;

/** Builds the .epub file. The mimetype entry comes first and is stored uncompressed, as the format requires. */
export function buildEpub(book: EpubBook): Uint8Array {
  const lang = book.lang ?? 'en';
  const modified = book.modified.replace(/\.\d+Z$/, 'Z');
  const chapters = book.chapters.map((c, i) => ({ ...c, file: `ch${String(i + 1).padStart(2, '0')}.xhtml`, nid: `ch${i + 1}` }));

  const opf = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="${lang}">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
<dc:identifier id="bookid">${xesc(book.id)}</dc:identifier>
<dc:title>${xesc(book.title)}</dc:title>
<dc:creator>${xesc(book.author)}</dc:creator>
<dc:language>${lang}</dc:language>
<meta property="dcterms:modified">${modified}</meta>
</metadata>
<manifest>
<item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/>
<item id="css" href="style.css" media-type="text/css"/>
${chapters.map((c) => `<item id="${c.nid}" href="${c.file}" media-type="application/xhtml+xml"/>`).join('\n')}
</manifest>
<spine toc="ncx">
${chapters.map((c, i) => `<itemref idref="${c.nid}"/>${i === 0 ? '\n<itemref idref="nav"/>' : ''}`).join('\n')}
</spine>
<guide>
<reference type="toc" title="Contents" href="nav.xhtml"/>
<reference type="text" title="Start" href="${chapters[0]?.file ?? 'nav.xhtml'}"/>
</guide>
</package>`;

  // The table of contents: chapters, their sub-entries, and parts grouping consecutive chapters.
  type Toc = { title: string; href: string; children: Toc[] };
  const leaf = (c: (typeof chapters)[number]): Toc => ({
    title: c.title,
    href: c.file,
    children: (c.sections ?? []).map((x) => ({ title: x.title, href: `${c.file}#${x.id}`, children: [] })),
  });
  const toc: Toc[] = [];
  let part: Toc | null = null;
  for (const c of chapters) {
    if (!c.part) {
      part = null;
      toc.push(leaf(c));
    } else if (part && part.title === c.part) {
      part.children.push(leaf(c));
    } else {
      part = { title: c.part, href: c.file, children: [leaf(c)] };
      toc.push(part);
    }
  }
  const navList = (items: Toc[]): string =>
    `<ol>\n${items.map((e) => `<li><a href="${xesc(e.href)}">${xesc(e.title)}</a>${e.children.length ? navList(e.children) : ''}</li>`).join('\n')}\n</ol>`;

  const nav = page(
    'Contents',
    `<nav epub:type="toc" id="toc"><h1>Contents</h1>
${navList(toc)}
</nav>
<nav epub:type="landmarks" hidden="hidden"><ol>
<li><a epub:type="toc" href="nav.xhtml">Contents</a></li>
<li><a epub:type="bodymatter" href="${chapters[0]?.file ?? 'nav.xhtml'}">Start</a></li>
</ol></nav>`,
    lang,
  );

  let order = 0;
  const navPoints = (items: Toc[]): string =>
    items
      .map((e) => {
        order += 1;
        return `<navPoint id="np${order}" playOrder="${order}"><navLabel><text>${xesc(e.title)}</text></navLabel><content src="${xesc(e.href)}"/>${navPoints(e.children)}</navPoint>`;
      })
      .join('\n');
  const points = navPoints(toc);

  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${xesc(book.id)}"/></head>
<docTitle><text>${xesc(book.title)}</text></docTitle>
<navMap>
${points}
</navMap>
</ncx>`;

  const files: Zippable = {
    mimetype: [strToU8('application/epub+zip'), { level: 0 }],
    'META-INF/container.xml': strToU8(`<?xml version="1.0" encoding="utf-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
<rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`),
    'OEBPS/content.opf': strToU8(opf),
    'OEBPS/nav.xhtml': strToU8(nav),
    'OEBPS/toc.ncx': strToU8(ncx),
    'OEBPS/style.css': strToU8(book.css ?? ''),
  };
  for (const c of chapters) files[`OEBPS/${c.file}`] = strToU8(page(c.title, c.body, lang));
  return zipSync(files);
}
