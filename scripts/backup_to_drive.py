"""Upload a dated backup to a Google Drive folder and delete the older ones.

Each run creates `performance-file-db-backup-YYYY-MM-DD.sql.gz`, then keeps only
the newest KEEP backups in the folder (including the old single-file backup named
`performance-file-db-backup.sql.gz`, which counts as the oldest) and deletes the rest.
Only files in the given folder whose name starts with the prefix are touched.
"""
import datetime
import json
import os
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

PREFIX = 'performance-file-db-backup'
KEEP = 4  # عدد النسخ الأسبوعية المحفوظة؛ الأقدم منها يُحذف


def main() -> None:
    local_path = sys.argv[1]
    creds = service_account.Credentials.from_service_account_info(
        json.loads(os.environ['GDRIVE_SA_JSON']),
        scopes=['https://www.googleapis.com/auth/drive'],
    )
    drive = build('drive', 'v3', credentials=creds, cache_discovery=False)
    folder_id = os.environ['GDRIVE_FOLDER_ID']

    name = f'{PREFIX}-{datetime.date.today().isoformat()}.sql.gz'
    media = MediaFileUpload(local_path, mimetype='application/gzip', resumable=False)
    drive.files().create(
        body={'name': name, 'parents': [folder_id]},
        media_body=media,
        fields='id',
        supportsAllDrives=True,
    ).execute()
    print(f'Uploaded {name}.')

    files = drive.files().list(
        q=f"name contains '{PREFIX}' and '{folder_id}' in parents and trashed = false",
        orderBy='createdTime desc',
        fields='files(id, name)',
        pageSize=100,
        supportsAllDrives=True,
        includeItemsFromAllDrives=True,
    ).execute().get('files', [])
    files = [f for f in files if f['name'].startswith(PREFIX)]
    for old in files[KEEP:]:
        drive.files().delete(fileId=old['id'], supportsAllDrives=True).execute()
        print(f"Deleted older backup {old['name']}.")


if __name__ == '__main__':
    main()
