/**
 * TaskPulse Manifest V3 Background Service Worker.
 * Runs real-time due/overdue checks, badge updates, interactive desktop
 * notifications (Done / Snooze 15m), focus timer completion, and optional
 * active-tab distraction alerts strictly on-device.
 */

import {
  DEFAULT_DISTRACTIONS,
  classifyTaskStatus,
  computeBadgeState,
  isDistractionHost,
  localDateKey,
  snoozeTask,
} from "./src/core/task_logic.js";

const ALARM_NAME = "taskpulse_monitor";
const NOTIFICATION_PREFIX = "tp_task_";
const DISTRACT_COOLDOWN_MS = 2 * 60 * 1000;
let lastDistractAlertAt = 0;

async function getState() {
  const data = await chrome.storage.local.get({
    tasks: [],
    activeFocus: null,
    focusLog: {},
    settings: {
      notificationsEnabled: true,
      tabGuardEnabled: true,
      distractionSites: DEFAULT_DISTRACTIONS,
    },
  });
  return data;
}

async function updateBadge(state) {
  const badge = computeBadgeState(state.tasks, Date.now(), state.activeFocus);
  await chrome.action.setBadgeText({ text: badge.text });
  await chrome.action.setBadgeBackgroundColor({ color: badge.color });
  await chrome.action.setTitle({ title: badge.title });
}

async function notify(id, title, message, buttons = []) {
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
}

async function runMonitorTick() {
  const state = await getState();
  const now = Date.now();
  let changed = false;

  // 1. Check active focus timer completion
  if (state.activeFocus && state.activeFocus.endsAt <= now) {
    const mins = Math.round((state.activeFocus.durationSec || 1500) / 60);
    const todayKey = localDateKey(now);
    const focusLog = { ...(state.focusLog || {}) };
    focusLog[todayKey] = (focusLog[todayKey] || 0) + (state.activeFocus.durationSec || 1500);
    const finishedTitle = state.activeFocus.title || "Focus session";
    await chrome.storage.local.set({ activeFocus: null, focusLog });
    state.activeFocus = null;
    state.focusLog = focusLog;
    if (state.settings?.notificationsEnabled !== false) {
      await notify(
        `tp_focus_done_${now}`,
        "Focus session complete!",
        `Completed ${mins}m focused on "${finishedTitle}". Take a short break or mark it done.`
      );
    }
  }

  // 2. Check due-soon and overdue task alerts
  if (state.settings?.notificationsEnabled !== false) {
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
}

async function checkTabDrift(url) {
  if (!url || !/^https?:/i.test(url)) return;
  const state = await getState();
  const focus = state.activeFocus;
  if (!focus || focus.endsAt <= Date.now()) return;
  if (state.settings?.tabGuardEnabled === false) return;

  const list = state.settings?.distractionSites || DEFAULT_DISTRACTIONS;
  if (!isDistractionHost(url, list)) return;

  const now = Date.now();
  if (now - lastDistractAlertAt < DISTRACT_COOLDOWN_MS) return;
  lastDistractAlertAt = now;

  // Increment distraction counter on the focused task honestly
  const nextTasks = state.tasks.map((t) =>
    t.id === focus.taskId ? { ...t, distractions: (t.distractions || 0) + 1 } : t
  );
  await chrome.storage.local.set({ tasks: nextTasks });

  const minsLeft = Math.max(1, Math.ceil((focus.endsAt - now) / 60000));
  if (state.settings?.notificationsEnabled !== false) {
    await notify(
      `tp_drift_${now}`,
      "Focus Guard — Stay on Track",
      `You opened a distraction site while focusing on "${focus.title}" (${minsLeft}m remaining).`
    );
  }
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  await runMonitorTick();
});

chrome.runtime.onStartup.addListener(async () => {
  await chrome.alarms.create(ALARM_NAME, { periodInMinutes: 1 });
  await runMonitorTick();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    void runMonitorTick();
  }
});

chrome.storage.onChanged.addListener(() => {
  void getState().then(updateBadge);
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
  if (!notifId.startsWith(NOTIFICATION_PREFIX)) return;
  const parts = notifId.split("_");
  const taskId = parts.slice(3).join("_");
  const state = await getState();
  const now = Date.now();

  const nextTasks = state.tasks.map((t) => {
    if (t.id !== taskId) return t;
    if (buttonIndex === 0) {
      return { ...t, completed: true, completedAt: now };
    }
    return snoozeTask(t, 15, now);
  });

  await chrome.storage.local.set({ tasks: nextTasks });
  await chrome.notifications.clear(notifId);
  await updateBadge({ ...state, tasks: nextTasks });
});
