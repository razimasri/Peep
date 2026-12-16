"""Deterministic Cambridge filename claims, printed evidence and validation.

Recognition does not certify metadata and never certifies extractability. Filename
claims are checked against printed evidence; absent claims cannot supply missing
printed identity. Copyright dates are not examination dates.
"""
from pathlib import Path
from functools import lru_cache
import json
import re


@lru_cache(maxsize=1)
def syllabus_index():
    try:
        return json.loads((Path(__file__).resolve().parents[2] / 'webui' / 'whiskers' / 'cambridge_syllabi.json').read_text(encoding='utf-8'))
    except (OSError, ValueError):
        return {}


def syllabus_reference(placement):
    """Advisory evidence only. A paper number does not establish variant availability."""
    board, code, year, session, paper, variant = (list(placement) + [None] * 6)[:6]
    record = syllabus_index().get(code) if board == 'Cambridge' else None
    if not record:
        return {}
    info = {'subject': record['subject'], 'qualification': record['qualification']}
    if record.get('typography_default'):
        info['typography'] = record['typography_default']
    if not year or session == 'y':
        return info
    for edition in record.get('editions', []):
        if not (edition['exam_year_from'] <= int(year) <= edition['exam_year_to']
                and edition['components_status'] == 'verified_assessment_overview'):
            continue
        info.update(edition=edition['edition_id'], source=edition['source'])
        if paper:
            component = next((c for c in edition['components'] if c['number'] == paper), None)
            if component:
                info['component'] = component
            else:
                info['advisory'] = f"Check paper {paper}: not listed in the {edition['edition_id']} assessment overview."
        break
    series = {'s': 'june', 'w': 'november', 'm': 'march'}.get(session)
    for obs in record.get('timetable_observations', []):
        if (obs['exam_year'] == int(year) and obs['series'] == series and paper
                and _component(obs['component_code']) == (paper, variant or None)):
            info.setdefault('timetable', []).append(obs)
    return info

KINDS = {
    'qp': 'question_paper', 'ms': 'mark_scheme', 'er': 'examiner_report',
    'gt': 'grade_threshold', 'ci': 'confidential_instructions', 'eq': 'erratum',
    'pm': 'pre_release_material', 'notice': 'administrative_notice', 'sy': 'syllabus',
}
ALIASES = {'pre': 'pm', 'spm': 'pm', 'sp': 'qp', 'sm': 'ms', 'ir': 'ci'}
FIELDS = ('syllabus', 'session', 'year', 'type', 'paper', 'timezone')
ROLE = r'qp|ms|er|gt|ci|eq|pm|pre|spm|sp|sm|ir|sy'


def _metadata(**values):
    return dict(syllabus=[], session=None, year=None, type=None, paper=None, timezone=None) | values


def _component(code):
    # Cambridge's specimen 01 is component 1, not component 0 variant 1.
    if code.startswith('0'):
        code = code[1:]
    return (code[0], code[1:] or None) if code else (None, None)


def parse_file_name(file_path):
    """Parse complete conventional names or explicit descriptive specimen claims.

    Anchored matching deliberately rejects suffixes such as ``_ms_1+2+3`` rather
    than pretending the first component represents a combined document.
    """
    stem = re.sub(r'\s+\(\d+\)$', '', Path(file_path).stem.lower())
    head = re.fullmatch(r'(?P<syllabus>\d{4})_(?P<session>[smwy])(?P<year>\d{2})_(?P<tail>.+)', stem)
    if head:
        tail = head['tail']
        notice = tail.endswith('_notice')
        if notice:
            tail = tail[:-7]
        conventional = re.fullmatch(rf'(?P<type>{ROLE})(?:_(?P<code>\d{{1,2}}))?', tail)
        alternate = re.fullmatch(rf'(?P<paper>\d)_(?P<variant>\d)_(?P<type>{ROLE})', tail)
        match = conventional or alternate
        if not match:
            return None
        role = ALIASES.get(match['type'], match['type'])
        paper, variant = (None, None)
        if conventional and match['code']:
            paper, variant = _component(match['code'])
        elif alternate:
            paper, variant = match['paper'], match['variant']
        if role in {'er', 'gt', 'sy'} and (paper, variant) == ('0', '0'):
            paper, variant = None, None
        return _metadata(syllabus=[head['syllabus']], session=head['session'], year=head['year'],
                         type='notice' if notice else role, paper=paper, timezone=variant)
    # Publisher archive members also place the component before the date, or
    # give a four-digit year without claiming an examination session.
    member = re.fullmatch(r'(?P<syllabus>\d{4})_(?P<code>\d{1,2})_(?:'
                          r'PRE_(?P<year>20\d{2})|(?P<session>[smw])(?P<short_year>\d{2})_PM_NOTICE)', stem)
    if member:
        paper, variant = _component(member['code'])
        return _metadata(syllabus=[member['syllabus']], paper=paper, timezone=variant,
                         year=member['year'][-2:] if member['year'] else member['short_year'],
                         session=member['session'], type='pm' if member['year'] else 'notice')
    if 'specimen' in stem:
        # Publisher download IDs are not syllabus numbers. Compare only claims
        # actually present in a descriptive name, never its containing directory.
        year = re.search(r'(?<!\d)(20\d{2})(?!\d)', stem)
        component = re.search(r'paper[-_ ]+(\d{1,2})(?!\d)', stem)
        role = ('ci' if 'confidential-instructions' in stem else
                'pm' if re.search(r'pre[-_ ]?release', stem) else
                'ms' if re.search(r'mark[-_ ]?scheme', stem) else 'qp')
        paper, variant = _component(component[1]) if component else (None, None)
        return _metadata(session='y', year=year[1][-2:] if year else None, type=role,
                         paper=paper, timezone=variant)
    return None


