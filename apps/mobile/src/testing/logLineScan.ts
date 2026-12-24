// apps/mobile/src/testing/logLineScan.ts
// Finds log lines that would print content, in a source file. The guard test
// (src/config/__tests__/logLines.guard.test.ts) runs it over the phone's source.
//
// The rule for a log line of this app is in src/utils/logSafe.ts: it says what happened (a
// status, a count, a length, the end of an id), never what was said. This scanner knows the
// shapes a line that breaks the rule usually has. It reads what is handed to console.log,
// .info, .debug, .warn and .error, found with the TypeScript parser, and reports:
//
//   body     JSON.stringify(...) of anything: a request, an answer, an error with its fields.
//   answer   what a server sent, handed over whole: `response.data`, `error.response?.data`,
//            or a value named like a read body (`responseData`, `errorData`, `errorText`).
//   person   a field that names or reaches a person: `.email`, `.firstName`, `.lastName`,
//            `.fullName`, `.patientName`, `.password`, `.dob`, `.phone`, `.phoneNumber`.
//   secret   a token, password or one-time code, whole (`token`, `${loginToken}`) or in part
//            (`token.substring(0, 20)`). Its length, or whether there is one, is fine.
//   values   the values of a local query (`params`) next to its statement.
//   quoted   a value put in quotes inside a template (`text="${text}"`): that is how typed,
//            sent and dictated text gets printed. Print its length instead.
//
// It cannot know what a variable holds, so a line can break the rule without having one of
// these shapes; the shapes are the ones this app has had.
import ts from 'typescript';

export type LogLineShape = 'body' | 'answer' | 'person' | 'secret' | 'values' | 'quoted';

export interface LogLineFinding {
  line: number;
  shape: LogLineShape;
  text: string;
}

const CONSOLE_CALL = /^console\.(log|info|debug|warn|error)$/;
const PERSON_FIELD = /^(email|firstName|lastName|fullName|patientName|password|dob|phone|phoneNumber)$/;
const SECRET_NAME = /^(\w*[tT]oken|\w*[pP]assword|\w*[sS]ecret|otp|totp|totpCode|linkCode|localCode|loginCode|recoveryCode)$/;
const BODY_NAME = /^(responseData|responseBody|responseText|errorData|errorText|errorBody|bodyText)$/;
const CUT = /^(substring|substr|slice)$/;

/** The expressions a console argument prints: itself, the spans of a template, both sides of `+`, `a ? b : c`, `a ?? b`. */
function printed(node: ts.Expression, out: ts.Expression[] = []): ts.Expression[] {
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) {
    return printed(node.expression, out);
  }
  if (ts.isTemplateExpression(node)) {
    for (const span of node.templateSpans) printed(span.expression, out);
    return out;
  }
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.PlusToken || op === ts.SyntaxKind.QuestionQuestionToken || op === ts.SyntaxKind.BarBarToken) {
      printed(node.left, out);
      printed(node.right, out);
      return out;
    }
  }
  if (ts.isConditionalExpression(node)) {
    printed(node.whenTrue, out);
    printed(node.whenFalse, out);
    return out;
  }
  if (ts.isObjectLiteralExpression(node)) {
    for (const property of node.properties) {
      if (ts.isPropertyAssignment(property)) printed(property.initializer, out);
      else if (ts.isShorthandPropertyAssignment(property)) out.push(property.name);
    }
    return out;
  }
  if (ts.isArrayLiteralExpression(node)) {
    for (const element of node.elements) printed(element, out);
    return out;
  }
  out.push(node);
  return out;
}

/** The last name of `a.b?.c`, or of `a`. */
function lastName(node: ts.Expression): string | null {
  if (ts.isIdentifier(node)) return node.text;
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  return null;
}

function shapeOf(node: ts.Expression): LogLineShape | null {
  if (ts.isCallExpression(node)) {
    const callee = node.expression;
    if (callee.getText() === 'JSON.stringify') return 'body';
    // token.substring(0, 20), `${code.slice(0, 2)}`
    if (ts.isPropertyAccessExpression(callee) && CUT.test(callee.name.text)) {
      const name = lastName(callee.expression);
      if (name && SECRET_NAME.test(name)) return 'secret';
    }
    return null;
  }
  const name = lastName(node);
  if (name === null) return null;
  if (ts.isPropertyAccessExpression(node)) {
    if (PERSON_FIELD.test(name)) return 'person';
    // response.data, error.response?.data: the answer whole. `x.data.items.length` is not this node.
    if (name === 'data' && /(^|\.|\?\.)(response|res|result|answer)$/.test(node.expression.getText())) return 'answer';
  }
  if (BODY_NAME.test(name)) return 'answer';
  if (SECRET_NAME.test(name)) return 'secret';
  if (ts.isIdentifier(node) && name === 'params') return 'values';
  return null;
}

export function logLineFindingsIn(fileName: string, source: string): LogLineFinding[] {
  const kind = fileName.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, kind);
  const findings: LogLineFinding[] = [];
  const report = (node: ts.Node, shape: LogLineShape) => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    findings.push({ line: line + 1, shape, text: node.getText().replace(/\s+/g, ' ').slice(0, 120) });
  };
  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && CONSOLE_CALL.test(node.expression.getText())) {
      for (const argument of node.arguments) {
        if (ts.isTemplateExpression(argument) && /"\$\{/.test(argument.getText())) report(argument, 'quoted');
        for (const expression of printed(argument)) {
          const shape = shapeOf(expression);
          if (shape) report(expression, shape);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return findings;
}
