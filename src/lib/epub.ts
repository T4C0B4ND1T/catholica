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
${chapters.map((c) => `<itemref idref="${c.nid}"/>`).join('\n')}
</spine>
</package>`;

  const nav = page(
    'Contents',
    `<nav epub:type="toc" id="toc"><h1>Contents</h1><ol>
${chapters.map((c) => `<li><a href="${c.file}">${xesc(c.title)}</a></li>`).join('\n')}
</ol></nav>`,
    lang,
  );

  const ncx = `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1">
<head><meta name="dtb:uid" content="${xesc(book.id)}"/></head>
<docTitle><text>${xesc(book.title)}</text></docTitle>
<navMap>
${chapters.map((c, i) => `<navPoint id="${c.nid}" playOrder="${i + 1}"><navLabel><text>${xesc(c.title)}</text></navLabel><content src="${c.file}"/></navPoint>`).join('\n')}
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
