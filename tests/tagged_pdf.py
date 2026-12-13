"""Original tagged PDFs exercising source structure rather than visual guesses."""
import pymupdf


def tagged_question_pdf():
    from synthetic_paper import question_pdf
    with pymupdf.open(stream=question_pdf(), filetype='pdf') as pdf:
        page = pdf[1]
        page.insert_text((49, 400), '99', fontname='hebo')
        stream = page.get_contents()[-1]
        pdf.update_stream(stream, b'/Artifact <</Type /Pagination /Subtype /Footer>> BDC\n' + pdf.xref_stream(stream) + b'\nEMC')
        return pdf.tobytes()


def tagged_scheme_pdf():
    with pymupdf.open() as pdf:
        page = pdf.new_page(width=595, height=842)
        page.insert_text((50, 35), "Cambridge IGCSE\n0654/32\nMARK SCHEME\nMay/June 2025\nMaximum Mark: 3", fontsize=8)
        root = pdf.get_new_xref()
        table = pdf.get_new_xref()
        rows = []
        mcid = 0
        for row_index, values in enumerate((("Question", "Answer", "Marks"), ("1", "A", "1"), ("2", "method result", "2"))):
            row = pdf.get_new_xref()
            rows.append(row)
            cells = []
            for column, text in enumerate(values):
                cell = pdf.get_new_xref()
                cells.append(cell)
                # Deliberately stagger the cells: geometry-only baseline
                # matching must not be the reason this fixture succeeds.
                page.insert_text((50 + 170 * column, 160 + 80 * row_index + 12 * column), text, fontsize=10)
                stream = page.get_contents()[-1]
                pdf.update_stream(stream, b'/Span << /MCID %d >> BDC\n' % mcid + pdf.xref_stream(stream) + b'\nEMC')
                role = 'TH' if row_index == 0 else 'AnswerCell'
                pdf.update_object(cell, f'<</Type /StructElem /S /{role} /P {row} 0 R /Pg {page.xref} 0 R /K {mcid}>>')
                mcid += 1
            pdf.update_object(row, f'<</Type /StructElem /S /TR /P {table} 0 R /K [' + ' '.join(f'{c} 0 R' for c in cells) + ']>>')
        pdf.update_object(table, f'<</Type /StructElem /S /Table /P {root} 0 R /K [' + ' '.join(f'{r} 0 R' for r in rows) + ']>>')
        pdf.update_object(root, f'<</Type /StructTreeRoot /RoleMap <</AnswerCell /TD>> /K {table} 0 R>>')
        pdf.xref_set_key(pdf.pdf_catalog(), 'StructTreeRoot', f'{root} 0 R')
        for text, tag, y in (
            ('Repeated page heading', '/Artifact <</Type /Pagination /Subtype /Header>> BDC', 120),
            ('Repeated page footer', '/Artifact <</Type /Pagination /Subtype /Footer>> BDC', 440),
            ('Meaningful unclassified artifact', '/Artifact BMC', 470),
            ('Useful ordinary paragraph', '/P <</MCID 99>> BDC', 500),
        ):
            page.insert_text((50, y), text, fontsize=10)
            stream = page.get_contents()[-1]
            pdf.update_stream(stream, tag.encode() + b'\n' + pdf.xref_stream(stream) + b'\nEMC')
        return pdf.tobytes()