def parse_first_page(text):
    upper = text.upper().replace('\x08', '')
    flat = re.sub(r'\s+', ' ', upper)
    metadata = _metadata()
    codes = list(re.finditer(r'\b(?P<syllabus>\d{4})\s*/\s*(?P<code>\d{1,2})\b', upper))
    metadata['syllabus'] = list(dict.fromkeys(match['syllabus'] for match in codes))

    # Choose the first resource heading, not references to other resources in
    # the prose. Mark schemes themselves can contain an "IMPORTANT NOTICE".
    headings = {
        'notice': r'(?:IMPORTANT|ADMINISTRATIVE)\s+NOTICE\b',
        'eq': r'ERRAT(?:UM|A)\b',
        'pm': r'(?:SPECIMEN\s+)?PRE[- ]?RELEASE MATERIAL\b',
        'ci': r'(?:SPECIMEN\s+)?(?:SPECIAL\s+)?CONFIDENTIAL INSTRUCTIONS\b',
        'gt': r'GRADE THRESHOLDS?\b',
        'er': r'(?:PRINCIPAL )?EXAMINER(?:S|’S|\'S)? REPORT\b',
        'ms': r'(?:SPECIMEN\s+)?MARK(?:ING)?\s*SCHEME\b',
    }
    found = [(match.start(), role) for role, pattern in headings.items()
             if (match := re.search(r'^[ \t]*(?:' + pattern + ')', upper, re.M))]
    role = min(found)[1] if found else None
    if not role:
        if re.search(r'\bSYLLABUS\b', flat) and not codes and 'FOR EXAMINATION' in flat:
            role = 'sy'
        elif re.search(r'\bQUESTION PAPER\b|\bSPECIMEN PAPER\b|READ THESE INSTRUCTIONS FIRST', flat):
            role = 'qp'
    metadata['type'] = role
    if role in {'gt', 'sy'}:
        syllabi = re.findall(r'\bSYLLABUS\s+(\d{4})\b', flat)
        if not syllabi:
            syllabi = re.findall(r'\((\d{4})\)', flat)
        metadata['syllabus'] = list(dict.fromkeys(syllabi))

    specimen = bool(re.search(r'\bSPECIMEN\b', flat))
    if specimen:
        metadata['session'] = 'y'
        year = re.search(r'\bFOR EXAMINATION(?:S)?\s+(?:FROM\s+|IN\s+)?(20\d{2})\b', flat)
        if year:
            metadata['year'] = year[1][-2:]
    else:
        # A session and year printed together, including old "SESSION 2002"
        # headings, take precedence over copyright/publication years.
        date = re.search(r'\b(FEBRUARY(?:\s*/\s*MARCH)?|MARCH|MAY(?:\s*/\s*JUNE)?|JUNE|'
                         r'OCTOBER(?:\s*/\s*NOVEMBER)?|NOVEMBER)\s+(?:SESSION\s+)?(20\d{2})\b', flat)
        if date:
            metadata['session'] = {'F': 'm', 'M': 'm' if date[1] == 'MARCH' else 's',
                                   'J': 's', 'O': 'w', 'N': 'w'}[date[1][0]]
            metadata['year'] = date[2][-2:]
    if codes and role not in {'er', 'gt', 'sy'}:
        components = {_component(match['code']) for match in codes}
        if len(components) == 1:
            metadata['paper'], metadata['timezone'] = components.pop()
    return metadata


def identify_document(filename, text):
    """Return recognition and independently validated identity with evidence."""
    printed = parse_first_page(text)
    claims = parse_file_name(filename)
    issues = []
    if not re.search(r'\bCAMBRIDGE\b|\bUCLES\b|\bCIE\b|INTERNATIONAL GCSE', text.upper()):
        issues.append('No Cambridge publisher or qualification evidence on the cover.')
    for field in ('syllabus', 'session', 'year', 'type'):
        if not printed[field]:
            issues.append(f'Missing printed {field}.')
    if printed['type'] in {'qp', 'pm', 'ci', 'notice'} and not printed['paper']:
        issues.append('Missing or ambiguous printed component.')
    if claims:
        for field, value in claims.items():
            if value is not None and value != [] and value != printed[field]:
                issues.append(f'Filename {field} disagrees with the printed cover.')
    # Without a parsed filename, a fully printed identity may still be verified.
    # Unknown conventional tails are retained for review, not silently ignored.
    if claims is None and re.match(r'^\d{4}_[smwy]\d{2}_', Path(filename).stem, re.I):
        issues.append('Unrecognised Cambridge filename structure; review its claims.')
    kind = KINDS.get(printed['type'], 'other')
    return {'kind': kind, 'metadata': printed, 'filename_metadata': claims,
            'validation': {'state': 'unverified' if issues else 'verified', 'issues': issues},
            'specimen': printed['session'] == 'y'}


def meta_data_check(file_path, text):
    result = identify_document(file_path, text)
    return result['validation']['state'] == 'verified', result['metadata']
