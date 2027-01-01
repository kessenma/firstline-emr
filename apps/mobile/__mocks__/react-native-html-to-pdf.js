// apps/mobile/__mocks__/react-native-html-to-pdf.js
//
// Stand-in for the native PDF maker in jest (used automatically for every suite: a mock next
// to node_modules applies without jest.mock). It "writes" nothing: it answers with the path
// the real module would use, so tests check what the app asked for (HTML, name, page size)
// and what it did with the file. Steer a failure with `generatePDF.mockRejectedValueOnce`.

const generatePDF = jest.fn((options) =>
  Promise.resolve({
    filePath: `/tmp/app/${options.directory || 'tmp'}/${options.fileName}.pdf`,
    numberOfPages: 1,
  }),
);

module.exports = { __esModule: true, generatePDF };
