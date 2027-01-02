# Changelog

A made-up changelog for the What's new tests (whatsNewShape.test.ts turns it into fixture.json's
shape with scripts/release/changelog.ts and compares). Not Firstline's real history.

## [Unreleased]

### Added

- [staff] [phone] A What's new sheet once after an update.
- [staff] [web] A What's new page in the side menu.
- [admins] [web, phone] Admins see which lines are for admins (beta).
- [it] [server] The server reports its version in its health check.

### Fixed

- [staff] [phone, web] Dates in notes keep their time zone.

### Upgrade notes

- Redeploy the sync service after the web app.

## [1.1.0] - 2026-11-10

Phone 1.0.1 · data shape 1

### Added

- [staff] [phone] Profile shows the app's version and build.
- [admins] [web] Server Setup shows the server's version number.

### Changed

- [staff] [web, phone] Staff screens say "clinician" where they said "doctor".

## [1.0.0] - 2026-10-20

Phone 1.0.0 · data shape 1

### Added

- [staff] [web, phone] Backup codes for two-step sign-in.
- [it] [server] Stored files are encrypted.

### Security

- [staff] [phone] Signing out ends your session on the server.

[Unreleased]: https://github.com/kessenma/firstline-emr/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/kessenma/firstline-emr/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/kessenma/firstline-emr/releases/tag/v1.0.0
