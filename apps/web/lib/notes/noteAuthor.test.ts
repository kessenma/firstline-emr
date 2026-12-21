import { describe, expect, test } from "bun:test";
import { createdNoteAuthor, isNoteAuthorId, noteAuthorFromBody } from "./noteAuthor";
import { toApiPayload } from "../../../mobile/src/utils/apiPayload";

const AUTHOR = "11111111-1111-4111-8111-111111111111";
const SESSION = "22222222-2222-4222-8222-222222222222";

describe("noteAuthorFromBody", () => {
  test("reads the web's authorID and the phone's authorId", () => {
    expect(noteAuthorFromBody({ authorID: AUTHOR })).toBe(AUTHOR);
    expect(noteAuthorFromBody({ authorId: AUTHOR })).toBe(AUTHOR);
  });

  test("prefers authorID when both are sent", () => {
    expect(noteAuthorFromBody({ authorID: AUTHOR, authorId: SESSION })).toBe(AUTHOR);
  });

  test("undefined when the body names no author (a phone PATCH of other columns)", () => {
    expect(noteAuthorFromBody({ content: "x" })).toBeUndefined();
    expect(noteAuthorFromBody(null)).toBeUndefined();
  });

  test("null for an empty or non-text author", () => {
    expect(noteAuthorFromBody({ authorId: null })).toBeNull();
    expect(noteAuthorFromBody({ authorId: "" })).toBeNull();
    expect(noteAuthorFromBody({ authorId: 42 })).toBeNull();
  });
});

describe("createdNoteAuthor", () => {
  test("a phone upload keeps its author (the body the connector really sends)", () => {
    // What PowerSyncService sends for a note row written on the phone.
    const body = toApiPayload("notes", {
      id: "n1",
      patient_id: "p1",
      note_type: "subjective",
      author_name: "Made Up",
      author_id: AUTHOR,
      content: '{"subjective":"x"}',
      draft: 0,
    });
    expect(createdNoteAuthor(body, SESSION)).toBe(AUTHOR);
  });

  test("falls back to the signed-in sender when no valid author is named", () => {
    expect(createdNoteAuthor({}, SESSION)).toBe(SESSION);
    expect(createdNoteAuthor({ authorId: "not-a-uuid" }, SESSION)).toBe(SESSION);
  });

  test("null only when neither is a valid id", () => {
    expect(createdNoteAuthor({}, undefined)).toBeNull();
    expect(isNoteAuthorId("x")).toBe(false);
  });
});
