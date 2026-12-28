// apps/web/components/my-cases/plannerApi.ts
//
// The web's calls to the round 2 planner routes (contract: Round 2): room teams and "Same team
// as yesterday", learned durations, and the plan written when a patient is cleared. Same error
// handling as casesApi.ts (MyCasesApiError with the server's sentence and code).

import type {
  ClearingPlanInput,
  ClearingPlanResponse,
  DurationsResponse,
  RoomTeamCopyInput,
  RoomTeamCopyResponse,
  RoomTeamInput,
  RoomTeamsResponse,
  RoomTeamWriteResponse,
} from "@firstline/shared/my-cases";
import { q, request } from "./casesApi";

export const getRoomTeams = (p: { missionId: string | null; from: string; to: string }) =>
  request<RoomTeamsResponse>("GET", `/api/my-cases/room-teams${q({ missionId: p.missionId, from: p.from, to: p.to })}`);

export const putRoomTeam = (input: RoomTeamInput) => request<RoomTeamWriteResponse>("PUT", `/api/my-cases/room-teams`, input);

export const copyPreviousTeams = (input: RoomTeamCopyInput) =>
  request<RoomTeamCopyResponse>("POST", `/api/my-cases/room-teams/copy-previous`, input);

export const getDurations = (missionId: string | null) =>
  request<DurationsResponse>("GET", `/api/my-cases/durations${q({ missionId })}`);

export const putClearingPlan = (patientId: string, input: ClearingPlanInput) =>
  request<ClearingPlanResponse>("PATCH", `/api/my-cases/patients/${patientId}/clearing-plan`, input);
