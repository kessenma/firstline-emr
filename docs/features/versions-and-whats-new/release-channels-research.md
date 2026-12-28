# How self-hosted open-source projects ship updates: research for Q22

Status: research only, nothing built. Written for Q20 and Q22 of the versions plan
(`docs/features/versions-and-whats-new/plan.md`). Project docs were read on 24 Dec 2026; Firstline
facts on `main` at `48808543`. Sources are at the end.

Kyle on Q22: "I want to look at how other big open source projects used by others do. Like
coolify or jean?"

Projects looked at: Coolify, Immich, Plausible Community Edition, n8n, Mattermost, Nextcloud and
Jellyfin. "jean" is unclear to me. Jellyfin is the closest name among widely self-hosted projects,
so it is here as a guess. If another project was meant, it can be added.

## Short answer

- None of the seven points installs at the branch where work happens. Installs follow releases: a
  version tag, a major-version tag such as `v3`, or a channel tag that moves only at stable
  releases.
- Most offer an earlier channel for people who want to test: Coolify's Preview and Nightly, n8n's
  `beta`, Nextcloud's `beta`, Jellyfin's `unstable`.
- Only Coolify updates itself on a schedule. Immich, n8n and Nextcloud tell the admin a new version
  exists; the admin updates.
- Database migrations run by themselves when the new version starts, with "back up first" and no
  way back by changing the version. Firstline's deploy check is stricter than any of them.
- Immich has Firstline's phone problem and the same answer: the phone app works with the current
  and the previous major version, so phones update before the server.
- Recommendation: keep releases as tags on `main` and add a `stable` branch that moves only to each
  release tag. Installs follow `stable`; Kyle's test servers follow `main`. One board question at
  the end.

## Per project

### Coolify

- **Branches.** `main` takes fixes only and releases the stable versions. `next` takes features and
  publishes prereleases. A minor can be split off as `release/v4.6`, and patch branches such as
  `v4.4.x` carry backports.[2]
- **Releases.** Every release is tagged `v<version>` and publishes an image with that tag.[2]
  Nightlies come out twice a day from `next`, as an image tag only, with no git tag or GitHub
  release.[2]
- **What installs follow.** A channel picked in Settings > Updates: Stable (the default, image tags
  like `4.7.2` and a moving `latest`), Preview (betas and release candidates), Nightly, or a custom
  image tag.[1]
- **Auto-update.** On by setting, with an update frequency that defaults to daily at midnight; a
  separate check reads the versions file on Coolify's CDN every hour.[1] The root team is told when
  an automatic update starts, fails or finishes.[1] Admins can turn automatic updates off, pick a
  channel, or install one version with the upgrade script.[1]
- **Migrations.** Run when the new version starts; until they finish, `/api/health` answers 503
  with "Database migrations are running."[1] A configured instance backup runs before every update,
  and the update does not start if it fails.[1]
- **Breaking changes.** Admins are told to read the GitHub release notes first.[1] Each change has
  a change file that becomes the release notes in `CHANGELOG.md`.[2] Nightly builds carry a warning
  that they can include database changes a stable release does not expect.[1]
- **The apps Coolify deploys** (this is how Firstline runs). An application follows the branch set
  on it; a push to that branch deploys it when "Deploy on push" is on.[3] An application created
  from a public repository URL has no push events unless someone adds a manual webhook.[3] An
  application can also be pinned to one commit (`--git-commit-sha`).[4]

### Immich

- **Releases.** Semantic versioning; breaking changes, including API and deployment ones, are meant
  for major versions only.[5] No patches are backported, and downgrading is not supported.[5]
- **What installs follow.** The default `.env` has `IMMICH_VERSION=v3`, a tag that follows the
  current major; it can be pinned to one version such as `v2.1.0`.[6] The major tags do not follow
  release candidates.[5]
- **Auto-update.** None. With Version Check on, the server asks GitHub for new releases from time
  to time.[7] The admin reads the release notes and runs `docker compose pull && docker compose up
  -d`.[5]
- **Migrations.** The server changes the database itself when it starts; the docs warn that one
  such change (the move to VectorChord) can take minutes on large libraries.[5]
- **Breaking changes.** Release notes, plus a list of versions labelled as breaking changes.[5]
- **Phones.** "The mobile app is typically compatible with the current and prior major version",
  the server only with its own major, so Immich recommends upgrading phones before the server.[5]

### Plausible Community Edition

- **Branches and what installs follow.** The install repository is cloned at a release
  (`git clone -b v3.2.2 --single-branch`), and its default branch is named after that release.[8]
  Image tags: `latest` is the newest stable version; `v2` and `v2.1` follow a major or minor; a
  full version is the recommended pin.[9]
