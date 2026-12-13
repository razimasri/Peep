"""Persist source font evidence and typography of canonical text runs."""
from difflib import SequenceMatcher
from presentation import _runs
from importers.cambridge.layout_common import normalize


def capture_typography(lines, text, formulas=(), *, prose=True):
    evidence, characters, styles = [], [], []
    for line_id, line in lines:
        for span in line['spans']:
            evidence.append({'line_id': line_id, **{key: span[key] for key in
                ('text', 'font', 'flags', 'size', 'bbox') if key in span},
                **({'decoded_text': span['decoded_text']} if 'decoded_text' in span else {})})
            value = normalize({'spans': [span]})
            # Keep span boundary whitespace for matching source words faithfully.
            raw = span.get('decoded_text', span['text'])
            if raw[:1].isspace(): value = ' ' + value
            if raw[-1:].isspace(): value += ' '
            font = span.get('font', '').lower()
            flags = span.get('flags', 0)
            style = {'bold': bool(flags & 16) or 'bold' in font,
                     'italic': bool(flags & 2) or any(s in font for s in ('italic', 'oblique')),
                     'monospace': bool(flags & 8) or any(s in font for s in ('courier', 'mono', 'consolas', 'typewriter'))}
            characters.extend(value)
            styles.extend([style] * len(value))
        characters.append('\n'); styles.append({})
    source = ''.join(characters)
    mappings = []
    spans = [(f[0], f[1], f[2]) for f in formulas]
    for normalize_prose in {False, prose}:
        for run in _runs('typography', text, spans, prose=normalize_prose):
            value = run.get('text')
            if not value: continue
            assigned = [{} for _ in value]
            for match in SequenceMatcher(None, source, value, autojunk=False).get_matching_blocks():
                for offset in range(match.size):
                    assigned[match.b + offset] = styles[match.a + offset]
            runs = []
            for char, style in zip(value, assigned):
                if runs and {k:v for k,v in runs[-1].items() if k != 'text'} == style:
                    runs[-1]['text'] += char
                else: runs.append({'text': char, **style})
            source_styles = [s for c, s in zip(characters, styles) if c.strip() and s]
            mapping = {'text': value, 'runs': runs}
            if source_styles and all(s.get('monospace') for s in source_styles):
                mapping['code_line'] = True
            if mapping not in mappings: mappings.append(mapping)
    return evidence, mappings
