"""Shared source inspection and bounded ZIP ingestion, without content extraction.

ZIP names are data, never filesystem destinations. Expansion is all-or-nothing;
nested containers are retained without recursive expansion. Content identity and
source occurrences are separate so duplicate bytes never lose their provenance.
"""
import base64
from dataclasses import dataclass
import hashlib
import io
import json
import mimetypes
from pathlib import Path, PurePosixPath
import re
import stat
import zipfile
import zlib

from .cambridge.identification import identify_document, syllabus_reference

# The instance uses Python's built-in mappings, not the Windows registry or
# machine /etc/mime.types consulted by the module-level guess_type function.
MEDIA_TYPES = mimetypes.MimeTypes()


def check_basename(filename):
    if not filename or filename in {'.', '..'} or any(c in filename for c in '/\\:\x00'):
        raise ValueError('Submit a source basename, not a filesystem path.')


def digest(data):
    return hashlib.sha256(data).hexdigest()


def inspect_document(data, filename, *, router_path='auto'):
    check_basename(filename)
    data = bytes(data)
    result = {'sha256': digest(data), 'kind': 'other', 'media_type': 'application/octet-stream',
              'capability': {'state': 'unsupported'}, 'extraction': {'state': 'not_attempted'}}
    if filename.lower().endswith('.zip'):
        return result | {'kind': 'archive', 'media_type': 'application/zip'}
    if not filename.lower().endswith('.pdf') and not data.startswith(b'%PDF-'):
        return result | {'kind': 'resource', 'media_type': MEDIA_TYPES.guess_type(filename)[0] or 'application/octet-stream'}
    import pymupdf
    with pymupdf.open(stream=data, filetype='pdf') as pdf:
        if not pdf.is_pdf or not pdf.page_count or pdf.needs_pass:
            raise ValueError('PDF is empty, invalid or requires a password.')
        cover = pdf[0].get_text()
    result.update(identify_document(filename, cover), media_type='application/pdf')
    from .extraction_versions import COMPONENTS
    result['identification_components'] = {'metadata': COMPONENTS['metadata'].version}
    if result['validation']['state'] != 'verified':
        result['issue'] = ' '.join(result['validation']['issues']) + ' You can keep the source in the catalogue for reference.'
        return result
    metadata = result['metadata']
    if 'IGCSE' in cover.upper() and metadata['year']:
        from benchmark.local_store import source_path
        result['repository_path'] = source_path(metadata)
    if len(metadata['syllabus']) == 1 and metadata['year']:
        result['series'] = ['Cambridge', metadata['syllabus'][0], 2000 + int(metadata['year']), metadata['session']]
        if metadata['paper']:
            result['paper'] = [*result['series'], metadata['paper'], metadata['timezone'] or '']
        reference = syllabus_reference(result.get('paper', result['series']))
        if reference:
            result['syllabus_reference'] = reference
    if result['kind'] in {'question_paper', 'mark_scheme'} and not result['specimen'] and 'paper' in result:
        from .kernel import resolve_route
        try:
            route = resolve_route(filename, cover, router_path='auto' if result['kind'] == 'mark_scheme' else router_path)
        except ValueError as error:
            result['capability']['reason'] = str(error)
        else:
            result['route'] = route.path
            result['capability'] = {'state': 'candidate', 'route': route.path}
    return result


@dataclass(frozen=True)
class ArchiveLimits:
    compressed_bytes: int = 64 * 1024 * 1024
    members: int = 256
    member_bytes: int = 32 * 1024 * 1024
    expanded_bytes: int = 128 * 1024 * 1024
    compression_ratio: int = 200
    path_depth: int = 16


def _member_path(entry, limits):
    name = entry.orig_filename
    if not name or '\x00' in name or '\\' in name or ':' in name or name.startswith('/'):
        raise ValueError('Unsafe archive member path.')
    parts = name.rstrip('/').split('/')
    if len(parts) > limits.path_depth or any(part in {'', '.', '..'} for part in parts):
        raise ValueError('Unsafe archive member path or excessive path depth.')
    if any(part.rstrip(' .') != part or re.match(r'^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)', part, re.I)
           or any(ord(c) < 32 or c in '<>"|?*' for c in part) for part in parts):
        raise ValueError('Unsafe archive member path.')
    mode = entry.external_attr >> 16
    if stat.S_IFMT(mode) not in {0, stat.S_IFREG, stat.S_IFDIR}:
        raise ValueError('Archive links and special files are not supported.')
    if entry.flag_bits & 1:
        raise ValueError('Encrypted archive members are not supported.')
    if entry.compress_type not in {zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED}:
        raise ValueError('Unsupported ZIP compression method.')
    return '/'.join(parts)


