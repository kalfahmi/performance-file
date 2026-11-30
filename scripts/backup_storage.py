"""Download every file in the Supabase Storage buckets into one zip (evidence and signatures).

The database dump does not contain these files, so without this a lost project loses all evidence files.
Needs SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (a GitHub secret). Run: python backup_storage.py out.zip
"""
import json
import os
import sys
import urllib.parse
import urllib.request
import zipfile

BUCKETS = ('evidence', 'images')


def call(url, key, method='GET', body=None):
    req = urllib.request.Request(
        url,
        data=None if body is None else json.dumps(body).encode(),
        method=method,
        headers={'Authorization': f'Bearer {key}', 'apikey': key, 'Content-Type': 'application/json'},
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        return r.read()


def list_files(base, key, bucket, prefix=''):
    """All object paths under prefix (folders have no id, and are walked)."""
    out, offset = [], 0
    while True:
        page = json.loads(call(
            f'{base}/storage/v1/object/list/{bucket}', key, 'POST',
            {'prefix': prefix, 'limit': 100, 'offset': offset, 'sortBy': {'column': 'name', 'order': 'asc'}},
        ))
        for item in page:
            path = f'{prefix}{item["name"]}'
            if item.get('id') is None:
                out += list_files(base, key, bucket, path + '/')
            else:
                out.append(path)
        if len(page) < 100:
            return out
        offset += 100


def main() -> None:
    base = os.environ['SUPABASE_URL'].rstrip('/')
    key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
    target = sys.argv[1]
    count = 0
    with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as z:
        for bucket in BUCKETS:
            for path in list_files(base, key, bucket):
                data = call(f'{base}/storage/v1/object/{bucket}/{urllib.parse.quote(path)}', key)
                z.writestr(f'{bucket}/{path}', data)
                count += 1
    print(f'Backed up {count} storage files.')


if __name__ == '__main__':
    main()