- **Auto-update.** None found. Releases are announced on GitHub, and admins can watch releases
  there.[9] Updating is `git pull` of the new version and `docker compose up -d`.[9]
- **Migrations and breaking changes.** Each release has its own upgrade instructions; a major can
  need extra steps such as data migrations.[9] No backports.[9]

### n8n

- **Channels.** n8n renamed its channel tags from `latest` and `next` to `stable` and `beta`, on npm
  and Docker Hub, and recommends pinning one version instead.[10]
- **Releases.** Semantic versioning, with a major for changes that can need user action.[12] The two
  newest minors came a week apart (3.6 on 8 Dec 2026, 3.7 on 15 Dec 2026).[12] n8n asks admins to
  update at least once a month.[11]
- **Auto-update.** None. Version notifications are on by default
  (`N8N_VERSION_NOTIFICATIONS_ENABLED`).[13]
- **Migrations.** Every process runs pending migrations when it starts; moving the image tag back
  does not undo them, so a rollback needs a revert command or the backup.[11]
- **Breaking changes.** Removals happen only at a major, recorded on that major's breaking changes
  page.[14]

### Mattermost

- **Releases.** Monthly feature releases, a major once a year, and an Extended Support Release
  every 9 months, supported for 12.[15] Serious security fixes are backported to the previous three
  monthly releases.[15]
- **What installs follow.** Admins pick a version; organizations that want fewer updates stay on
  ESRs.[15] Going from one ESR to the next is tested; skipping several is supported but not
  tested.[15] The default Docker image tag could not be confirmed.
- **Auto-update.** None found for self-hosted servers.
- **Migrations and breaking changes.** An "Important upgrade notes" page, filtered by the version
  you come from and go to, lists what each upgrade changes, often with a line on whether its
  migrations are backwards-compatible.[16]

### Nextcloud

- **Channels.** `stable` by default; `beta` for people who want new majors early.[17] New releases
  are rolled out in stages: a small share of servers is offered an update first, and more after a
  week without widespread critical bugs.[17]
- **Releases.** A major about every sixteen weeks, a maintenance release about every four, and each
  major supported for one year with backported fixes.[17]
- **Auto-update.** None. A notice at the top of every page says when an update is available; the
  admin starts the updater.[18]
- **Migrations.** The updater replaces the files and the migration step (`occ upgrade`) runs
  after.[18] The Docker image starts the upgrade itself when the image is newer than the data.[19]
  Majors cannot be skipped: one at a time.[18][19]
- **Breaking changes.** A "Critical changes" section in each major's release notes.[17]

### Jellyfin (a guess for "jean")

- **What installs follow.** `latest` follows the newest stable release, through major and minor
  bumps; `10`, `10.11` and `10.11.0` follow a major, a minor or one release.[20] An `unstable` tag
  carries test builds, and going back from it means restoring a backup.[21]

## Side by side

| Project | Default for installs | Earlier channel | Updates itself | Migrations |
| --- | --- | --- | --- | --- |
| Coolify | Stable channel (`latest`) | Preview, Nightly, custom tag | Yes, daily by default; can be turned off | At start; backup first |
| Immich | `v3` (current major) | None (release candidates by tag) | No; version check | At start |
| Plausible CE | Clone at a release tag; `latest` image | None found | No | Per release notes |
| n8n | `stable` (pin recommended) | `beta` | No; notifications | At start; no undo by tag |
| Mattermost | A version the admin picks; ESRs | None found | No | Per upgrade notes |
| Nextcloud | `stable`, staged rollout | `beta` | No; notice in the app | `occ upgrade`; one major at a time |
| Jellyfin | `latest` (stable) | `unstable` | No | Not checked |

## What this means for Firstline

| Path | Today | What follows from the research |
| --- | --- | --- |
| Coolify deploy of an organization's fork | Coolify follows the fork's branch; the organization syncs its fork with `main` when it chooses (`apps/docs/content/docs/self-hosting/updating.mdx`) | The organization picks the moment, but whatever `main` holds then is what it gets |
| Quick install | Coolify follows the public repository's `main` (`scripts/install/install.sh`, `--branch` defaults to `main`); **Redeploy** builds the newest commit (`self-hosting/running-your-server`). No push events from a public repository without a webhook[3], so it updates only when the admin redeploys | A redeploy can land between releases, on work that is half done |
| Server Setup's update check | Counts commits behind on the branch, once a day (`apps/web/lib/server-config/version.ts`) | On a branch that moves only at releases, the same check counts releases |
| Phones | App Store releases and TestFlight builds; the window keeps the previous release working (versions plan D3) | TestFlight is already an earlier channel. Immich's rule (phones first) is the plan's rule |
| Kyle's own servers | Follow `main` | Like Coolify's Nightly: right for testing |

## Recommendation

