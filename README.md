# TaskPulse v1.1.0 — Real-Time To-Do Monitor (Chrome Extension MV3)

A production-ready, **100% local Chrome & Edge Extension (Manifest V3)** built in **default Chrome system UI** (automatic light & dark mode) — actively monitoring your to-do tasks with recurring schedules, live toolbar badge counters, interactive desktop alerts (**Mark Done / Snooze 15m**), inline editing, search & tag filters, persistent Focus timer, optional local tab-drift guard, and 7-day productivity stats.

- **Live Demo & Download:** https://ihariprasanth.github.io/taskpulse-ext/
- **Latest Release:** https://github.com/ihariprasanth/taskpulse-ext/releases/latest
- **Collaborators:** Maintained by [@ihariprasanth](https://github.com/ihariprasanth) & [@sathiya2906](https://github.com/sathiya2906)

## What's Included in v1.1.0

- **Default Chrome System UI:** Native `system-ui` typography, `#1a73e8` / `#8ab4f8` Chrome blue accent, `#dadce0` / `#3c4043` borders, automatic `prefers-color-scheme` dark mode.
- **Recurring Tasks:** `Once`, `Daily`, `Weekdays` (skips weekends), and `Weekly` — automatically schedules the next due occurrence on completion (from popup OR notification button).
- **Live Background Monitor (`background.js`):** Runs every minute via `chrome.alarms` with safe `try/catch` error boundaries and `SCHEMA_VERSION = 2` state migration.
- **Search, Tag Filter, Inline Edit & Undo Delete:** Instant search bar, category filter, inline task editor, and 5-second undo delete toast.
- **Keyboard Shortcut:** Press **`Alt+Shift+T`** to open TaskPulse anywhere in Chrome.
- **Local Tab-Drift Focus Guard:** Optional on-device check alerts if you open distraction domains during a Focus session — never leaves your device.
- **Verified Production Packaging:** `scripts/package_extension.py` enforces version alignment, audits archive contents (zero dev files), and emits `taskpulse-extension.zip.sha256`.
- **Store Documentation:** [PRIVACY.md](PRIVACY.md) · [SECURITY.md](SECURITY.md) · [CHANGELOG.md](CHANGELOG.md)

## Architecture

```mermaid
flowchart LR
  UI[popup.html / popup.js<br/>Tasks · Stats · Guard] <--> ST[(chrome.storage.local<br/>Schema v2)]
  BG[background.js<br/>MV3 Service Worker] <--> ST
  AL[chrome.alarms<br/>1-min tick] --> BG
  TB[chrome.tabs<br/>Optional local check] --> BG
  BG --> BD[Toolbar Badge<br/>Count / Focus Timer]
  BG --> NF[chrome.notifications<br/>Done / Snooze 15m]
  CORE[src/core/task_logic.js<br/>Pure Tested Logic] --> UI & BG
  TEST[tests/task_logic.test.js<br/>node --test] --> CORE
```

## Install in Chrome / Edge (Unpacked)

1. Download **`taskpulse-extension.zip`** from the [Releases page](https://github.com/ihariprasanth/taskpulse-ext/releases/latest) or [live demo page](https://ihariprasanth.github.io/taskpulse-ext/) and extract it.
2. Open `chrome://extensions` (or `edge://extensions`) and enable **Developer mode**.
3. Click **Load unpacked**, select the extracted folder, and pin **TaskPulse**.

## Development, Tests & Packaging

Requires **Node.js 20+** and **Python 3.10+** (zero `npm install` packages needed).

```bash
node --check src/core/task_logic.js && node --check background.js && node --check popup.js
node --test tests/task_logic.test.js
python3 scripts/build_icons.py
python3 scripts/package_extension.py
```

## Open to Contributors

[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/ihariprasanth/taskpulse-ext/pulls) [![Good First Issues](https://img.shields.io/github/issues/ihariprasanth/taskpulse-ext/good%20first%20issue)](https://github.com/ihariprasanth/taskpulse-ext/issues) [![Open Issues](https://img.shields.io/github/issues/ihariprasanth/taskpulse-ext)](https://github.com/ihariprasanth/taskpulse-ext/issues)

Check [CONTRIBUTING.md](CONTRIBUTING.md) or [open an issue](https://github.com/ihariprasanth/taskpulse-ext/issues/new/choose) to collaborate!

## License

MIT License
