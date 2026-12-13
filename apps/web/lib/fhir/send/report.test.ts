import { describe, expect, test } from "bun:test";
import { buildReport, mergePatientReport, sendCounts } from "./report";
import type { SendPatientReport } from "../jobs/types";

const p = (items: SendPatientReport["items"], over: Partial<SendPatientReport> = {}): SendPatientReport => ({
  patientId: "p1",
  ready: true,
  reasons: [],
  externalId: null,
  items,
  ...over,
});

describe("send report", () => {
  test("a continued patient keeps what the first part wrote", () => {
    const first = p([{ kind: "patient", localId: "p1", outcome: "created" }], { externalId: "x" });
    const second = p([
      { kind: "patient", localId: "p1", outcome: "unchanged" },
      { kind: "problem", localId: "a", outcome: "created" },
    ]);
    expect(mergePatientReport(first, second)).toEqual(
      p(
        [
          { kind: "patient", localId: "p1", outcome: "created" },
          { kind: "problem", localId: "a", outcome: "created" },
        ],
        { externalId: "x" },
      ),
    );
  });

  test("counts and byType", () => {
    const list = [
      p([
        { kind: "problem", localId: "a", outcome: "created" },
        { kind: "problem", localId: "b", outcome: "refused", reason: "OpenEMR refused it: Condition: title length" },
        { kind: "family_history", localId: "c", outcome: "not_sent", reason: "OpenEMR has no FamilyMemberHistory resource (O5)." },
      ]),
      p([], { patientId: "p2", ready: false, reasons: ["No date of birth"] }),
    ];
    expect(sendCounts(list, 2, 3)).toMatchObject({ patients: 3, patientsDone: 2, notReady: 1, created: 1, refused: 1, not_sent: 1 });
    const r = buildReport(list, []);
    expect(r.byType.problem).toMatchObject({ new: 1, failed: [{ code: "refused", count: 1 }] });
    expect(r.byType.family_history.skipped).toHaveLength(1);
    expect(r.send).toBe(list);
  });
});