1. **Keep releases as tags on `main`** (versions plan D1), and **add a `stable` branch that is only
   ever moved forward to the newest release tag.** New installs (the quick install's default
   branch) and the fork guide follow `stable`. Kyle's test servers keep following `main`.
2. **Why a branch and not a tag per server:** Coolify follows a branch and redeploys on a push to
   it.[3] A branch that moves only at releases gives "releases only" with no change to Coolify,
   and Server Setup's existing check then counts releases. Pinning each server to a tag (Coolify's
   commit field[4]) would need an edit on every server at every update.
3. **Nothing is copied by hand.** `stable` never gets commits of its own. An urgent fix while `main`
   holds unreleased work goes on a patch branch cut from the release tag, becomes a patch release,
   and is merged back into `main`, as Coolify does with its patch branches.[2]
4. **Tell, don't auto-update.** Most projects here notify and let the admin choose the moment; the
   versions plan keeps automatic server updates as a non-goal.
5. **Later, not now:** Coolify-style channels in Server Setup (stable, preview, main), and a backup
   that runs before each update as Coolify does.[1] Worth it once organizations other than Kyle's
   run Firstline.
6. **When:** the `stable` branch starts with the first tag (versions plan Phase 0). Until then
   installs follow `main`, as today.

What this would change in the versions plan if chosen: D11 (installs follow `stable`), the release
steps (move `stable` after tagging), the installer's default branch, and the docs pages
`self-hosting/updating`, `self-hosting/quick-install` and `self-hosting/running-your-server`.

## Proposed board question (Q23)

**Title:** What should installs follow once there are releases?

**Body:**

I looked at how Coolify, Immich, Plausible, n8n, Mattermost, Nextcloud and Jellyfin ship updates
("jean" was unclear, so Jellyfin is a guess). None of them points installs at the branch where
work happens. Installs follow releases, and people who want to test choose an earlier channel.
Today a Firstline server gets whatever is on `main` when its admin presses Redeploy, even halfway
between releases.

**Recommended:** a `stable` branch that only moves to each release tag. New installs and forks
follow it; your test servers keep following `main`. Server Setup then counts releases behind, with
no change to Coolify, and no fix is ever copied by hand.

Research: `docs/features/versions-and-whats-new/release-channels-research.md` on the plans branch.

**Choices:**

1. A `stable` branch that moves only to release tags; test servers follow `main`
2. Keep following `main`; releases are tags only
3. Channels in Server Setup (stable, preview, main), as in Coolify, built later

## Sources

[1] https://coolify.io/docs/core/instance-management/update — Coolify docs: Update Coolify

[2] https://github.com/coollabsio/coolify/blob/main/RELEASE.md — Coolify repo: RELEASE.md

[3] https://coolify.io/docs/applications/deployments/automatic-deployments — Coolify docs: Automatic Deployments

[4] https://coolify.io/docs/cli/command-reference/commands/app/create-public — Coolify CLI: app create public

[5] https://docs.immich.app/install/upgrading — Immich docs: Upgrading

[6] https://docs.immich.app/install/docker-compose — Immich docs: Docker Compose

[7] https://docs.immich.app/administration/system-settings — Immich docs: System settings (Version Check)

[8] https://github.com/plausible/community-edition — Plausible CE repo README

[9] https://github.com/plausible/community-edition/wiki/upgrade — Plausible CE wiki: Upgrade

[10] https://docs.n8n.io/changelog/v20-breaking-changes — n8n docs: v2.0 breaking changes (release channels)

[11] https://docs.n8n.io/deploy/host-n8n/keep-n8n-running/update-n8n — n8n docs: Update n8n

[12] https://docs.n8n.io/changelog/release-notes — n8n docs: Release notes

[13] https://docs.n8n.io/deploy/host-n8n/configure-n8n/basic-configuration/use-environment-variables/deployment — n8n docs: Deployment environment variables

[14] https://docs.n8n.io/administer/understand-feature-availability — n8n docs: Understand feature availability

[15] https://docs.mattermost.com/about/release-policy.html — Mattermost docs: Release policy

[16] https://docs.mattermost.com/administration-guide/upgrade/important-upgrade-notes.html — Mattermost docs: Important upgrade notes

[17] https://raw.githubusercontent.com/nextcloud/documentation/master/admin_manual/release_schedule.rst — Nextcloud admin manual: Maintenance and release schedule

[18] https://docs.nextcloud.com/server/latest/admin_manual/maintenance/update.html — Nextcloud admin manual: Upgrade via built-in updater

[19] https://github.com/nextcloud/docker/blob/master/README.md — Nextcloud Docker image README

[20] https://jellyfin.org/docs/general/installation/container — Jellyfin docs: Container

[21] https://jellyfin.org/docs/general/testing/upgrades — Jellyfin docs: Upgrades and downgrades
