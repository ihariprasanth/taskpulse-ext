# Changelog

All notable changes to **TaskPulse** are documented in this file.

## [1.1.0] — 2026-12-31

### Added
- **Recurring Tasks:** `Once`, `Daily`, `Weekdays` (automatically skips Saturday/Sunday), and `Weekly` recurrence with automatic next-occurrence scheduling when completed from the popup or desktop notification button.
- **Task Search & Tag Filter:** Live keyword search and category dropdown directly in the `Tasks` view.
- **Inline Task Editing:** Edit title, category, priority, recurrence, due date/time, estimated focus minutes, and optional URL inline without deleting the task.
- **Undo Delete Toast:** 5-second Chrome-style undo snackbar when deleting a task.
- **Keyboard Shortcut:** Global `Alt+Shift+T` command (`_execute_action`) to open TaskPulse instantly.
- **Schema Migration & Error Handling:** `SCHEMA_VERSION = 2` state migration plus `try/catch` storage/notification/alarm guards and inline error banner (no `alert()` popups).
- **Chrome Web Store Docs & Integrity:** Added `PRIVACY.md`, `SECURITY.md`, `CHANGELOG.md`, `minimum_chrome_version: "116"`, strict zip audit checks, and SHA-256 checksum generation.

### Kept
- Default Chrome system UI (`color-scheme: light dark`, Chrome blue `#1a73e8` / `#8ab4f8`, standard `#dadce0` / `#3c4043` borders).

## [1.0.0] — 2026-12-30

### Added
- Initial Manifest V3 release with real-time background monitoring (`chrome.alarms`), live toolbar badge counters, desktop alerts (`Mark Done` / `Snooze 15m`), persistent Focus timer, local tab-drift guard, 7-day Stats dashboard, JSON backup export/import, Node unit tests, and live GitHub Pages preview.
