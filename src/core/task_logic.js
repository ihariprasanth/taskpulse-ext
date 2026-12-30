/**
 * Pure, testable core logic for TaskPulse (used by background service worker,
 * popup UI, standalone GitHub Pages demo, and Node unit tests).
 */

export const DEFAULT_DISTRACTIONS = [
  "youtube.com",
  "instagram.com",
  "x.com",
  "twitter.com",
  "reddit.com",
  "facebook.com",
  "netflix.com",
];

export const DUE_SOON_MS = 15 * 60 * 1000;

export function createTaskId(now = Date.now()) {
  const rand = Math.random().toString(36).slice(2, 7);
  return `tp_${now.toString(36)}_${rand}`;
}

export function normalizeUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  try {
    const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withScheme);
    if (u.protocol !== "http:" && u.protocol !== "https:") return "";
    return u.toString();
  } catch {
    return "";
  }
}

export function extractHostname(rawUrl) {
  const s = String(rawUrl || "").trim();
  if (!s) return "";
  try {
    const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
    return new URL(withScheme).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function classifyTaskStatus(task, now = Date.now()) {
  if (!task || task.completed) return "done";
  if (!task.dueAt) return "pending";
  const dueMs = new Date(task.dueAt).getTime();
  if (Number.isNaN(dueMs)) return "pending";
  if (dueMs < now) return "overdue";
  if (dueMs - now <= DUE_SOON_MS) return "due_soon";
  return "upcoming";
}

export function computeBadgeState(tasks, now = Date.now(), activeFocus = null) {
  let pending = 0;
  let overdue = 0;
  let dueSoon = 0;

  for (const t of tasks || []) {
    if (t.completed) continue;
    pending += 1;
    const st = classifyTaskStatus(t, now);
    if (st === "overdue") overdue += 1;
    else if (st === "due_soon") dueSoon += 1;
  }

  if (activeFocus && activeFocus.endsAt && activeFocus.endsAt > now) {
    const minsLeft = Math.max(1, Math.ceil((activeFocus.endsAt - now) / 60000));
    return {
      text: `${minsLeft}m`,
      color: "#0ea5e9",
      title: `TaskPulse Focus: ${activeFocus.title || "Active task"} (${minsLeft}m left)`,
      pending,
      overdue,
      dueSoon,
    };
  }

  if (overdue > 0) {
    return {
      text: overdue > 99 ? "99+" : String(overdue),
      color: "#ef4444",
      title: `TaskPulse: ${overdue} overdue, ${pending} pending`,
      pending,
      overdue,
      dueSoon,
    };
  }
  if (dueSoon > 0) {
    return {
      text: String(dueSoon),
      color: "#f59e0b",
      title: `TaskPulse: ${dueSoon} due soon, ${pending} pending`,
      pending,
      overdue,
      dueSoon,
    };
  }
  if (pending > 0) {
    return {
      text: pending > 99 ? "99+" : String(pending),
      color: "#6366f1",
      title: `TaskPulse: ${pending} pending task(s)`,
      pending,
      overdue,
      dueSoon,
    };
  }
  return {
    text: "",
    color: "#10b981",
    title: "TaskPulse: All tasks complete!",
    pending: 0,
    overdue: 0,
    dueSoon: 0,
  };
}

export function isDistractionHost(url, distractionList = DEFAULT_DISTRACTIONS) {
  const host = extractHostname(url);
  if (!host) return false;
  return (distractionList || []).some((entry) => {
    const target = extractHostname(entry) || String(entry).trim().toLowerCase().replace(/^www\./, "");
    if (!target) return false;
    return host === target || host.endsWith(`.${target}`);
  });
}

export function sortTasks(tasks, now = Date.now()) {
  const priorityRank = { high: 0, medium: 1, low: 2 };
  const statusRank = { overdue: 0, due_soon: 1, upcoming: 2, pending: 3, done: 4 };
  return [...(tasks || [])].sort((a, b) => {
    const sa = statusRank[classifyTaskStatus(a, now)] ?? 3;
    const sb = statusRank[classifyTaskStatus(b, now)] ?? 3;
    if (sa !== sb) return sa - sb;
    const pa = priorityRank[a.priority] ?? 1;
    const pb = priorityRank[b.priority] ?? 1;
    if (pa !== pb) return pa - pb;
    const da = a.dueAt ? new Date(a.dueAt).getTime() : Infinity;
    const db = b.dueAt ? new Date(b.dueAt).getTime() : Infinity;
    if (da !== db) return da - db;
    return (b.createdAt || 0) - (a.createdAt || 0);
  });
}

export function snoozeTask(task, minutes = 15, now = Date.now()) {
  const base = task.dueAt ? Math.max(now, new Date(task.dueAt).getTime()) : now;
  const nextDue = new Date(base + minutes * 60 * 1000).toISOString();
  return {
    ...task,
    dueAt: nextDue,
    notifiedDueSoon: false,
    notifiedOverdue: false,
  };
}

export function localDateKey(ms = Date.now()) {
  const d = new Date(ms);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function computeDailyStats(tasks, focusLog = {}, now = Date.now()) {
  const total = (tasks || []).length;
  const completed = (tasks || []).filter((t) => t.completed).length;
  const overdue = (tasks || []).filter((t) => classifyTaskStatus(t, now) === "overdue").length;
  const dueSoon = (tasks || []).filter((t) => classifyTaskStatus(t, now) === "due_soon").length;
  const completionPct = total === 0 ? 0 : Math.round((completed / total) * 100);

  // Build 7-day completion counts + current streak
  const completedByDay = {};
  for (const t of tasks || []) {
    if (t.completed && t.completedAt) {
      const key = localDateKey(t.completedAt);
      completedByDay[key] = (completedByDay[key] || 0) + 1;
    }
  }

  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(now - i * 86400000);
    const key = localDateKey(dt.getTime());
    last7.push({
      key,
      label: dt.toLocaleDateString(undefined, { weekday: "short" }),
      count: completedByDay[key] || 0,
      focusMin: Math.round((focusLog[key] || 0) / 60),
    });
  }

  let streak = 0;
  for (let i = 0; i < 365; i++) {
    const key = localDateKey(now - i * 86400000);
    if ((completedByDay[key] || 0) > 0) {
      streak += 1;
    } else if (i === 0) {
      // Allow today to be in progress without breaking yesterday's streak.
      continue;
    } else {
      break;
    }
  }

  const todayKey = localDateKey(now);
  return {
    total,
    completed,
    pending: total - completed,
    overdue,
    dueSoon,
    completionPct,
    todayFocusMin: Math.round((focusLog[todayKey] || 0) / 60),
    streak,
    last7,
  };
}

export function validateImportPayload(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.tasks)) {
    throw new Error("Invalid backup file: expected an object with a tasks array.");
  }
  const cleanTasks = payload.tasks
    .filter((t) => t && typeof t.title === "string" && t.title.trim().length > 0)
    .map((t) => ({
      id: typeof t.id === "string" && t.id ? t.id : createTaskId(),
      title: t.title.trim().slice(0, 140),
      tag: typeof t.tag === "string" && t.tag.trim() ? t.tag.trim().slice(0, 24) : "Work",
      priority: ["high", "medium", "low"].includes(t.priority) ? t.priority : "medium",
      dueAt: typeof t.dueAt === "string" && t.dueAt ? t.dueAt : null,
      estMinutes: Math.max(5, Math.min(240, Number(t.estMinutes) || 25)),
      url: normalizeUrl(t.url || ""),
      completed: Boolean(t.completed),
      createdAt: Number(t.createdAt) || Date.now(),
      completedAt: t.completed ? (Number(t.completedAt) || Date.now()) : null,
      distractions: Math.max(0, Number(t.distractions) || 0),
      notifiedDueSoon: Boolean(t.notifiedDueSoon),
      notifiedOverdue: Boolean(t.notifiedOverdue),
    }));
  const cleanFocus = payload.focusLog && typeof payload.focusLog === "object" ? payload.focusLog : {};
  const cleanDistractions = Array.isArray(payload.distractionSites)
    ? payload.distractionSites.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim().toLowerCase())
    : [...DEFAULT_DISTRACTIONS];
  return {
    tasks: cleanTasks,
    focusLog: cleanFocus,
    distractionSites: cleanDistractions,
  };
}