def expand_archive(data, filename, *, limits=None, router_path='auto'):
    """JSON-safe expansion for both adapters. Never extract to member paths."""
    check_basename(filename)
    limits = limits or ArchiveLimits()
    data = bytes(data)
    if len(data) > limits.compressed_bytes:
        raise ValueError('ZIP exceeds the compressed size limit.')
    container_hash = digest(data)
    members = []
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > limits.members:
            raise ValueError('ZIP exceeds the member count limit.')
        seen, total = set(), 0
        for entry in entries:
            member_path = _member_path(entry, limits)
            key = member_path.casefold()
            if key in seen:
                raise ValueError('ZIP contains duplicate or case-colliding member paths.')
            seen.add(key)
            total += entry.file_size
            if entry.file_size > limits.member_bytes or total > limits.expanded_bytes:
                raise ValueError('ZIP exceeds the expanded size limit.')
            if entry.file_size > max(1, entry.compress_size) * limits.compression_ratio:
                raise ValueError('ZIP exceeds the compression ratio limit.')
        for entry in entries:
            if entry.is_dir():
                continue
            with archive.open(entry) as stream:
                payload = stream.read(limits.member_bytes + 1)
            if len(payload) != entry.file_size or len(payload) > limits.member_bytes:
                raise ValueError('ZIP member size disagrees with its directory.')
            member_path = _member_path(entry, limits)
            name = PurePosixPath(member_path).name
            try:
                classification = inspect_document(payload, name, router_path=router_path)
            except Exception as error:
                classification = {'sha256': digest(payload), 'kind': 'other', 'media_type': 'application/pdf',
                                  'issue': str(error), 'readable': False,
                                  'capability': {'state': 'unsupported'}, 'extraction': {'state': 'not_attempted'}}
            members.append({'filename': name, 'member_path': member_path,
                            'classification': classification, 'data_base64': base64.b64encode(payload).decode('ascii'),
                            'origin': {'container_sha256': container_hash, 'member_path': member_path,
                                       'original_filename': name}})
    return {'sha256': container_hash, 'members': members, 'nested_expansion': False}


def record_occurrence(conn, document, name, classification, origin, container=None, member_path=''):
    """Record the source location and its own verification evidence on either platform."""
    conn.execute('INSERT OR IGNORE INTO document_occurrence '
                 '(document_id, original_filename, source_path, container_document_id, member_path, identification_json) '
                 'VALUES (?,?,?,?,?,?)', (document, name, origin, container, member_path, json.dumps(classification)))
    if classification.get('validation', {}).get('state') == 'verified':
        metadata = classification['metadata']
        for code in metadata['syllabus']:
            conn.execute('INSERT OR IGNORE INTO document_identity VALUES (?,?,?,?,?,?,?)',
                         (document, 'Cambridge', code, 2000 + int(metadata['year']), metadata['session'],
                          metadata['paper'] or '', metadata['timezone'] or ''))


def ingest_sources(conn, library, sources, *, router_path='auto'):
    """Catalogue native paths, retaining containers and every content occurrence.

    Caller owns the transaction and schema. No deletion, extraction, or metadata
    upgrade of an existing document occurs here.
    """
    from benchmark.local_store import LocalStore
    store = LocalStore(conn, Path(library))
    documents = []

    def save(data, name, classification, origin, container=None, member_path=''):
        sha = digest(data)
        file_id = store.file_bytes(f'sources/{sha[:2]}/{sha}', data, classification['media_type'])
        prior = conn.execute('SELECT id FROM document WHERE file_id=?', (file_id,)).fetchone()
        document = prior[0] if prior else store.insert(
            'document', file_id=file_id, kind=classification['kind'], original_filename=name,
            metadata_json=json.dumps(classification))
        record_occurrence(conn, document, name, classification, origin, container, member_path)
        documents.append(document)
        return document

    for source in sources:
        source = Path(source)
        data = source.read_bytes()
        classification = inspect_document(data, source.name, router_path=router_path)
        expanded = None
        if classification['kind'] == 'archive':
            try:
                expanded = expand_archive(data, source.name, router_path=router_path)
                classification['archive_state'] = 'expanded'
            except (ValueError, OSError, RuntimeError, EOFError, zipfile.BadZipFile, zlib.error, NotImplementedError) as error:
                classification.update(archive_state='rejected', issue=str(error))
        parent = save(data, source.name, classification, source.as_posix())
        for member in (expanded or {}).get('members', []):
            save(base64.b64decode(member['data_base64']), member['filename'],
                 member['classification'], source.as_posix(), parent, member['member_path'])
    return list(dict.fromkeys(documents))
