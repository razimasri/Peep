"""Merge Cambridge final timetable PDFs into the reference index offline.

Pass official /Images/ filenames. Only layouts with independently matching
weekly and alphabetical component lists are accepted. Never infer missing
variants, amend verified editions or carry a paper type into another year.
"""
import argparse
from collections import Counter
from datetime import date
import json
from pathlib import Path
import re

import pymupdf

INDEX = Path(__file__).resolve().parents[1] / 'importers/cambridge/cambridge_syllabi.json'
LEVELS = {'Cambridge IGCSE': 'IG', 'Cambridge IGCSE (9–1)': '9-1',
          'Cambridge O Level': 'OL', 'Cambridge International AS Level': 'AS',
          'Cambridge International A Level': 'AL'}


def observations(pages, url, checked):
    cover = pages[0]
    title = re.search(r'Cambridge Final Exam Timetable (June|November|March) (\d{4})', cover)
    location = re.search(r'Administrative zone ([1-6])( \(UK\))?\s*$', cover, re.M)
    version = re.search(r'Version ([\d.]+)', cover)
    if not (title and location and version):
        raise ValueError(f'Unrecognised timetable cover: {url}')
    weekly, alphabetical, rows = [], [], {}
    for page, text in enumerate(pages[1:], 2):
        window = 'Test date window' in text
        lines = [line.strip() for line in text.splitlines() if line.strip()]
        level = None
        for i, token in enumerate(lines):
            if token in LEVELS:
                level = LEVELS[token]
            if not re.fullmatch(r'\d{4}/\d{2}', token):
                continue
            code, component = token.split('/')
            if window:
                label, minutes = lines[i-1], None
                if not level:
                    raise ValueError(f'Unknown assessment level for {token}')
            elif 'Syllabus/Component\nCode\nDuration\nSession' in text:
                weekly.append(token)
                start = next((j for j in range(i-2, max(-1, i-5), -1) if lines[j] in LEVELS.values()), None)
                if start is None or not re.fullmatch(r'(?:\d+h\s*)?(?:\d+m)?', lines[i+1]):
                    raise ValueError(f'Unrecognised row for {token} on page {page}')
                level, label = lines[start], ' '.join(lines[start+1:i])
                minutes = sum(int(n) * (60 if unit == 'h' else 1)
                              for n, unit in re.findall(r'(\d+)([hm])', lines[i+1]))
            elif 'Syllabus/Component\nCode\nDuration\nDate' in text:
                alphabetical.append(token)
                continue
            else:
                raise ValueError(f'Unexpected layout on page {page}: {token}')
            if token in rows:
                raise ValueError(f'Duplicate component: {token}')
            suffix = re.search(r'\(([^()]+)\)$', label)
            descriptor = suffix[1] if suffix else None
            if descriptor in {'Double Award', 'Speaking Endorsement', 'Count-in Speaking', 'as an Additional Language'}:
                descriptor = None
            rows[token] = dict(exam_year=int(title[2]), series=title[1].lower(), zone=location[1],
                               region='UK' if location[2] else None, level=level,
                               component_code=component, printed_label=label,
                               component_descriptor=descriptor, duration_minutes=minutes, assessment_window=window,
                               source=dict(kind='official_exam_timetable', url=url, pdf_page=page,
                                           document_version=version[1], checked_on=checked))
    if not weekly or Counter(weekly) != Counter(alphabetical):
        raise ValueError(f'Weekly and alphabetical component indexes disagree: {url}')
    return rows


def merge(index, rows):
    for token, obs in rows.items():
        code = token.split('/')[0]
        if code not in index:
            raise ValueError(f'Add a reviewed syllabus identity for {code}: {obs["printed_label"]}')
        entries = index[code].setdefault('timetable_observations', [])
        # A new publication may disagree with old evidence. Keep both sources.
        key = (obs['source']['url'], obs['source']['document_version'], obs['component_code'])
        for i, old in enumerate(entries):
            if (old['source']['url'], old['source']['document_version'] or obs['source']['document_version'],
                    old['component_code']) == key:
                if any(old[field] != obs[field] for field in ('exam_year', 'series', 'zone')):
                    raise ValueError(f'Conflicting source identity for {token}')
                entries[i] = obs
                break
        else:
            entries.append(obs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('pdfs', nargs='+', type=Path)
    parser.add_argument('--checked', type=date.fromisoformat, default=date.today())
    parser.add_argument('--index', type=Path, default=INDEX)
    args = parser.parse_args()
    index = json.loads(args.index.read_text(encoding='utf8'))
    for path in sorted(args.pdfs):
        with pymupdf.open(path) as pdf:
            rows = observations([p.get_text() for p in pdf], 'https://www.cambridgeinternational.org/Images/' + path.name,
                                args.checked.isoformat())
        merge(index, rows)
        print(path.name, len(rows))
    for record in index.values():
        record['timetable_observations'].sort(key=lambda o: (o['exam_year'], o['series'], o['zone'],
                                                            o.get('region') or '', o['component_code'], o['source']['url']))
    args.index.write_text(json.dumps(index, indent=2, ensure_ascii=False, sort_keys=True) + '\n', encoding='utf8', newline='\n')


if __name__ == '__main__':
    main()
