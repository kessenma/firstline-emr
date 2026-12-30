// apps/mobile/src/utils/admin/sharePdfFile.ts
//
// The native half of the admin PDF exports (admin parity M5c): react-native-html-to-pdf
// prints the report's HTML (./pdfReport.ts) to a PDF on the phone, with no connection needed
// (WKWebView on iOS, WebView printing on Android), and the file leaves the app like the CSVs
// do (./shareCsvFile.ts): the share sheet on an iPhone, Downloads on Android.
// Loaded only when an export runs (`require` in the view models), like shareCsvFile.

import { Alert } from 'react-native';
import { generatePDF } from 'react-native-html-to-pdf';
import { unlink } from '@dr.pogodin/react-native-fs';
import { savePdfFile, type PdfReport } from './pdfReport';
import { fileLeavesTheApp } from './shareCsvFile';
import { lightColors } from '../theme';

const SAVED_TO_DOWNLOADS = 'The PDF file is in Downloads.';

/**
 * Folder the PDF maker writes into. iOS writes to the temporary folder for any name but
 * "Documents"; Android writes to `<app files>/<this folder>/<name>.pdf` (without a folder it
 * adds random digits to the name, which would then show in Downloads).
 */
export const PDF_EXPORT_FOLDER = 'pdf-exports';

export async function sharePdfReport(report: PdfReport): Promise<void> {
  const outcome = await savePdfFile(report, {
    ...fileLeavesTheApp('application/pdf'),
    makePdf: async ({ html, fileName, width, height, padding }) => {
      const result = await generatePDF({
        html,
        fileName,
        width,
        height,
        padding,
        // Paper is white in both themes.
        bgColor: lightColors.white,
        directory: PDF_EXPORT_FOLDER,
        shouldPrintBackgrounds: true,
      });
      return result.filePath.replace(/^file:\/\//, '');
    },
    removeFile: (path) => unlink(path),
  });
  if (outcome === 'downloads') Alert.alert('Exported', SAVED_TO_DOWNLOADS);
}
