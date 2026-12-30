# TaskPulse — Real-Time To-Do Monitor (Chrome Extension MV3)

A lightweight, **100% local Chrome & Edge Extension (Manifest V3)** that actively monitors your to-do tasks in real time — featuring live toolbar badge counters, `chrome.alarms` background checks, interactive desktop notifications (**Mark Done** / **Snooze 15m**), a persistent Focus timer, optional on-device tab-drift warnings, and a 7-day productivity dashboard.

**Live Interactive Demo & Download:** https://ihariprasanth.github.io/taskpulse-ext/

## Features

- **Real-Time Background Monitor (`background.js`)**: Runs every minute via `chrome.alarms` to check due-soon (`<= 15m`) and overdue tasks.
- **Color-Coded Toolbar Badge**:
  - Sky blue (`12m`): active Focus countdown
  - Crimson (`2`): overdue tasks
  - Amber (`1`): tasks due within 15 minutes
  - Indigo (`4`): pending tasks
  - Emerald clear: all done!
- **Interactive Desktop Notifications**: Native OS alerts with one-click **Mark Done** and **Snooze 15m** buttons.
- **Local Tab-Drift Focus Guard**: Optionally warns if you switch to configured distraction domains (`youtube.com`, `instagram.com`, `x.com`, `reddit.com`, etc.) while focusing — **never leaves your device**.
- **Stats & Backup**: Completion ring, daily streak, today's focus minutes, 7-day completion bars, and validated JSON export/import.
- **Zero Dependencies & Zero Tracking**: Pure Vanilla ES Modules, `chrome.storage.local` only, no backend, no analytics, no accounts.

## Architecture

```mermaid
flowchart LR
  UI[popup.html / popup.js<br/>Tasks · Stats · Guard] <--> ST[(chrome.storage.local)]
  BG[background.js<br/>MV3 Service Worker] <--> ST
  AL[chrome.alarms<br/>1-min tick] --> BG
  TB[chrome.tabs<br/>Active URL check] --> BG
  BG --> BD[Toolbar Badge<br/>Color + Count / Timer]
  BG --> NF[chrome.notifications<br/>Done / Snooze 15m]
  CORE[src/core/task_logic.js<br/>Pure Logic] --> UI & BG
  TEST[tests/task_logic.test.js<br/>node --test] --> CORE
```

## Install in Chrome / Edge (Unpacked)

1. Download **`taskpulse-extension.zip`** from the [live demo page](https://ihariprasanth.github.io/taskpulse-ext/) and extract it.
2. Open `chrome://extensions` (or `edge://extensions`) and toggle **Developer mode** ON.
3. Click **Load unpacked**, choose the extracted folder, and pin **TaskPulse** to your toolbar.

## Development & Tests

Requires **Node.js 20+** and **Python 3.10+** (zero `npm install` packages needed!).

```bash
# Syntax checks + unit tests
node --check src/core/task_logic.js && node --check background.js && node --check popup.js
node --test tests/task_logic.test.js

# Regenerate icons, live docs/app demo bundle, and downloadable extension zip
python3 scripts/build_icons.py
python3 scripts/package_extension.py
```

## Permissions Used (Privacy-First)

| Permission | Why It's Needed |
|---|---|
| `storage` | Persist tasks, focus logs, and rules locally in `chrome.storage.local` |
| `alarms` | Check due/overdue tasks and focus timers every minute in the background |
| `notifications` | Display due-soon, overdue, focus-complete, and drift warnings |
| `tabs` | Optional local check of active tab hostname during Focus sessions only |

No browsing history is stored or transmitted anywhere.

## Open to Contributors

[![PRs Welcome](https://img.shields.io/badge/PRs-welcome-brightgreen.svg)](https://github.com/ihariprasanth/taskpulse-ext/pulls) [![Good First Issues](https://img.shields.io/github/issues/ihariprasanth/taskpulse-ext/good%20first%20issue)](https://github.com/ihariprasanth/taskpulse-ext/issues) [![Open Issues](https://img.shields.io/github/issues/ihariprasanth/taskpulse-ext)](https://github.com/ihariprasanth/taskpulse-ext/issues)

Collaborators and open-source contributors are welcome! Read [CONTRIBUTING.md](CONTRIBUTING.md) for setup, tests, and open ideas — or [open a feature idea issue](https://github.com/ihariprasanth/taskpulse-ext/issues/new/choose) to claim a task.

## License

MIT License
