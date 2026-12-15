"""Persist source font evidence and typography of canonical text runs."""
from difflib import SequenceMatcher
from presentation import _runs
from importers.cambridge.layout_common import normalize


def font_family(font, flags):
    """Return a generic family only when the PDF supplies usable evidence."""
    name = font.lower()
    # Merged anonymous PDF fonts can report misleading family flags.
    if name in ('', 'allandnone'):
        return None
    if flags & 8 or any(s in name for s in ('courier', 'mono', 'consolas', 'typewriter')):
        return 'monospace'
    if any(s in name for s in ('sans', 'arial', 'helvetica', 'calibri', 'verdana')):
        return 'sans-serif'
    if flags & 4 or any(s in name for s in ('times', 'serif', 'georgia', 'garamond')):
        return 'serif'
    return None


def capture_typography(lines, text, formulas=(), *, prose=True):
    evidence, characters, styles = [], [], []
    for line_id, line in lines:
        fixed_fonts = {span.get('font') for span in line['spans'] if span.get('fixed_pitch')}
        for span in line['spans']:
            evidence.append({'line_id': line_id, **{key: span[key] for key in
                ('text', 'font', 'flags', 'size', 'bbox', 'fixed_pitch', 'text_matrix', 'style_ranges') if key in span},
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
            if span.get('font'):
                style['source_font'] = span['font']
            # Extend measured evidence only to short/inconclusive fragments. A
            # long mixed-font span with the same merged name may be proportional.
            enough_text = len(raw) >= 8 and len({c for c in raw if not c.isspace()}) >= 5
            measured = span.get('fixed_pitch') or (span.get('font') in fixed_fonts and not enough_text)
            family = 'monospace' if measured else font_family(font, flags)
            if family:
                style['font_family'] = family
            if family == 'monospace':
                style['monospace'] = True
            # Source spans can contain multiple faces under one anonymous font.
            # Keep per-character styles before normalisation and text matching;
            # never replace the whole span's family with an inline code fragment.
            raw_styles = [style.copy() for _ in raw]
            for fragment in span.get('style_ranges', ()):
                if len(raw) != len(span['text']):
                    # Source-relative offsets cannot be reused after a glyph
                    # expands to multiple decoded characters without a map.
                    continue
                start, end = fragment.get('start'), fragment.get('end')
                if not isinstance(start, int) or not isinstance(end, int) or not 0 <= start < end <= len(raw):
                    continue
                overrides = {key: fragment[key] for key in
                             ('bold', 'italic', 'monospace', 'font_family') if key in fragment}
                for position in range(start, end):
                    raw_styles[position].update(overrides)
            value_styles = [style.copy() for _ in value]
            for match in SequenceMatcher(None, raw, value, autojunk=False).get_matching_blocks():
                value_styles[match.b:match.b + match.size] = raw_styles[match.a:match.a + match.size]
            characters.extend(value)
            styles.extend(value_styles)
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
