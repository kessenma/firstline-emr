// apps/web/lib/anesthesia/drugReportProof.ts
//
// The proof a browser holds after it passed the check of one link for local staff
// (docs/features/anesthesia/drugs-on-a-mission, phase DR5), made the way the prescription pages
// make theirs (lib/rx-access-gate.ts): a token this server signs, for half an hour, naming what
// it is for. Here it names the gate and the one link's report.
//
// It is good for that one link and nothing else: a check reads the gate's name and the report,
// so a prescription's proof, a session token or another link's proof is refused; and the library
// asks every time whether the link still works (lib/anesthesia/drugReports.ts), so a proof is
// useless once its link has ended. No database, no request: tested as it is.
import jwt from "jsonwebtoken";
import { SERVER_TOKEN_ALGORITHM, SERVER_TOKEN_CHECK } from "@/lib/signedTokens";

/** The name of the proof's cookie. Its path is the one link's own two routes, so no other route is sent it. */
export const DRUG_REPORT_PROOF_COOKIE = "mission_drug_report_proof";
export const DRUG_REPORT_PROOF_SECONDS = 30 * 60;
export const DRUG_REPORT_PROOF_GATE = "mission_drug_report";

const proofSecret = () => process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET || "";

/** The short-lived proof that this browser passed the check of this one link. */
export function makeReportProof(reportId: string): string {
  return jwt.sign({ gate: DRUG_REPORT_PROOF_GATE, rid: reportId }, proofSecret(), { algorithm: SERVER_TOKEN_ALGORITHM, expiresIn: DRUG_REPORT_PROOF_SECONDS });
}

/** The report a proof is for, or null: for no proof, one that ran out, and a token made for anything else. */
export function readReportProof(token: string | null | undefined): string | null {
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, proofSecret(), SERVER_TOKEN_CHECK) as { gate?: unknown; rid?: unknown };
    return decoded.gate === DRUG_REPORT_PROOF_GATE && typeof decoded.rid === "string" ? decoded.rid : null;
  } catch {
    return null;
  }
}
