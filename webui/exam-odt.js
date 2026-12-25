// An OpenDocument text of an exam (exam-flow.js), for LibreOffice Writer.
import { escapeXml as x, plainMathML } from "./exam-math.js";
import { asText, dots, imageSize, PT } from "./exam-flow.js";
import { zipFiles } from "./zip-writer.js";

const pt = points => `${Math.round(points * 100) / 100}pt`;
const head = '<?xml version="1.0" encoding="UTF-8"?>\n';
const names = ["office", "style", "text", "table", "draw"].map(name => `xmlns:${name}="urn:oasis:names:tc:opendocument:xmlns:${name === "draw" ? "drawing" : name}:1.0"`).join(" ") +
  ' xmlns:fo="urn:oasis:names:tc:opendocument:xmlns:xsl-fo-compatible:1.0" xmlns:svg="urn:oasis:names:tc:opendocument:xmlns:svg-compatible:1.0" xmlns:xlink="http://www.w3.org/1999/xlink"' +
  ' xmlns:meta="urn:oasis:names:tc:opendocument:xmlns:meta:1.0" xmlns:dc="http://purl.org/dc/elements/1.1/" office:version="1.3"';

export function openDocument({ flow, page, text, font, easy, leading, title }) {
  const styles = new Map(), files = {}, parts = [];
  let images = 0, formulas = 0;
  // One automatic style for each distinct set of properties.
  function style(family, inner, attributes = "") {
    const key = family + attributes + inner;
    if (!styles.has(key)) styles.set(key, { name: `${{ paragraph: "P", text: "T", table: "B", "table-column": "C", "table-cell": "D", "table-row": "R" }[family]}${styles.size + 1}`, family, inner, attributes });
    return styles.get(key).name;
  }
  // Writer drops repeated spaces unless they are counted.
  const spaced = value => x(value).replace(/ {2,}/g, run => ` <text:s text:c="${run.length - 1}"/>`).replace(/^ | $/g, "<text:s/>");

  function run(item, block) {
    const size = block.size ?? text, plain = asText(item);
    if (plain) return plain.map(each => run(each, block)).join("");
    if (item.kind === "math") {
      const name = `Formula ${++formulas}`;
      files[`${name}/content.xml`] = plainMathML(item.tree);
      parts.push([`${name}/`, "application/vnd.oasis.opendocument.formula"], [`${name}/content.xml`, "text/xml"]);
      return `<draw:frame draw:name="${name}" draw:style-name="Formula" text:anchor-type="as-char"><draw:object xlink:href="./${name}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/></draw:frame>`;
    }
    if (item.kind === "tab") return "<text:tab/>";
    if (item.kind === "break") return "<text:line-break/>";
    if (item.kind === "blank") return dots(item, size);
    if (item.kind === "image") {
      if (!item.image) return "";
      const path = `Pictures/figure-${++images}.png`, [width, height] = imageSize(item);
      files[path] = item.image.png;
      parts.push([path, "image/png"]);
      return `<draw:frame draw:name="Figure ${images}" draw:style-name="${item.drop == null ? "Picture" : "Symbol"}" text:anchor-type="as-char"${item.drop == null ? "" : ` svg:y="${pt(item.drop * PT - height)}"`} svg:width="${pt(width)}" svg:height="${pt(height)}"><draw:image xlink:href="${path}" xlink:type="simple" xlink:show="embed" xlink:actuate="onLoad"/>${item.image.alt ? `<svg:desc>${x(item.image.alt)}</svg:desc>` : ""}</draw:frame>`;
    }
    const look = (item.bold ? ' fo:font-weight="bold"' : "") + (item.italic ? ' fo:font-style="italic"' : "") + (item.mono ? ' style:font-name="Courier New" fo:font-family="Courier New"' : "") +
      (item.underline ? ' style:text-underline-style="solid" style:text-underline-width="auto"' : "") + (item.sub ? ' style:text-position="sub 58%"' : item.sup ? ' style:text-position="super 58%"' : "") + (block.size ? ` fo:font-size="${pt(size)}"` : "");
    return look ? `<text:span text:style-name="${style("text", `<style:text-properties${look}/>`)}">${spaced(item.text)}</text:span>` : spaced(item.text);
  }

  function paragraph(block) {
    const tabs = [...new Map((block.tabs ?? []).map(stop => [Math.round(stop.at * 10), stop])).values()].sort((a, b) => a.at - b.at);
    // Writer counts tab stops from the paragraph's indent.
    const stops = tabs.map(stop => `<style:tab-stop style:position="${pt(stop.at - (block.indent ?? 0))}"${stop.align === "right" ? ' style:type="right"' : ""}${stop.dots ? ' style:leader-style="dotted" style:leader-text="."' : ""}/>`).join("");
    const properties = `<style:paragraph-properties fo:margin-left="${pt(block.indent ?? 0)}" fo:text-indent="${pt(-(block.hanging ?? 0))}" fo:margin-top="${pt(block.before ?? 0)}" fo:margin-bottom="${pt(block.after ?? 0)}"` +
      `${block.exact ? ` fo:line-height="${pt(block.exact)}"` : ""}${block.align && block.align !== "left" ? ` fo:text-align="${block.align === "right" ? "end" : block.align}"` : ""}${block.keep ? ' fo:keep-with-next="always"' : ""}${block.page ? ' fo:break-before="page"' : ""}>` +
      `${stops && `<style:tab-stops>${stops}</style:tab-stops>`}</style:paragraph-properties>`;
    return `<text:p text:style-name="${style("paragraph", properties, ' style:parent-style-name="Standard"')}">${block.runs.map(item => run(item, block)).join("")}</text:p>`;
  }

  let tables = 0;
  function table(block) {
    const total = block.widths.reduce((sum, width) => sum + width, 0), line = block.borders ? "0.5pt solid #000000" : "none";
    const cell = style("table-cell", `<style:table-cell-properties fo:border="${line}" fo:padding-left="${block.borders ? "4pt" : "0pt"}" fo:padding-right="${block.borders ? "4pt" : "6pt"}" fo:padding-top="${block.borders ? "2pt" : "0pt"}" fo:padding-bottom="${block.borders ? "2pt" : "0pt"}"/>`);
    const row = style("table-row", '<style:table-row-properties fo:keep-together="always"/>'), open = [];
    const rows = block.rows.map(cells => {
      let column = 0, out = "";
      const covered = () => { while (open[column]) { open[column]--; out += "<table:covered-table-cell/>"; column++; } };
      for (const each of cells) {
        covered();
        const across = each.colspan ?? 1, down = each.rowspan ?? 1;
        out += `<table:table-cell table:style-name="${cell}" office:value-type="string"${across > 1 ? ` table:number-columns-spanned="${across}"` : ""}${down > 1 ? ` table:number-rows-spanned="${down}"` : ""}>${stream(each.flow) || "<text:p/>"}</table:table-cell>` + "<table:covered-table-cell/>".repeat(across - 1);
        for (let at = 0; at < across; at++) if (down > 1) open[column + at] = down - 1;
        column += across;
      }
      covered();
      return `<table:table-row${block.rows.length > 1 || !block.borders ? ` table:style-name="${row}"` : ""}>${out}</table:table-row>`;
    });
    return `<table:table table:name="Table${++tables}" table:style-name="${style("table", `<style:table-properties style:width="${pt(total)}" fo:margin-left="${pt(block.indent)}" fo:margin-bottom="6pt" table:align="left"/>`)}">` +
      block.widths.map(width => `<table:table-column table:style-name="${style("table-column", `<style:table-column-properties style:column-width="${pt(width)}"/>`)}"/>`).join("") + rows.join("") + "</table:table>";
  }
  const stream = blocks => blocks.map(block => block.type === "table" ? table(block) : paragraph(block)).join("");

  const body = stream(flow);
  const automatic = [...styles.values()].map(({ name, family, inner, attributes }) => `<style:style style:name="${name}" style:family="${family}"${attributes}>${inner}</style:style>`).join("");
  const graphic = '<style:style style:name="Picture" style:family="graphic"><style:graphic-properties style:vertical-pos="top" style:vertical-rel="baseline" fo:border="none" fo:padding="0pt"/></style:style>' +
    '<style:style style:name="Symbol" style:family="graphic"><style:graphic-properties style:vertical-pos="from-top" style:vertical-rel="baseline" fo:border="none" fo:padding="0pt"/></style:style>' +
    '<style:style style:name="Formula" style:family="graphic"><style:graphic-properties style:vertical-pos="middle" style:vertical-rel="text" fo:border="none" fo:padding="0pt"/></style:style>';
  parts.push(["content.xml", "text/xml"], ["styles.xml", "text/xml"], ["meta.xml", "text/xml"]);
  const type = "application/vnd.oasis.opendocument.text";
  return zipFiles({
    mimetype: type,
    "content.xml": `${head}<office:document-content ${names}><office:automatic-styles>${graphic}${automatic}</office:automatic-styles><office:body><office:text>${body}</office:text></office:body></office:document-content>`,
    "styles.xml": `${head}<office:document-styles ${names}><office:styles><style:default-style style:family="paragraph"><style:paragraph-properties fo:line-height="${Math.round(leading * 100)}%"/>` +
      `<style:text-properties fo:font-family="${font}" fo:font-size="${pt(text)}" fo:language="en" fo:country="GB"${easy ? ` fo:letter-spacing="${pt(text * .035)}"` : ""}/></style:default-style><style:style style:name="Standard" style:family="paragraph" style:class="text"/></office:styles>` +
      `<office:automatic-styles><style:page-layout style:name="Page"><style:page-layout-properties fo:page-width="${pt(page.width)}" fo:page-height="${pt(page.height)}" fo:margin-top="${pt(page.margin)}" fo:margin-bottom="${pt(page.margin / 2)}" fo:margin-left="${pt(page.margin)}" fo:margin-right="${pt(page.margin)}"/>` +
      `<style:footer-style><style:header-footer-properties fo:min-height="${pt(page.margin / 2)}"/></style:footer-style></style:page-layout><style:style style:name="Foot" style:family="paragraph" style:parent-style-name="Standard"><style:paragraph-properties fo:text-align="center"/></style:style></office:automatic-styles>` +
      '<office:master-styles><style:master-page style:name="Standard" style:page-layout-name="Page"><style:footer><text:p text:style-name="Foot"><text:page-number text:select-page="current">1</text:page-number></text:p></style:footer></style:master-page></office:master-styles></office:document-styles>',
    "meta.xml": `${head}<office:document-meta ${names}><office:meta><dc:title>${x(title)}</dc:title></office:meta></office:document-meta>`,
    ...files,
    "META-INF/manifest.xml": `${head}<manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0" manifest:version="1.3"><manifest:file-entry manifest:full-path="/" manifest:version="1.3" manifest:media-type="${type}"/>` +
      parts.map(([path, media]) => `<manifest:file-entry manifest:full-path="${path}" manifest:media-type="${media}"/>`).join("") + "</manifest:manifest>",
  }, type);
}
