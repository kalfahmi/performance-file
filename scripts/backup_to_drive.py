"""Write a dated backup into a Google Drive folder by overwriting the OLDEST placeholder/backup file.

Usage: python backup_to_drive.py <local_file> <name_prefix>

Why not create files: a service account has no Drive storage quota, so it cannot create new files in a personal
Drive (HTTP 403 storageQuotaExceeded). It CAN update files that the folder owner created and shared with it
(the quota is charged to the owner). So the owner pre-creates a fixed number of files whose names start with
<name_prefix> (the slots, e.g. performance-file-db-backup-slot-1.txt .. -4.txt), and each run:
  1. finds the files in the folder whose name starts with <name_prefix>,
  2. picks the one with the oldest modifiedTime,
  3. overwrites its content with the new backup and renames it to `<name_prefix>-YYYY-MM-DD<ext>`.
So exactly one file per slot is kept (the newest N backups) and the oldest backup is replaced; nothing is ever deleted
and files with other prefixes are never touched.
"""
import datetime
import json
import os
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload


def main() -> None:
    local_path, prefix = sys.argv[1], sys.argv[2]
    base = os.path.basename(local_path)
    ext = base[base.index('.'):] if '.' in base else ''
    creds = service_account.Credentials.from_service_account_info(
        json.loads(os.environ['GDRIVE_SA_JSON']),
        scopes=['https://www.googleapis.com/auth/drive'],
    )
    drive = build('drive', 'v3', credentials=creds, cache_discovery=False)
    folder_id = os.environ['GDRIVE_FOLDER_ID']

    files = drive.files().list(
        q=f"name contains '{prefix}' and '{folder_id}' in parents and trashed = false",
        orderBy='modifiedTime asc',
        fields='files(id, name, modifiedTime)',
        pageSize=100,
        supportsAllDrives=True,
        includeItemsFromAllDrives=True,
    ).execute().get('files', [])
    files = [f for f in files if f['name'].startswith(prefix)]
    if not files:
        raise SystemExit(
            f'No file whose name starts with "{prefix}" was found in the Drive folder. '
            'A service account cannot create files (no storage quota): create the placeholder files '
            f'"{prefix}-slot-1.txt" .. "-slot-4.txt" in the folder yourself, shared with the service account as editor.'
        )

    target = files[0]  # الأقدم تعديلًا: يُستبدل بالنسخة الجديدة
    name = f'{prefix}-{datetime.date.today().isoformat()}{ext}'
    media = MediaFileUpload(local_path, mimetype='application/octet-stream', resumable=False)
    drive.files().update(
        fileId=target['id'], body={'name': name}, media_body=media, supportsAllDrives=True,
    ).execute()
    print(f'Overwrote the oldest slot ({target["name"]}, modified {target["modifiedTime"]}) with {name}.')


if __name__ == '__main__':
    main()
