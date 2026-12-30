// apps/mobile/src/utils/admin/pickImportFile.ts
//
// Choose a FHIR file for the Data Exchange import (admin parity M6f) from Files. The picker's
// `import` mode copies the file into the app's own folder and gives a file address the upload
// reads from disk. Any file type can be chosen (.ndjson has no system type); the name's ending
// is checked afterwards (checkImportFile). Kept apart so view tests mock one module.

import { errorCodes, isErrorWithCode, pick, types } from '@react-native-documents/picker';
import type { PickedImportFile } from './dataExchangeApi';

/** The chosen file, or null when the person closed the picker. Throws on other failures. */
export async function pickImportFile(): Promise<PickedImportFile | null> {
  try {
    const [file] = await pick({ type: [types.allFiles], mode: 'import' });
    if (!file?.uri) return null;
    return {
      uri: file.uri,
      name: file.name ?? 'file',
      size: typeof file.size === 'number' ? file.size : null,
    };
  } catch (err) {
    if (isErrorWithCode(err) && err.code === errorCodes.OPERATION_CANCELED) return null;
    throw err;
  }
}
