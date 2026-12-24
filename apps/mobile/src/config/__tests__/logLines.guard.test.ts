// A log line of the phone app says what happened, never what was said (the rule and its
// helpers: src/utils/logSafe.ts). This test reads every source file of the app and fails for a
// console line that has one of the shapes a content-printing line has had here; the shapes are
// listed in src/testing/logLineScan.ts.
//
// A new line this test names: print a status, a count, a length (`text.length`) or the end of
// an id (`lastFour(id)`) instead; hand a caught error to `errorForLog(error)`; print an address
// through `addressForLog(url)`.
import fs from 'fs';
import path from 'path';
import { logLineFindingsIn } from '../../testing/logLineScan';

const MOBILE = path.join(__dirname, '..', '..', '..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', '__mocks__', 'assets', 'testing']);

function sourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of fs.readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = path.join(dir, name);
    if (fs.statSync(full).isDirectory()) sourceFiles(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name) && !name.endsWith('.d.ts')) out.push(full);
  }
  return out;
}

const FILES = [...sourceFiles(path.join(MOBILE, 'src')), path.join(MOBILE, 'App.tsx')];

const shapesIn = (source: string) => logLineFindingsIn('sample.ts', source).map((f) => f.shape);

describe('what the scanner calls a content-printing log line', () => {
  it('a body or an error turned into JSON', () => {
    expect(shapesIn("console.log('answer:', JSON.stringify(answer));")).toEqual(['body']);
    expect(shapesIn('console.error(`failed: ${JSON.stringify(error)}`);')).toEqual(['body']);
  });

  it('what a server sent, whole', () => {
    expect(shapesIn("console.log('registered:', response.data);")).toEqual(['answer']);
    expect(shapesIn("console.error('details:', { status: error.response?.status, data: error.response?.data });")).toEqual([
      'answer',
    ]);
    expect(shapesIn("console.error('refused:', response.status, errorText);")).toEqual(['answer']);
    expect(shapesIn("console.log('sign-in answer:', responseData);")).toEqual(['answer']);
  });

  it('a field that names or reaches a person', () => {
    expect(shapesIn("console.log('signed in:', user.email);")).toEqual(['person']);
    expect(shapesIn("console.log('first result:', users[0].firstName, users[0].lastName);")).toEqual(['person', 'person']);
    expect(shapesIn('console.log(`call with ${job.patientName}`);')).toEqual(['person']);
  });

  it('a token or a code, whole or in part', () => {
    expect(shapesIn("console.log('token:', token);")).toEqual(['secret']);
    expect(shapesIn("console.log('preview:', deviceToken.substring(0, 20) + '...');")).toEqual(['secret']);
    expect(shapesIn('console.log(`code ${linkCode}`);')).toEqual(['secret']);
  });

  it('the values of a local query', () => {
    expect(shapesIn("console.error('Query failed:', sql, params, error);")).toEqual(['values']);
  });

  it('a value in quotes inside a template', () => {
    expect(shapesIn('console.log(`saving: field=${field}, text="${text}"`);')).toEqual(['quoted']);
  });

  it('leaves alone a status, a count, a length, a yes or no, and the helpers', () => {
    const fine = `
      console.log('status:', response.status, 'items:', response.data.items.length);
      console.log('token present:', !!token, 'length:', token.length, deviceToken.startsWith('SIM'));
      console.log(\`saving \${text.length} characters to \${field}\`);
      console.error('Query failed:', sql, \`(\${params.length} values)\`, errorForLog(error));
      console.log('user:', lastFour(user.id), addressForLog(url));
      console.warn('refused:', error.code);
    `;
    expect(shapesIn(fine)).toEqual([]);
  });

  it('reads only what is handed to console', () => {
    expect(shapesIn("const line = JSON.stringify(body); send(user.email, token); console.log('sent');")).toEqual([]);
  });
});

describe('the log lines of the phone app', () => {
  it('reads the app (a scan of nothing would pass)', () => {
    expect(FILES.length).toBeGreaterThan(400);
  });

  it('none has the shape of a line that prints content', () => {
    const found = FILES.flatMap((full) =>
      logLineFindingsIn(full, fs.readFileSync(full, 'utf8')).map(
        (f) => `${path.relative(MOBILE, full)}:${f.line}  [${f.shape}]  ${f.text}`,
      ),
    );
    expect(found).toEqual([]);
  });
});
