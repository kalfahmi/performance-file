"""Upload a dated backup to a Google Drive folder and delete the older ones.

Usage: python backup_to_drive.py <local_file> <name_prefix>
Creates `<name_prefix>-YYYY-MM-DD<ext>` (ext = the local file's extensions, e.g. .sql.gz or .zip.gpg), then keeps
only the newest KEEP files whose name starts with the prefix in the folder and deletes the rest (the old single-file
backup `performance-file-db-backup.sql.gz` counts as the oldest). Files with other prefixes are never touched.
"""
import datetime
import json
import os
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

KEEP = 4  # عدد النسخ المحفوظة لكل نوع؛ الأقدم منها يُحذف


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

    name = f'{prefix}-{datetime.date.today().isoformat()}{ext}'
    media = MediaFileUpload(local_path, mimetype='application/octet-stream', resumable=False)
    drive.files().create(
        body={'name': name, 'parents': [folder_id]},
        media_body=media,
        fields='id',
        supportsAllDrives=True,
    ).execute()
    print(f'Uploaded {name}.')

    files = drive.files().list(
        q=f"name contains '{prefix}' and '{folder_id}' in parents and trashed = false",
        orderBy='createdTime desc',
        fields='files(id, name)',
        pageSize=100,
        supportsAllDrives=True,
        includeItemsFromAllDrives=True,
    ).execute().get('files', [])
    files = [f for f in files if f['name'].startswith(prefix)]
    for old in files[KEEP:]:
        drive.files().delete(fileId=old['id'], supportsAllDrives=True).execute()
        print(f"Deleted older backup {old['name']}.")


if __name__ == '__main__':
    main()
