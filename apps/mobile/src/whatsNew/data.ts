// src/whatsNew/data.ts
//
// What's new for the phone app: CHANGELOG.md as data, bundled from the file
// `scripts/release/changelog.ts build` writes (every Fastfile lane that archives, and
// scripts/start.sh / run-android.sh for development). Jest maps the import to
// packages/shared/src/whatsNew/fixture.json (jest.config.js). The rules live in
// @firstline/shared/whatsNew (docs/features/versions-and-whats-new/whats-new-in-the-apps.md, W1).
import generated from '@firstline/shared/whatsNew/whats-new.generated.json';
import { parseWhatsNew, type WhatsNew } from '@firstline/shared/whatsNew';

const EMPTY: WhatsNew = { about: '', language: 'en', releases: [] };

/** Every release, newest first; empty (never a crash) when the file can't be read. */
export const whatsNew: WhatsNew = parseWhatsNew(generated) ?? EMPTY;
