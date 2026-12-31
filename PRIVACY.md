# Privacy Policy — TaskPulse

**Effective date:** December 31, 2026

TaskPulse is designed to run **100% locally on your device**.

## Data Collection

- TaskPulse **does not** collect, transmit, sell, or share any personal information, browsing history, task contents, or analytics.
- All tasks, focus logs, notification preferences, and distraction-domain rules are stored strictly in `chrome.storage.local` on your own browser profile.
- The extension makes **zero external network requests** and requires no accounts or API keys.

## Permissions Justification

- **`storage`**: Saves tasks, focus session logs, and preferences locally.
- **`alarms`**: Runs a 1-minute background check for due-soon/overdue alerts and focus timer completion.
- **`notifications`**: Displays native browser notifications with `Mark Done` and `Snooze 15m` actions.
- **`tabs`**: Optional on-device check of the active tab's hostname only while a Focus session is active (when Tab-Drift Focus Guard is enabled). URLs are never saved or sent anywhere.

## Data Deletion

You can remove all stored data at any time by clearing tasks inside the extension, clearing extension storage, or uninstalling TaskPulse.
