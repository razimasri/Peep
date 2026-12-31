// A Word document of an exam (exam-flow.js), also what Google Docs opens.
// Numbers, labels and answer lines are ordinary paragraphs with tab stops, so
// everything can be edited; formulas are Word equations where text is not enough.
import { escapeXml as x, officeMath } from "./exam-math.js";
import { asText, dots, imageSize, PT } from "./exam-flow.js";
import { zipFiles } from "./zip-writer.js";

const twips = points => Math.round(points * 20), emu = points => Math.round(points * 12700);
const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const names = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

export function wordFile({ flow, page, text, font, easy, leading, title }) {
  const images = [];

  function run(item, block) {
    const size = block.size ?? text;
    const plain = asText(item);
    if (plain) return plain.map(each => run(each, block)).join("");
    if (item.kind === "math") return officeMath(item.tree);
    if (item.kind === "tab") return "<w:r><w:tab/></w:r>";
    if (item.kind === "break") return "<w:r><w:br/></w:r>";
    if (item.kind === "blank") return run({ kind: "text", text: dots(item, size) }, block);
    if (item.kind === "image") {
      if (!item.image) return "";
      const id = images.push(item.image), [width, height] = imageSize(item), extent = `cx="${emu(width)}" cy="${emu(height)}"`;
      return `<w:r>${item.drop ? `<w:rPr><w:position w:val="${-Math.round(item.drop * PT * 2)}"/></w:rPr>` : ""}<w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent ${extent}/><wp:docPr id="${id}" name="Figure ${id}" descr="${x(item.image.alt)}"/>` +
        '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr>' +
        `<pic:cNvPr id="${id}" name="figure-${id}.png"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="image${id}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
        `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${extent}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
    }
    const style = (item.mono ? '<w:rFonts w:ascii="Courier New" w:hAnsi="Courier New" w:cs="Courier New"/>' : "") + (item.bold ? "<w:b/>" : "") + (item.italic ? "<w:i/>" : "") +
      (block.size ? `<w:sz w:val="${Math.round(size * 2)}"/>` : "") + (item.underline ? '<w:u w:val="single"/>' : "") +
      (item.sub ? '<w:vertAlign w:val="subscript"/>' : item.sup ? '<w:vertAlign w:val="superscript"/>' : "");
    return `<w:r>${style && `<w:rPr>${style}</w:rPr>`}<w:t xml:space="preserve">${x(item.text)}</w:t></w:r>`;
  }

  function paragraph(block) {
    const tabs = [...new Map((block.tabs ?? []).map(stop => [twips(stop.at), stop])).entries()].sort(([a], [b]) => a - b);
    const properties = (block.heading ? '<w:pStyle w:val="Title"/>' : "") + (block.keep ? "<w:keepNext/>" : "") + (block.page ? "<w:pageBreakBefore/>" : "") +
      (tabs.length ? `<w:tabs>${tabs.map(([at, stop]) => `<w:tab w:val="${stop.align}"${stop.dots ? ' w:leader="dot"' : ""} w:pos="${at}"/>`).join("")}</w:tabs>` : "") +
      `<w:spacing w:before="${twips(block.before ?? 0)}" w:after="${twips(block.after ?? 0)}"${block.exact ? ` w:line="${twips(block.exact)}" w:lineRule="exact"` : ""}/>` +
      `<w:ind w:left="${twips(block.indent ?? 0)}"${block.hanging ? ` w:hanging="${twips(block.hanging)}"` : ""}/>` +
      (block.align && block.align !== "left" ? `<w:jc w:val="${block.align}"/>` : "");
    return `<w:p><w:pPr>${properties}</w:pPr>${block.runs.map(item => run(item, block)).join("")}</w:p>`;
  }

  function table(block) {
    const unruled = '<w:tcBorders><w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/></w:tcBorders>';
    const border = side => `<w:${side} w:val="${block.borders ? "single" : "nil"}" w:sz="4" w:space="0" w:color="000000"/>`;
    const open = [];
    const rows = block.rows.map(cells => {
      let column = 0, out = "";
      const joined = () => { while (open[column]?.rows) { out += `<w:tc><w:tcPr><w:tcW w:w="${width(column, open[column].span)}" w:type="dxa"/><w:gridSpan w:val="${open[column].span}"/><w:vMerge/></w:tcPr><w:p/></w:tc>`; const { span } = open[column]; open[column].rows--; column += span; } };
      for (const cell of cells) {
        joined();
        const span = cell.colspan ?? 1;
        out += `<w:tc><w:tcPr><w:tcW w:w="${width(column, span)}" w:type="dxa"/>${span > 1 ? `<w:gridSpan w:val="${span}"/>` : ""}${cell.rowspan > 1 ? '<w:vMerge w:val="restart"/>' : ""}${cell.open ? unruled : ""}</w:tcPr>${stream(cell.flow, true)}</w:tc>`;
        if (cell.rowspan > 1) open[column] = { rows: cell.rowspan - 1, span };
        column += span;
      }
      joined();
      return `<w:tr><w:trPr>${block.rows.length > 1 || !block.borders ? "<w:cantSplit/>" : ""}${cells.length && cells.every(cell => cell.header) ? "<w:tblHeader/>" : ""}</w:trPr>${out}</w:tr>`;
    });
    function width(column, span) { return twips(block.widths.slice(column, column + span).reduce((sum, each) => sum + each, 0)); }
    const side = block.borders ? 80 : 0;
    return `<w:tbl><w:tblPr><w:tblW w:w="${width(0, block.widths.length)}" w:type="dxa"/><w:tblInd w:w="${twips(block.indent)}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map(border).join("")}</w:tblBorders>` +
      `<w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="${side}" w:type="dxa"/><w:right w:w="${block.borders ? 80 : 120}" w:type="dxa"/></w:tblCellMar></w:tblPr>` +
      `<w:tblGrid>${block.widths.map(each => `<w:gridCol w:w="${twips(each)}"/>`).join("")}</w:tblGrid>${rows.join("")}</w:tbl>`;
  }

  // Word needs a paragraph after a table, or it joins the next one or spoils the cell.
  const thin = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="120" w:lineRule="exact"/></w:pPr></w:p>';
  function stream(blocks, cell = false) {
    const out = blocks.map(block => block.type === "table" ? table(block) + thin : paragraph(block)).join("");
    return out || (cell ? "<w:p/>" : "");
  }

  const body = stream(flow);
  const fonts = `<w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}" w:eastAsia="${font}"/>`;
  return zipFiles({
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
      '<Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/>' +
      ["document:document.main", "styles:styles", "settings:settings", "footer1:footer"].map(pair => pair.split(":")).map(([name, type]) =>
        `<Override PartName="/word/${name}.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${type}+xml"/>`).join("") +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="document" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>` +
      '<Relationship Id="core" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
    "docProps/core.xml": `${head}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${x(title)}</dc:title></cp:coreProperties>`,
    "word/document.xml": `${head}<w:document ${names}><w:body>${body}<w:sectPr><w:footerReference w:type="default" r:id="footer"/><w:pgSz w:w="${twips(page.width)}" w:h="${twips(page.height)}"/>` +
      `<w:pgMar w:top="${twips(page.margin)}" w:right="${twips(page.margin)}" w:bottom="${twips(page.margin)}" w:left="${twips(page.margin)}" w:header="${twips(page.margin / 2)}" w:footer="${twips(page.margin / 2)}" w:gutter="0"/></w:sectPr></w:body></w:document>`,
    "word/_rels/document.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      ["styles", "settings"].map(name => `<Relationship Id="${name}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${name}" Target="${name}.xml"/>`).join("") +
      '<Relationship Id="footer" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer" Target="footer1.xml"/>' +
      images.map((_, at) => `<Relationship Id="image${at + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/figure-${at + 1}.png"/>`).join("") + "</Relationships>",
    "word/footer1.xml": `${head}<w:ftr ${names}><w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`,
    "word/settings.xml": `${head}<w:settings ${names}><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat></w:settings>`,
    "word/styles.xml": `${head}<w:styles ${names}><w:docDefaults><w:rPrDefault><w:rPr>${fonts}${easy ? `<w:spacing w:val="${twips(text * .035)}"/>` : ""}<w:sz w:val="${Math.round(text * 2)}"/><w:szCs w:val="${Math.round(text * 2)}"/><w:lang w:val="en-GB"/></w:rPr></w:rPrDefault>` +
      `<w:pPrDefault><w:pPr><w:spacing w:before="0" w:after="0" w:line="${Math.round(240 * leading)}" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>` +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:qFormat/></w:style></w:styles>',
    ...Object.fromEntries(images.map((image, at) => [`word/media/figure-${at + 1}.png`, image.png])),
  }, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
}
