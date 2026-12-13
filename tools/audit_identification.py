"""Read-only corpus audit. Evidence stays in an explicitly chosen local JSON file."""
import argparse
import base64
from collections import Counter, defaultdict
import hashlib
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from importers.browser_api import inspect_document, expand_archive
from importers.cambridge.cambridge import parse_file_name, parse_first_page
import pymupdf


def audit(root):
    rows = []
    for path in sorted(root.rglob('*')):
        if not path.is_file():
            continue
        data = path.read_bytes()
        row = {'path': path.relative_to(root).as_posix(), 'sha256': hashlib.sha256(data).hexdigest()}
        if path.suffix.lower() == '.zip':
            row.update(inspect_document(data, path.name))
            try:
                expanded = expand_archive(data, path.name)
                row['members'] = []
                for entry in expanded['members']:
                    payload = base64.b64decode(entry['data_base64'])
                    member = {'name': entry['member_path'], **entry['classification'], 'bytes': len(payload)}
                    if entry['classification']['media_type'] == 'application/pdf' and entry['classification'].get('readable') is not False:
                        with pymupdf.open(stream=payload, filetype='pdf') as pdf:
                            member['cover'] = pdf[0].get_text()
                    row['members'].append(member)
            except Exception as error:
                row['archive_error'] = str(error)
        elif path.suffix.lower() == '.pdf':
            try:
                with pymupdf.open(stream=data, filetype='pdf') as pdf:
                    row['cover'] = pdf[0].get_text()
                row['filename_metadata'] = parse_file_name(path)
                row['cover_metadata'] = parse_first_page(row['cover'])
                row.update(inspect_document(data, path.name))
            except Exception as error:
                row.update(kind='unreadable', error=str(error))
        else:
            row['kind'] = 'resource'
        rows.append(row)
    hashes = defaultdict(list)
    for row in rows:
        hashes[row['sha256']].append(row['path'])
    expanded = [*rows, *(member for row in rows for member in row.get('members', []))]
    unique = {row['sha256']: row for row in expanded}
    return {'root': str(root), 'listed_files': len(rows), 'expanded_members': len(expanded) - len(rows),
            'counts': dict(Counter(row['kind'] for row in rows)),
            'counts_including_members': dict(Counter(row['kind'] for row in expanded)),
            'unique_content_counts': dict(Counter(row['kind'] for row in unique.values())),
            'validation_counts': dict(Counter(row.get('validation', {}).get('state', 'not_applicable') for row in rows)),
            'duplicates': [paths for paths in hashes.values() if len(paths) > 1], 'documents': rows}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('corpus', type=Path)
    parser.add_argument('--output', required=True, type=Path)
    args = parser.parse_args()
    result = audit(args.corpus)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(result, indent=2), encoding='utf-8')
    print(json.dumps({'counts': result['counts'], 'duplicate_groups': len(result['duplicates'])}))
