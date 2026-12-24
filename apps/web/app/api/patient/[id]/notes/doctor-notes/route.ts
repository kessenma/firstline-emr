// Docs: https://docs.firstline.care/clinicians/notes/
// app/api/patient/[id]/notes/doctor-notes/route.ts

export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { verifySessionFromRequest } from "@/lib/dal";
import { denyUnlessChartAccess } from "@/lib/patient/chartAccessDb";
import { db } from "@/db";
import { notes, noteEdits, patients } from "@/db/schema";
import { eq, and, desc } from "drizzle-orm";
import { deleteNoteRecorded } from "@/lib/fhir/api/deletions";
import type { ListNotesResponse } from "@firstline/shared/patient";
import {
  encounterIdForCall,
  findLinkableEncounter,
} from "@/lib/visits/service";
import { createdNoteAuthor, isNoteAuthorId, noteAuthorFromBody } from "@/lib/notes/noteAuthor";
import { patientRowColumns } from "@/lib/specialties/read";
import { enumValueProblem } from "@/lib/enumField";

// UUID validation regex
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The visit a saved note points at (`notes.encounter_id`):
 * - `encounterId` sent: that visit when it is one of this patient's and not removed, else none.
 *   The note is kept either way (it may come from a phone upload that can't be retried).
 * - not sent, for a call transcript (`patient_call`): the visit made for that call.
 * - otherwise: left as it is (a new note has none; nothing is guessed).
 */
async function noteEncounter(
  patientId: string,
  encounterId: unknown,
  noteType: unknown,
  content: unknown,
): Promise<{ set: true; value: string | null } | { set: false }> {
  if (encounterId !== undefined) {
    if (typeof encounterId !== "string" || !UUID_REGEX.test(encounterId)) {
      return { set: true, value: null };
    }
    const encounter = await findLinkableEncounter(db, patientId, encounterId);
    return { set: true, value: encounter?.id ?? null };
  }
  const callId =
    noteType === "patient_call" && content && typeof content === "object"
      ? (content as { videoCallSessionId?: unknown }).videoCallSessionId
      : undefined;
  if (typeof callId === "string" && UUID_REGEX.test(callId)) {
    const id = await encounterIdForCall(db, patientId, callId);
    if (id) return { set: true, value: id };
  }
  return { set: false };
}

const encounterValue = (
  link: { set: true; value: string | null } | { set: false },
) => (link.set ? link.value : null);

/** A 400 for a note type outside the database's list; null when it is one of them or not sent. */
function noteTypeProblem(noteType: unknown): NextResponse | null {
  if (noteType === undefined) return null;
  const problem = enumValueProblem("noteType", noteType, notes.noteType);
  return problem ? NextResponse.json({ error: problem, field: "noteType" }, { status: 400 }) : null;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;

    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const denied = await denyUnlessChartAccess(session, id, request);
    if (denied) return denied;

    const patient = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json({ error: "Patient not found" }, { status: 404 });
    }

    // Full rows, published and drafts together — the client splits them on
    // `draft`. The older GET at /api/patient/notes/[id] flattens content to a
    // string and drops `draft`, so it cannot drive the patient chart.
    const patientNotes = await db
      .select()
      .from(notes)
      .where(eq(notes.patientId, id))
      .orderBy(desc(notes.date));


    return NextResponse.json({
      notes: patientNotes,
    } satisfies ListNotesResponse);
  } catch (error) {
    console.error("[Error] Failed to fetch notes:", error);
    return NextResponse.json(
      { error: "Failed to fetch notes" },
      { status: 500 },
    );
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();
    const {
      noteType, content, email, authorName, draft,
      attendingPhysicianId, attendingPhysicianName,
      lastEditorAccountType, lastEditorCareTeamRole,
      encounterId,
    } = body;
    // `authorID` from the web, `authorId` from a phone upload.
    const authorID = noteAuthorFromBody(body);
    const createdBy = createdNoteAuthor(body, session.userId);
    const { id } = await params;


    // Validate UUID format
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Invalid ID" }, { status: 400 });
    }

    const denied = await denyUnlessChartAccess(session, id, request);
    if (denied) return denied;

    // Verify patient exists
    const patient = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json(
        { error: `Patient with ID ${id} not found` },
        { status: 404 },
      );
    }

    // Validate authorID if provided
    if (authorID && !UUID_REGEX.test(authorID)) {
      return NextResponse.json(
        { error: "Invalid author ID format" },
        { status: 400 },
      );
    }

    // noteType goes into an enum column: a value outside the database's list is a 400 that
    // names the field (lib/enumField.ts), not a 500.
    const typeProblem = noteTypeProblem(noteType);
    if (typeProblem) return typeProblem;

    const link = await noteEncounter(id, encounterId, noteType, content);

    // Create new note
    const newNote = await db
      .insert(notes)
      .values({
        patientId: id,
        email: email,
        noteType: noteType,
        date: new Date(),
        authorName: authorName,
        authorId: createdBy,
        attendingPhysicianId: attendingPhysicianId && UUID_REGEX.test(attendingPhysicianId) ? attendingPhysicianId : null,
        attendingPhysicianName: attendingPhysicianName || null,
        content: content,
        draft: draft !== undefined ? draft : true,
        encounterId: encounterValue(link),
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    // Insert 'created' edit record
    await db.insert(noteEdits).values({
      noteId: newNote[0].id,
      editorId: createdBy,
      editorName: authorName || null,
      editorAccountType: lastEditorAccountType || null,
      editorCareTeamRole: lastEditorCareTeamRole || null,
      editType: "created",
      contentSnapshot: content || null,
    });


    return NextResponse.json(newNote[0], { status: 201 });
  } catch (error) {
    console.error("[Error] Failed to add doctor note:", error);
    return NextResponse.json(
      { error: `Failed to add note: ${(error as Error).message}` },
      { status: 500 },
    );
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const {
      noteId, noteType, content, email, authorName, draft,
      attendingPhysicianId, attendingPhysicianName,
      lastEditorAccountType, lastEditorCareTeamRole,
      skipEditRecord, encounterId,
    } = body;
    // `authorID` from the web, `authorId` from a phone upload (undefined: not sent).
    const authorID = noteAuthorFromBody(body);
    // A note created here is written by the one the body names, else the signed-in sender.
    const createdBy = createdNoteAuthor(body, session.userId);
    // Editor ID/name: prefer new last_editor_* columns, fall back to legacy field names
    const lastEditedById = body.lastEditorId || body.lastEditedById;
    const lastEditedByName = body.lastEditorName || body.lastEditedByName;


    // Validate patient UUID format
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Invalid patient ID" },
        { status: 400 },
      );
    }

    const denied = await denyUnlessChartAccess(session, id, request);
    if (denied) return denied;

    // Verify patient exists
    const patient = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json(
        { error: `Patient with ID ${id} not found` },
        { status: 404 },
      );
    }

    // Every path below writes noteType when it is sent (an edit, or a note created here).
    const typeProblem = noteTypeProblem(noteType);
    if (typeProblem) return typeProblem;

    // If noteId is provided, try to update existing note
    if (noteId) {
      // Validate note UUID format
      if (!UUID_REGEX.test(noteId)) {
        return NextResponse.json(
          { error: "Invalid note ID format" },
          { status: 400 },
        );
      }

      // Check if note exists
      const existingNote = await db
        .select()
        .from(notes)
        .where(and(eq(notes.id, noteId), eq(notes.patientId, id)))
        .limit(1);

      // If note is not found, create a new note instead
      if (!existingNote || existingNote.length === 0) {
        // A phone edit carries only the columns that changed: without the note's type and
        // email it can't be created (both NOT NULL), so ask for the whole note (the phone
        // resends it on 409) instead of failing with a 500.
        if (!noteType || !email) {
          return NextResponse.json(
            { error: "Note not found; send the whole note to create it" },
            { status: 409 },
          );
        }
        const link = await noteEncounter(id, encounterId, noteType, content);
        const newNote = await db
          .insert(notes)
          .values({
            id: noteId,
            patientId: id,
            email: email,
            noteType: noteType,
            date: new Date(),
            authorName: authorName,
            authorId: createdBy,
            attendingPhysicianId: attendingPhysicianId && UUID_REGEX.test(attendingPhysicianId) ? attendingPhysicianId : null,
            attendingPhysicianName: attendingPhysicianName || null,
            content: content,
            draft: draft !== undefined ? draft : true,
            encounterId: encounterValue(link),
            createdAt: new Date(),
            updatedAt: new Date(),
          })
          .returning();

        // Insert 'created' edit record
        await db.insert(noteEdits).values({
          noteId: newNote[0].id,
          editorId: createdBy,
          editorName: authorName || null,
          editorAccountType: lastEditorAccountType || null,
          editorCareTeamRole: lastEditorCareTeamRole || null,
          editType: "created",
          contentSnapshot: content || null,
        });

        return NextResponse.json(newNote[0], { status: 201 });
      }

      // Determine if this is a publish (draft → non-draft transition)
      const wasPublished = existingNote[0].draft === true && draft === false;

      // Update the note
      const updateData: any = {
        updatedAt: new Date(),
      };

      if (noteType !== undefined) updateData.noteType = noteType;
      if (content !== undefined) updateData.content = content;
      if (email !== undefined) updateData.email = email;
      if (authorName !== undefined) updateData.authorName = authorName;
      if (authorID !== undefined) {
        updateData.authorId = isNoteAuthorId(authorID) ? authorID : null;
      }
      if (draft !== undefined) updateData.draft = draft;
      if (attendingPhysicianId !== undefined) {
        updateData.attendingPhysicianId =
          attendingPhysicianId && UUID_REGEX.test(attendingPhysicianId) ? attendingPhysicianId : null;
      }
      if (attendingPhysicianName !== undefined) {
        updateData.attendingPhysicianName = attendingPhysicianName || null;
      }
      // An unsent `encounterId` keeps the link (the phone sends changed columns only); a
      // transcript without one gets its call's visit.
      if (encounterId !== undefined || !existingNote[0].encounterId) {
        const link = await noteEncounter(
          id,
          encounterId,
          noteType ?? existingNote[0].noteType,
          content ?? existingNote[0].content,
        );
        if (link.set) updateData.encounterId = link.value;
      }

      const updatedNote = await db
        .update(notes)
        .set(updateData)
        .where(eq(notes.id, noteId))
        .returning();

      // Insert edit record (skip when flagged, e.g. auto-saves)
      if (!skipEditRecord) {
        const editorId = lastEditedById || authorID;
        const editorName = lastEditedByName || authorName;
        await db.insert(noteEdits).values({
          noteId: noteId,
          editorId: editorId && UUID_REGEX.test(editorId) ? editorId : null,
          editorName: editorName || null,
          editorAccountType: lastEditorAccountType || null,
          editorCareTeamRole: lastEditorCareTeamRole || null,
          editType: wasPublished ? "published" : "updated",
          contentSnapshot: content || null,
        });
      }


      // Return updated patient with notes
      const patientWithNotes = await db
        .select(patientRowColumns())
        .from(patients)
        .where(eq(patients.id, id))
        .limit(1);

      return NextResponse.json(patientWithNotes[0], { status: 200 });
    } else {
      // No noteId provided, create new note
      const link = await noteEncounter(id, encounterId, noteType, content);
      const newNote = await db
        .insert(notes)
        .values({
          patientId: id,
          email: email,
          noteType: noteType,
          date: new Date(),
          authorName: authorName,
          authorId: createdBy,
          attendingPhysicianId: attendingPhysicianId && UUID_REGEX.test(attendingPhysicianId) ? attendingPhysicianId : null,
          attendingPhysicianName: attendingPhysicianName || null,
          content: content,
          draft: draft !== undefined ? draft : true,
          encounterId: encounterValue(link),
          createdAt: new Date(),
          updatedAt: new Date(),
        })
        .returning();

      // Insert 'created' edit record
      await db.insert(noteEdits).values({
        noteId: newNote[0].id,
        editorId: createdBy,
        editorName: authorName || null,
        editorAccountType: lastEditorAccountType || null,
        editorCareTeamRole: lastEditorCareTeamRole || null,
        editType: "created",
        contentSnapshot: content || null,
      });

      return NextResponse.json(newNote[0], { status: 201 });
    }
  } catch (error) {
    console.error("[Error] Failed to update doctor note:", error);
    return NextResponse.json(
      { error: `Failed to update note: ${(error as Error).message}` },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    // Authentication using DAL
    const session = await verifySessionFromRequest(request);
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { noteId } = await request.json();


    // Validate patient UUID format
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json(
        { error: "Invalid patient ID" },
        { status: 400 },
      );
    }

    const denied = await denyUnlessChartAccess(session, id, request);
    if (denied) return denied;

    // Validate note UUID format
    if (!noteId || !UUID_REGEX.test(noteId)) {
      return NextResponse.json(
        { error: "Invalid note ID format" },
        { status: 400 },
      );
    }

    // Verify patient exists
    const patient = await db
      .select({ id: patients.id })
      .from(patients)
      .where(eq(patients.id, id))
      .limit(1);

    if (!patient || patient.length === 0) {
      return NextResponse.json(
        { error: `Patient with ID ${id} not found` },
        { status: 404 },
      );
    }

    // Delete the note (idempotent — if already gone, just return success), recording it for
    // the FHIR API (deletion records, OpenEMR plan Phase 7)
    const found = await deleteNoteRecorded(id, noteId);


    return NextResponse.json({ success: true, noteId }, { status: 200 });
  } catch (error) {
    console.error("[Error] Failed to delete doctor note:", error);
    return NextResponse.json(
      { error: `Failed to delete note: ${(error as Error).message}` },
      { status: 500 },
    );
  }
}
