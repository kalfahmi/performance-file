"""Upload a backup file to a Google Drive folder, replacing the previous copy.

Keeps exactly one file: if a file with the same name already exists in the
folder it is overwritten, otherwise it is created.
"""
import json
import os
import sys

from google.oauth2 import service_account
from googleapiclient.discovery import build
from googleapiclient.http import MediaFileUpload

BACKUP_NAME = 'performance-file-db-backup.sql.gz'


def main() -> None:
    local_path = sys.argv[1]
    creds = service_account.Credentials.from_service_account_info(
        json.loads(os.environ['GDRIVE_SA_JSON']),
        scopes=['https://www.googleapis.com/auth/drive'],
    )
    drive = build('drive', 'v3', credentials=creds, cache_discovery=False)
    folder_id = os.environ['GDRIVE_FOLDER_ID']

    query = f"name = '{BACKUP_NAME}' and '{folder_id}' in parents and trashed = false"
    found = drive.files().list(
        q=query,
        fields='files(id)',
        supportsAllDrives=True,
        includeItemsFromAllDrives=True,
    ).execute().get('files', [])

    media = MediaFileUpload(local_path, mimetype='application/gzip', resumable=False)
    if found:
        drive.files().update(
            fileId=found[0]['id'], media_body=media, supportsAllDrives=True
        ).execute()
        print('Replaced existing backup in Drive.')
    else:
        drive.files().create(
            body={'name': BACKUP_NAME, 'parents': [folder_id]},
            media_body=media,
            fields='id',
            supportsAllDrives=True,
        ).execute()
        print('Created backup in Drive.')


if __name__ == '__main__':
    main()
