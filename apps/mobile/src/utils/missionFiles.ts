// apps/mobile/src/utils/missionFiles.ts
// What the mission sheet does when someone taps a mission file (attachment or hospital photo).
//
// The phone asks the server's media route for the file's address (MediaService.getSignedUrl,
// GET /api/media/get-signed-url). That route answers the mission's members and admins, and,
// with the organization's default mission file setting, everyone while the mission is planned
// or active (canOpenMissionFiles in @firstline/shared/media); it answers 404 to everyone
// else, the same as a missing file. So a refusal for someone the members
// list refused too (isOutsider) offers "Ask to join this mission"; for a member it is an error.

export type MissionFileOutcome = 'opened' | 'ask-to-join' | 'failed';

export interface OpenMissionFileDeps {
  /** Signed address of a stored file, or null when the server refused or failed. */
  getSignedUrl: (filePath: string) => Promise<string | null>;
  openUrl: (url: string) => Promise<unknown> | unknown;
  /** The members list answered 403: this person isn't in the mission. */
  isOutsider: boolean;
}

export async function openMissionFile(
  filePath: string,
  deps: OpenMissionFileDeps,
): Promise<MissionFileOutcome> {
  let url: string | null = null;
  try {
    url = await deps.getSignedUrl(filePath);
  } catch {
    url = null;
  }
  if (!url) return deps.isOutsider ? 'ask-to-join' : 'failed';
  try {
    await deps.openUrl(url);
    return 'opened';
  } catch {
    return 'failed';
  }
}
