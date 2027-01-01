// StorageFileRow: a backup file in object storage opens its signed download address (the
// storage-files route gives `downloadUrl`); the row showed a link icon that did nothing.
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../../../contexts/ThemeContext', () => ({
  useThemeColors: () => require('../../../../../utils/colors').lightColors,
}));
const mockOpen = jest.fn(async (_url: unknown) => true);
jest.mock('../../../../../utils/serverLinks', () => ({
  openServerLinkOrSay: (url: unknown) => mockOpen(url),
}));

import { StorageFileRow } from '../StorageFileRow';

const FILE = {
  key: 'prod/backups/admin/u/backup-1.json',
  fileName: 'backup-1.json',
  fileSize: 1200,
  lastModified: '2026-12-29T10:00:00.000Z',
  downloadUrl: 'https://storage.example.test/backup-1.json?sig=abc',
};

describe('StorageFileRow', () => {
  beforeEach(() => mockOpen.mockClear());

  it('opens the signed download address when tapped', () => {
    const view = render(<StorageFileRow file={FILE} meta="1.2 KB" />);
    fireEvent.press(view.getByLabelText('Open backup-1.json'));
    expect(mockOpen).toHaveBeenCalledWith(FILE.downloadUrl);
    expect(view.queryAllByTestId('storage-file-link').length > 0).toBe(true);
  });

  it('shows no link and opens nothing without an address', () => {
    const view = render(<StorageFileRow file={{ ...FILE, downloadUrl: null }} meta="1.2 KB" />);
    fireEvent.press(view.getByLabelText('backup-1.json'));
    expect(mockOpen).not.toHaveBeenCalled();
    expect(view.queryAllByTestId('storage-file-link')).toHaveLength(0);
  });
});
