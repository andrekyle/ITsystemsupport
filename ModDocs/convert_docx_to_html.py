from __future__ import annotations

import base64
import html
import mimetypes
from pathlib import Path

from docx import Document
from docx.document import Document as DocumentType
from docx.oxml.ns import qn
from docx.table import Table, _Cell
from docx.text.paragraph import Paragraph


ROOT = Path(__file__).resolve().parent
FILES = (
    "Mpact GM 5 Assessor Report.docx",
    "Mpact Moderator report MP.docx",
    "Project Closure Report.docx",
)


def esc(value: object) -> str:
    return html.escape(str(value or ""), quote=True)


def points(value) -> str | None:
    return f"{value.pt:.2f}pt" if value is not None else None


def css(items: list[tuple[str, str | None]]) -> str:
    return ";".join(f"{key}:{value}" for key, value in items if value)


def iter_blocks(parent):
    if isinstance(parent, DocumentType):
        element = parent.element.body
    elif isinstance(parent, _Cell):
        element = parent._tc
    else:
        element = parent._element
    for child in element.iterchildren():
        if child.tag == qn("w:p"):
            yield Paragraph(child, parent)
        elif child.tag == qn("w:tbl"):
            yield Table(child, parent)


def image_data(run) -> list[str]:
    result = []
    for blip in run._element.xpath(".//a:blip"):
        rel_id = blip.get(qn("r:embed"))
        if not rel_id:
            continue
        part = run.part.related_parts.get(rel_id)
        if not part:
            continue
        mime = part.content_type or mimetypes.guess_type(str(part.partname))[0] or "application/octet-stream"
        payload = base64.b64encode(part.blob).decode("ascii")
        result.append(f'<img src="data:{esc(mime)};base64,{payload}" alt="" />')
    return result


def run_html(run) -> str:
    text = esc(run.text).replace("\t", '<span class="tab"></span>').replace("\n", "<br>")
    images = "".join(image_data(run))
    if not text and not images:
        return ""
    font = run.font
    props = [
        ("font-family", f'"{font.name}"' if font.name else None),
        ("font-size", points(font.size)),
        ("font-weight", "700" if font.bold else None),
        ("font-style", "italic" if font.italic else None),
        ("text-decoration", "underline" if font.underline else None),
        ("color", f"#{font.color.rgb}" if font.color and font.color.rgb else None),
    ]
    return f'<span style="{css(props)}">{text}{images}</span>'


def paragraph_html(paragraph: Paragraph) -> str:
    fmt = paragraph.paragraph_format
    align = {0: "left", 1: "center", 2: "right", 3: "justify"}.get(paragraph.alignment)
    props = [
        ("text-align", align),
        ("margin-left", points(fmt.left_indent)),
        ("margin-right", points(fmt.right_indent)),
        ("text-indent", points(fmt.first_line_indent)),
        ("margin-top", points(fmt.space_before)),
        ("margin-bottom", points(fmt.space_after)),
        ("line-height", str(fmt.line_spacing) if isinstance(fmt.line_spacing, float) else points(fmt.line_spacing)),
        ("page-break-before", "always" if fmt.page_break_before else None),
        ("break-after", "avoid" if fmt.keep_with_next else None),
    ]
    style_name = paragraph.style.name if paragraph.style else ""
    tag = "p"
    if style_name.lower().startswith("heading"):
        try:
            level = min(6, max(1, int(style_name.split()[-1])))
            tag = f"h{level}"
        except ValueError:
            pass
    content = "".join(run_html(run) for run in paragraph.runs) or "&nbsp;"
    num_pr = paragraph._p.pPr.numPr if paragraph._p.pPr is not None else None
    bullet = '<span class="bullet">•</span>' if num_pr is not None else ""
    return f'<{tag} class="{esc(style_name)}" style="{css(props)}">{bullet}{content}</{tag}>'


def cell_shading(cell: _Cell) -> str | None:
    fills = cell._tc.xpath("./w:tcPr/w:shd/@w:fill")
    return f"#{fills[0]}" if fills and fills[0] not in ("auto", "nil") else None


def table_html(table: Table) -> str:
    rows = []
    seen = set()
    for row in table.rows:
        cells = []
        for cell in row.cells:
            key = id(cell._tc)
            if key in seen:
                continue
            seen.add(key)
            grid_span = cell._tc.xpath("./w:tcPr/w:gridSpan/@w:val")
            colspan = int(grid_span[0]) if grid_span else 1
            width = points(cell.width)
            body = "".join(block_html(block) for block in iter_blocks(cell))
            attrs = f' colspan="{colspan}"' if colspan > 1 else ""
            cells.append(f'<td{attrs} style="{css([("width", width), ("background", cell_shading(cell))])}">{body}</td>')
        rows.append(f"<tr>{''.join(cells)}</tr>")
    return f'<table class="{esc(table.style.name if table.style else "")}"><tbody>{"".join(rows)}</tbody></table>'


def block_html(block) -> str:
    return paragraph_html(block) if isinstance(block, Paragraph) else table_html(block)


def section_content(container) -> str:
    return "".join(block_html(block) for block in iter_blocks(container))


def convert(path: Path) -> Path:
    doc = Document(path)
    section = doc.sections[0]
    width = section.page_width.inches
    height = section.page_height.inches
    page_css = css([
        ("padding-top", f"{section.top_margin.inches:.4f}in"),
        ("padding-right", f"{section.right_margin.inches:.4f}in"),
        ("padding-bottom", f"{section.bottom_margin.inches:.4f}in"),
        ("padding-left", f"{section.left_margin.inches:.4f}in"),
    ])
    headers = []
    footers = []
    for sec in doc.sections:
        header = section_content(sec.header)
        footer = section_content(sec.footer)
        if header and header not in headers:
            headers.append(header)
        if footer and footer not in footers:
            footers.append(footer)
    body = section_content(doc)
    title = esc(path.stem)
    output = f'''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{title}</title>
<style>
@page {{ size: {width:.4f}in {height:.4f}in; margin: 0; }}
* {{ box-sizing: border-box; }}
html {{ background: #e5e7eb; }}
body {{ margin: 0; color: #000; font-family: Arial, sans-serif; font-size: 11pt; line-height: 1.15; }}
.page {{ width: {width:.4f}in; min-height: {height:.4f}in; margin: 18px auto; background: white; {page_css}; box-shadow: 0 2px 14px rgba(0,0,0,.18); overflow: hidden; }}
p, h1, h2, h3, h4, h5, h6 {{ margin: 0 0 8pt; white-space: pre-wrap; }}
table {{ width: 100%; border-collapse: collapse; table-layout: fixed; margin: 0 0 8pt; }}
td, th {{ border: 1px solid #000; padding: 3pt 5pt; vertical-align: top; overflow-wrap: break-word; }}
td p:last-child {{ margin-bottom: 0 !important; }}
img {{ max-width: 100%; height: auto; vertical-align: middle; }}
.tab {{ display: inline-block; width: .5in; }} .bullet {{ display: inline-block; width: 18pt; }}
.document-header, .document-footer {{ width: 100%; }}
@media print {{ html {{ background: white; }} .page {{ margin: 0; box-shadow: none; }} }}
</style></head><body><main class="page">
<header class="document-header">{"".join(headers)}</header>
<article>{body}</article>
<footer class="document-footer">{"".join(footers)}</footer>
</main></body></html>'''
    out = path.with_suffix(".html")
    out.write_text(output, encoding="utf-8")
    return out


if __name__ == "__main__":
    for name in FILES:
        print(convert(ROOT / name))
