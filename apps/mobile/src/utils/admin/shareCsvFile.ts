// apps/mobile/src/utils/admin/shareCsvFile.ts
//
// A CSV made on the phone leaves the app the way the Medical Orders export does
// (useMedOrdersViewModel): the share sheet with the file on an iPhone, a copy in Downloads on
// Android, the text in the share sheet when that fails (saveCsvFile in ./medOrders.ts).
// Kept apart because it loads the file-system modules: view models import it only when an
// export runs (`await import(...)`), so suites that load the view model need no mocks for it.

import { Alert, Platform, Share } from 'react-native';
import { TemporaryDirectoryPath, writeFile, unlink } from '@dr.pogodin/react-native-fs';
import ReactNativeBlobUtil from 'react-native-blob-util';
import { saveCsvFile } from './medOrders';

const SAVED_TO_DOWNLOADS = 'The CSV file is in Downloads.';

export async function shareCsvFile(name: string, csv: string): Promise<void> {
  const outcome = await saveCsvFile(name, csv, {
    platform: Platform.OS,
    tempDir: TemporaryDirectoryPath,
    writeFile: (path, text) => writeFile(path, text, 'utf8'),
    removeFile: (path) => unlink(path),
    shareFile: async (path) => {
      await Share.share({ url: `file://${path}` });
    },
    saveToDownloads: async (path, fileName) => {
      await ReactNativeBlobUtil.MediaCollection.copyToMediaStore(
        { name: fileName, parentFolder: '', mimeType: 'text/csv' },
        'Download',
        path,
      );
    },
    shareText: async (text) => {
      await Share.share({ message: text });
    },
  });
  if (outcome === 'downloads') Alert.alert('Exported', SAVED_TO_DOWNLOADS);
}
