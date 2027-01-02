import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MISSION_WORD_KEYS } from './workStyle';
import { missionPhrases, type MissionPhrases } from './missionPhrases';

/** What the screens said before they read the organisation's word (byte for byte). */
const BEFORE: Omit<MissionPhrases, 'leaveLabel'> = {
  emptyDashboardBody: 'Join a mission with active patients, or confirm with your admin that your mission has active patients in it.',
  emptyDashboardButtonWeb: 'View Available Missions',
  emptyDashboardButtonPhone: 'View Missions in Profile',
  myTitle: 'My Missions',
  myHint: 'Click a mission to see team members',
  leaveTooltip: 'Leave mission',
  leaveTitle: 'Leave Mission',
  availableTitle: 'Available Missions',
  availableLoading: 'Loading missions...',
  availableNoneWeb: 'No available missions to join at this time.',
  editLabel: 'Edit missions',
  syncLoading: 'Loading missions from offline sync...',
  notEnrolledTapPencil: "You're not enrolled in any missions yet. Tap the pencil to request to join one.",
  sheetTitle: 'Edit Missions',
  sheetOffline: "You're offline — joining and leaving missions requires a connection.",
  notEnrolled: "You're not enrolled in any missions yet.",
  leaveFailed: 'Failed to leave mission',
  requestsSent: 'Your mission join requests were sent for admin approval.',
  availableHint: 'Select missions and request to join. Requests are reviewed by an admin.',
  availableNonePhone: 'No missions are open for enrollment right now.',
};

const sentences = (p: MissionPhrases) => {
  const { leaveLabel, ...rest } = p;
  return { ...rest, leaveNamed: leaveLabel('Irbid Clinic'), leaveUnnamed: leaveLabel(null) };
};

describe('the dashboard and Profile in the organisation\'s word for "mission"', () => {
  test('with the default word, or none, or an unknown one, every sentence is the one shown before', () => {
    for (const word of ['mission', undefined, null, 'pilot'] as const) {
      const p = missionPhrases(word as never);
      const { leaveLabel, ...rest } = p;
      expect(rest).toEqual(BEFORE);
      expect(leaveLabel('Irbid Clinic')).toBe('Leave Irbid Clinic');
      expect(leaveLabel(null)).toBe('Leave mission');
      expect(leaveLabel('')).toBe('Leave mission');
    }
  });

  test('Program (a telehealth demo visitor, or the Telehealth preset) never says mission', () => {
    const p = missionPhrases('program');
    expect(p.emptyDashboardBody).toBe(
      'Join a program with active patients, or confirm with your admin that your program has active patients in it.',
    );
    expect(p.emptyDashboardButtonPhone).toBe('View Programs in Profile');
    expect(p.emptyDashboardButtonWeb).toBe('View Available Programs');
    expect(p.myTitle).toBe('My Programs');
    expect(p.sheetTitle).toBe('Edit Programs');
    expect(p.leaveLabel(null)).toBe('Leave program');
    for (const [key, text] of Object.entries(sentences(p))) expect([key, /mission/i.test(text)]).toEqual([key, false]);
  });

  test('every word reads in its own word only', () => {
    for (const word of MISSION_WORD_KEYS) {
      if (word === 'mission') continue;
      for (const [key, text] of Object.entries(sentences(missionPhrases(word)))) {
        expect([word, key, /mission/i.test(text)]).toEqual([word, key, false]);
        if (key !== 'leaveNamed') expect([word, key, text.toLowerCase().includes(word)]).toEqual([word, key, true]);
      }
    }
  });

  test('the screens take these sentences from here, not written out', () => {
    const root = join(import.meta.dir, '..', '..', '..', '..');
    const files = [
      'apps/web/components/patient-dashboard/EmptyPatientsState.tsx',
      'apps/web/components/user-profile/UserProfileView.tsx',
      'apps/mobile/src/screens/patient-dashboard/PatientDashboardScreenView.tsx',
      'apps/mobile/src/screens/user-profile/ProfileScreenView.tsx',
      'apps/mobile/src/screens/user-profile/components/MissionEnrollmentSheet.tsx',
    ];
    const written = [
      'Join a mission',
      'View Available Missions',
      'View Missions in Profile',
      'My Missions<',
      '>My Missions',
      'Available Missions<',
      'Click a mission',
      'Loading missions',
      'No available missions',
      '"Edit missions"',
      'Edit Missions"',
      'enrolled in any missions',
      'leaving missions requires',
      'Select missions and request',
      'No missions are open',
      'Your mission join requests',
    ];
    for (const file of files) {
      const text = readFileSync(join(root, file), 'utf8').replace(/\s+/g, ' ');
      for (const phrase of written) expect([file, phrase, text.includes(phrase)]).toEqual([file, phrase, false]);
    }
  });
});
