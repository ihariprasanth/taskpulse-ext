/**
 * TaskPulse v1.1.0 Manifest V3 Background Service Worker.
 * Runs real-time due/overdue checks, recurring task respawns, badge updates,
 * interactive desktop notifications (Done / Snooze 15m), focus timer
 * completion, and optional on-device tab-drift alerts.
 */

import {
  DEFAULT_DISTRACTIONS,
  SCHEMA_VERSION,
  classifyTaskStatus,
  completeTaskWithRecurrence,
  computeBadgeState,
  isDistractionHost,
  localDateKey,
  migrateState,
  snoozeTask,
} from "./src/core/task_logic.js";

const ALARM_NAME = "taskpulse_monitor";
const NOTIFICATION_PREFIX = "tp_task_";
const DISTRACT_COOLDOWN_MS = 2 * 60 * 1000;
let lastDistractAlertAt = 0;

async function getState() {
  const data = await chrome.storage.local.get({
    schemaVersion: SCHEMA_VERSION,
    tasks: [],
    activeFocus: null,
    focusLog: {},
    settings: {
      notificationsEnabled: true,
      tabGuardEnabled: true,
      distractionSites: DEFAULT_DISTRACTIONS,
    },
  });
  return migrateState(data);
}

async function updateBadge(state) {
  try {
    const badge = computeBadgeState(state.tasks, Date.now(), state.activeFocus);
    await chrome.action.setBadgeText({ text: badge.text });
    await chrome.action.setBadgeBackgroundColor({ color: badge.color });
    await chrome.action.setTitle({ title: badge.title });
  } catch (err) {
    console.warn("TaskPulse badge update failed:", err);
  }
}

async function notify(id, title, message, buttons = []) {
  try {
    const payload = {
      type: "basic",
      iconUrl: "icons/icon128.png",
      title,
      message,
      priority: 2,
    };
    if (buttons.length > 0) {
      payload.buttons = buttons;
    }
    await chrome.notifications.create(id, payload);
  } catch (err) {
    console.warn("TaskPulse notification failed:", err);
  }
}

async function runMonitorTick() {
  try {
    const state = await getState();
    const now = Date.now();
    let changed = false;

    // 1. Check active focus timer completion
    if (state.activeFocus && state.activeFocus.endsAt <= now) {
      const durationSec = Math.max(60, Number(state.activeFocus.durationSec) || 1500);
      const mins = Math.round(durationSec / 60);
      const todayKey = localDateKey(now);
      const focusLog = { ...(state.focusLog || {}) };
      focusLog[todayKey] = (focusLog[todayKey] || 0) + durationSec;
      const finishedTitle = state.activeFocus.title || "Focus session";
      await chrome.storage.local.set({ activeFocus: null, focusLog });
      state.activeFocus = null;
      state.focusLog = focusLog;
      if (state.settings.notificationsEnabled) {
        await notify(
          `tp_focus_done_${now}`,
          "Focus session complete",
          `Completed ${mins}m focused on "${finishedTitle}".`
        );
      }
    }

    // 2. Check due-soon and overdue task alerts
    if (state.settings.notificationsEnabled) {
      const nextTasks = [];
      for (const t of state.tasks) {
        if (t.completed) {
          nextTasks.push(t);
          continue;
        }
        const status = classifyTaskStatus(t, now);
        if (status === "overdue" && !t.notifiedOverdue) {
          await notify(
            `${NOTIFICATION_PREFIX}over_${t.id}`,
            "Task Overdue — TaskPulse",
            `"${t.title}" is past its due time.`,
            [{ title: "Mark Done" }, { title: "Snooze 15m" }]
          );
          nextTasks.push({ ...t, notifiedOverdue: true, notifiedDueSoon: true });
          changed = true;
        } else if (status === "due_soon" && !t.notifiedDueSoon) {
          const minsLeft = Math.max(1, Math.ceil((new Date(t.dueAt).getTime() - now) / 60000));
          await notify(
            `${NOTIFICATION_PREFIX}soon_${t.id}`,
            `Due in ${minsLeft}m — TaskPulse`,
            `"${t.title}" is coming up soon.`,
            [{ title: "Mark Done" }, { title: "Snooze 15m" }]
          );
          nextTasks.push({ ...t, notifiedDueSoon: true });
          changed = true;
        } else {
          nextTasks.push(t);
        }
      }
      if (changed) {
        state.tasks = nextTasks;
        await chrome.storage.local.set({ tasks: nextTasks });
      }
    }

    await updateBadge(state);
  } catch (err) {
    console.warn("TaskPulse monitor tick error:", err);
  }
}

async function checkTabDrift(url) {
  try {
    if (!url || !/^https?:/i.test(url)) return;
    const state = await getState();
    const focus = state.activeFocus;
    if (!focus || focus.endsAt <= Date.now()) return;
    if (!state.settings.tabGuardEnabled) return;

    if (!isDistractionHost(url, state.settings.distractionSites)) return;

    const now = Date.now();
    if (now - lastDistractAlertAt < DISTRACT_COOLDOWN_MS) return;
    lastDistractAlertAt = now;

    const nextTasks = state.tasks.map((t) =>
      t.id === focus.taskId ? { ...t, distractions: (t.distractions || 0) + 1 } : t
    );
    await chrome.storage.local.set({ tasks: nextTasks });

    const minsLeft = Math.max(1, Math.ceil((focus.endsAt - now) / 60000));
    if (state.settings.notificationsEnabled) {
      await notify(
        `tp_drift_${now}`,
        "Focus Guard — Stay on Track",
        `Opened a distraction site while focusing on "${focus.title}" (${minsLeft}m left).`
      );
    }
  } catch (err) {
    console.warn("TaskPulse tab drift check error:", err);
  }
}

async function ensureAlarmAndMigrate() {
  try {
    const raw = await chrome.storage.local.get(null);
    const migrated = migrateState(raw);
    await chrome.storage.local.set(migrated);
    await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
    await runMonitorTick();
  } catch (err) {
    console.warn("TaskPulse init error:", err);
  }
}

chrome.runtime.onInstalled.addListener(() => {
  void ensureAlarmAndMigrate();
});

chrome.runtime.onStartup.addListener(() => {
  void ensureAlarmAndMigrate();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void runMonitorTick();
  }
});

chrome.storage.onChanged.addListener(() => {
  void getState().then(updateBadge).catch(() => {});
});

chrome.tabs.onActivated.addListener(async (activeInfo) => {
  try {
    const tab = await chrome.tabs.get(activeInfo.tabId);
    await checkTabDrift(tab.url);
  } catch {
    // Tab closed before lookup.
  }
});

chrome.tabs.onUpdated.addListener((_tabId, changeInfo, tab) => {
  if (changeInfo.url && tab.active) {
    void checkTabDrift(changeInfo.url);
  }
});

chrome.notifications.onButtonClicked.addListener(async (notifId, buttonIndex) => {
  try {
    if (!notifId.startsWith(NOTIFICATION_PREFIX)) return;
    const taskId = notifId.split("_").slice(3).join("_");
    const state = await getState();
    const now = Date.now();
    let nextTasks = state.tasks;

    if (buttonIndex === 0) {
      nextTasks = completeTaskWithRecurrence(state.tasks, taskId, now).tasks;
    } else {
      nextTasks = state.tasks.map((t) => (t.id === taskId ? snoozeTask(t, 15, now) : t));
    }

    await chrome.storage.local.set({ tasks: nextTasks });
    await chrome.notifications.clear(notifId);
    await updateBadge({ ...state, tasks: nextTasks });
  } catch (err) {
    console.warn("TaskPulse notification action error:", err);
  }
});
