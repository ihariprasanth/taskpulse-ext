# Contributing to taskpulse-ext

Thank you for your interest in contributing! **TaskPulse** is open to collaborators and contributors — whether you want to add recurring tasks, keyboard shortcuts, Chrome Side Panel support, or improve accessibility.

## Local Setup

No `npm install` required — pure Vanilla ES Modules + Python stdlib packaging.

```bash
node --check src/core/task_logic.js && node --check background.js && node --check popup.js
node --test tests/task_logic.test.js
python3 scripts/package_extension.py
```

Load unpacked in Chrome/Edge via `chrome://extensions` → **Developer mode** → **Load unpacked**.

## Open Ideas & Good First Issues

- Add recurring tasks (`Daily`, `Weekdays`, `Weekly`) that automatically respawn when marked complete.
- Add Chrome **Side Panel API** support so TaskPulse stays docked beside your active tab.
- Add a keyboard shortcut (`Alt+Shift+T` / `commands` in `manifest.json`) for quick task capture.
- Add a search input + tag filter inside the `Tasks` view for large task lists.
- Add optional sound chime toggle when a Focus timer finishes.
- Add a Firefox Manifest V3 compatibility check and build script.

## PR Guidelines

- Keep PRs small and focused; add unit tests inside `tests/task_logic.test.js` for pure logic changes.
- Do not add external telemetry, tracking scripts, or remote API calls without discussion.
- Verify CI passes before requesting review.
- Contributions are licensed under the repository's MIT License.
