"""A local text view for reviewing the extraction alongside the marked-up PDFs."""
from collections import defaultdict
from html import escape
import json
import os


def part_label(path):
    return "".join(f"({segment})" for segment in path.split("/") if segment)


def blocks_for(conn, part, choice, library, review):
    fragments = []
    labels = defaultdict(list)
    linked_blocks = set()
    for figure_id, label_id, text in conn.execute(
        """SELECT fc.figure_block_id, label.id, label.plain_text FROM figure_component fc
           JOIN content_block figure ON figure.id=fc.figure_block_id
           JOIN content_block label ON label.id=fc.label_block_id
           WHERE figure.part_id=? AND figure.choice_id IS ? AND figure.asset_file_id IS NOT NULL
           AND label.part_id=figure.part_id AND label.choice_id IS figure.choice_id
           ORDER BY fc.position""", (part, choice),
    ):
        labels[figure_id].append(text or "")
        linked_blocks.add(label_id)
    rows = conn.execute(
        """SELECT cb.id, cb.kind, cb.plain_text, lf.relative_path, cb.payload_json
           FROM content_block cb LEFT JOIN local_file lf ON lf.id=cb.asset_file_id
           WHERE cb.part_id=? AND cb.choice_id IS ? ORDER BY cb.position""", (part, choice),
    )
    for block_id, kind, text, asset, payload in rows:
        if block_id in linked_blocks:
            continue
        detail = json.loads(payload).get("model_detail")
        if text:
            fragments.append(f"<p>{escape(text)}</p>")
        if asset:
            uri = os.path.relpath(library / asset, review).replace("\\", "/")
            image = f'<img loading="lazy" src="{escape(uri, quote=True)}" alt="{escape(kind)} crop">'
            if block_id in labels:
                label_lines = "<br>".join(escape(label) for label in labels[block_id])
                image = f"<figure>{image}<figcaption>{label_lines}</figcaption></figure>"
            fragments.append(image)
        if detail:
            fragments.append(f'<p class="note">{escape(detail)}</p>')
        if not text and not asset and not detail:
            fragments.append(f'<p class="note">{escape(kind.replace("_", " "))}</p>')
    return "".join(fragments)


def question_details(conn, paper_id, component, library, review, *, qp_pdf=None, ms_pdf=None, method="AI",
                     question_only=False):
    qp_pdf = qp_pdf or f"0654_m25_qp_{component}-review.pdf"
    ms_pdf = ms_pdf or f"0654_m25_ms_{component}-review.pdf"
    sections = []
    questions = conn.execute(
        """SELECT q.printed_label, r.id FROM question q
           JOIN question_revision r ON r.question_id=q.id WHERE q.paper_id=?
           ORDER BY CAST(q.printed_label AS INTEGER)""", (paper_id,),
    )
    for label, revision in questions:
        parts = conn.execute(
            """SELECT id, parent_id, part_path, maximum_marks FROM question_part
               WHERE revision_id=? ORDER BY parent_id, position""", (revision,),
        ).fetchall()
        children = defaultdict(list)
        for part in parts:
            children[part[1]].append(part)

        def review_part(part):
            part_id, _, path, marks = part
            source_pages = conn.execute(
                """SELECT DISTINCT sr.page_index + 1 FROM part_source ps
                   JOIN source_region sr ON sr.id=ps.region_id WHERE ps.part_id=? ORDER BY 1""", (part_id,),
            ).fetchall()
            source_links = " · ".join(f'<a href="{qp_pdf}#page={page}">PDF p. {page}</a>' for (page,) in source_pages)
            title = "Q" + escape(label + part_label(path))
            if marks is not None:
                title += f" [{marks}]"
            content = blocks_for(conn, part_id, None, library, review)
            for choice_id, option in conn.execute(
                "SELECT id,label FROM question_choice WHERE part_id=? ORDER BY position", (part_id,),
            ):
                content += f"<div class='option'><b>{escape(option)}</b>{blocks_for(conn, part_id, choice_id, library, review)}</div>"

            answers = []
            entries = () if question_only else conn.execute(
                """SELECT me.id, me.maximum_marks, me.answer_text, me.guidance_text, me.rules_json
                   FROM part_mark_entry pme JOIN mark_entry me ON me.id=pme.entry_id
                   WHERE pme.part_id=? ORDER BY me.position""", (part_id,),
            )
            for entry, maximum, answer, guidance, rules in entries:
                key = json.loads(rules).get("correct_choice")
                pages = conn.execute(
                    """SELECT DISTINCT sr.page_index + 1 FROM mark_entry_source ms
                       JOIN source_region sr ON sr.id=ms.region_id WHERE ms.entry_id=? ORDER BY 1""", (entry,),
                ).fetchall()
                links = " · ".join(f'<a href="{ms_pdf}#page={page}">Scheme p. {page}</a>' for (page,) in pages)
                fields = " ".join(filter(None, (f"[{maximum}]" if maximum is not None else "", key, answer)))
                answers.append(f"<p>{escape(fields)}</p><p class='note'>{escape(guidance or '')} {links}</p>")
            if answers:
                content += f'<div class="mark"><b>Proposed marking</b>{"".join(answers)}</div>'
            subparts = "".join(review_part(child) for child in children[part_id])
            return f'<section><h3>{title}</h3><p class="note">{source_links}</p>{content}{subparts}</section>'

        sections.append(
            f'<details id="q{escape(label)}"><summary>Question {escape(label)}</summary>'
            + "".join(review_part(top) for top in children[None]) + "</details>"
        )
    scheme_link = "" if question_only else f' · <a href="{ms_pdf}">Mark scheme overlay</a>'
    page = f"""<!doctype html><html lang="en"><meta charset="utf-8">
<title>Peep · Paper {component} extracted questions</title>
<style>
body{{font:16px/1.5 system-ui,sans-serif;max-width:64rem;margin:2rem auto;padding:0 1rem;color:#182333}}
details{{border:1px solid #bdc9d2;padding:.7rem 1rem;margin:.65rem 0;border-radius:5px}}
summary{{cursor:pointer;font-weight:650}}section section{{margin-left:1rem;border-left:2px solid #d2dce2;padding-left:1rem}}
p{{white-space:pre-wrap;margin:.25rem 0 .6rem}}h3{{margin-bottom:0}}.note{{color:#4b5c6d;font-size:.9rem}}
img{{max-width:100%;max-height:30rem;object-fit:contain;display:block;margin:.5rem 0}}
.option{{display:flex;gap:1rem;align-items:baseline}}.mark{{background:#edf6ef;padding:.5rem .9rem;margin:.7rem 0}}
a{{color:#124b92}}
</style>
<p><a href="index.html">Review index</a> · <a href="{qp_pdf}">Question paper overlay</a>{scheme_link}</p>
<h1>Paper {component} · Extracted questions</h1>
<p>{escape(method)} draft. Use the source-page links to check wording, visual regions, choices and proposed mark alignment.</p>
{"".join(sections)}</html>"""
    (review / f"paper-{component}.html").write_text(page, encoding="utf-8")
