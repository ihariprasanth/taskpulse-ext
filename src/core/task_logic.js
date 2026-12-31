/**
 * Pure, testable core logic for TaskPulse v1.1.0 (used by MV3 background
 * service worker, popup UI, GitHub Pages demo, and Node unit tests).
 */

export const SCHEMA_VERSION = 2;

export const DEFAULT_DISTRACTIONS = [
  "youtube.com",
  "instagram.com",
  "x.com",
  "twitter.com",
  "reddit.com",
  "facebook.com",
  "netflix.com",
];

export const RECURRENCE_OPTIONS = ["none", "daily", "weekdays", "weekly"];
export const PRIORITY_OPTIONS = ["high", "medium", "low"];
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

export function normalizeRecurrence(value) {
  const v = String(value || "none").trim().toLowerCase();
  return RECURRENCE_OPTIONS.includes(v) ? v : "none";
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

export function computeNextOccurrence(dueIso, recurrence, now = Date.now()) {
  const rule = normalizeRecurrence(recurrence);
  if (rule === "none") return null;

  const parsed = dueIso ? new Date(dueIso).getTime() : NaN;
  const baseMs = Number.isNaN(parsed) ? now : parsed;
  const next = new Date(Math.max(baseMs, now));

  if (rule === "daily") {
    next.setDate(next.getDate() + 1);
  } else if (rule === "weekly") {
    next.setDate(next.getDate() + 7);
  } else if (rule === "weekdays") {
    next.setDate(next.getDate() + 1);
    while (next.getDay() === 0 || next.getDay() === 6) {
      next.setDate(next.getDate() + 1);
    }
  }
  return next.toISOString();
}

export function sanitizeTaskPatch(patch = {}) {
  const out = {};
  if (patch.title !== undefined) {
    const title = String(patch.title || "").trim().slice(0, 140);
    if (!title) throw new Error("Task title cannot be empty.");
    out.title = title;
  }
  if (patch.tag !== undefined) {
    const tag = String(patch.tag || "Work").trim().slice(0, 24);
    out.tag = tag || "Work";
  }
  if (patch.priority !== undefined) {
    out.priority = PRIORITY_OPTIONS.includes(patch.priority) ? patch.priority : "medium";
  }
  if (patch.estMinutes !== undefined) {
    out.estMinutes = Math.max(5, Math.min(240, Math.round(Number(patch.estMinutes) || 25)));
  }
  if (patch.recurrence !== undefined) {
    out.recurrence = normalizeRecurrence(patch.recurrence);
  }
  if (patch.url !== undefined) {
    out.url = normalizeUrl(patch.url);
  }
  if (patch.dueAt !== undefined) {
    if (!patch.dueAt) {
      out.dueAt = null;
    } else {
      const ms = new Date(patch.dueAt).getTime();
      if (Number.isNaN(ms)) throw new Error("Invalid due date.");
      out.dueAt = new Date(ms).toISOString();
    }
    out.notifiedDueSoon = false;
    out.notifiedOverdue = false;
  }
  return out;
}

export function completeTaskWithRecurrence(tasks, taskId, now = Date.now()) {
  let spawned = null;
  const updated = (tasks || []).map((t) => {
    if (t.id !== taskId) return t;
    const willComplete = !t.completed;
    if (willComplete && normalizeRecurrence(t.recurrence) !== "none") {
      const nextDue = computeNextOccurrence(t.dueAt, t.recurrence, now);
      if (nextDue) {
        spawned = {
          ...t,
          id: createTaskId(now + 1),
          dueAt: nextDue,
          completed: false,
          createdAt: now,
          completedAt: null,
          distractions: 0,
          notifiedDueSoon: false,
          notifiedOverdue: false,
        };
      }
    }
    return {
      ...t,
      completed: willComplete,
      completedAt: willComplete ? now : null,
    };
  });
  return {
    tasks: spawned ? [spawned, ...updated] : updated,
    spawned,
  };
}

export function filterTasks(tasks, { status = "all", query = "", tag = "all" } = {}, now = Date.now()) {
  const q = String(query || "").trim().toLowerCase();
  const tagNorm = String(tag || "all").trim().toLowerCase();

  return sortTasks(tasks, now).filter((t) => {
    const st = classifyTaskStatus(t, now);
    if (status === "overdue" && st !== "overdue") return false;
    if (status === "due_soon" && st !== "due_soon") return false;
    if (status === "done" && st !== "done") return false;
    if (tagNorm !== "all" && String(t.tag || "Work").toLowerCase() !== tagNorm) return false;
    if (q) {
      const hay = `${t.title || ""} ${t.tag || ""} ${t.priority || ""} ${t.url || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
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
      color: "#1a73e8",
      title: `TaskPulse Focus: ${activeFocus.title || "Active task"} (${minsLeft}m left)`,
      pending,
      overdue,
      dueSoon,
    };
  }

  if (overdue > 0) {
    return {
      text: overdue > 99 ? "99+" : String(overdue),
      color: "#d93025",
      title: `TaskPulse: ${overdue} overdue, ${pending} pending`,
      pending,
      overdue,
      dueSoon,
    };
  }
  if (dueSoon > 0) {
    return {
      text: String(dueSoon),
      color: "#e37400",
      title: `TaskPulse: ${dueSoon} due soon, ${pending} pending`,
      pending,
      overdue,
      dueSoon,
    };
  }
  if (pending > 0) {
    return {
      text: pending > 99 ? "99+" : String(pending),
      color: "#1a73e8",
      title: `TaskPulse: ${pending} pending task(s)`,
      pending,
      overdue,
      dueSoon,
    };
  }
  return {
    text: "",
    color: "#1e8e3e",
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

export function migrateState(rawState = {}) {
  const safe = rawState && typeof rawState === "object" ? rawState : {};
  const tasks = Array.isArray(safe.tasks)
    ? safe.tasks
        .filter((t) => t && typeof t.title === "string" && t.title.trim())
        .map((t) => ({
          id: typeof t.id === "string" && t.id ? t.id : createTaskId(),
          title: t.title.trim().slice(0, 140),
          tag: typeof t.tag === "string" && t.tag.trim() ? t.tag.trim().slice(0, 24) : "Work",
          priority: PRIORITY_OPTIONS.includes(t.priority) ? t.priority : "medium",
          dueAt: typeof t.dueAt === "string" && t.dueAt ? t.dueAt : null,
          estMinutes: Math.max(5, Math.min(240, Math.round(Number(t.estMinutes) || 25))),
          recurrence: normalizeRecurrence(t.recurrence),
          url: normalizeUrl(t.url || ""),
          completed: Boolean(t.completed),
          createdAt: Number(t.createdAt) || Date.now(),
          completedAt: t.completed ? (Number(t.completedAt) || Date.now()) : null,
          distractions: Math.max(0, Number(t.distractions) || 0),
          notifiedDueSoon: Boolean(t.notifiedDueSoon),
          notifiedOverdue: Boolean(t.notifiedOverdue),
        }))
    : [];

  const settings = safe.settings && typeof safe.settings === "object" ? safe.settings : {};
  const distractionSites = Array.isArray(settings.distractionSites)
    ? settings.distractionSites.filter((s) => typeof s === "string" && s.trim()).map((s) => s.trim().toLowerCase())
    : [...DEFAULT_DISTRACTIONS];

  return {
    schemaVersion: SCHEMA_VERSION,
    tasks,
    activeFocus: safe.activeFocus && typeof safe.activeFocus === "object" ? safe.activeFocus : null,
    focusLog: safe.focusLog && typeof safe.focusLog === "object" ? safe.focusLog : {},
    settings: {
      notificationsEnabled: settings.notificationsEnabled !== false,
      tabGuardEnabled: settings.tabGuardEnabled !== false,
      distractionSites,
    },
  };
}

export function validateImportPayload(payload) {
  if (!payload || typeof payload !== "object" || !Array.isArray(payload.tasks)) {
    throw new Error("Invalid backup file: expected an object with a tasks array.");
  }
  const migrated = migrateState({
    tasks: payload.tasks,
    focusLog: payload.focusLog,
    settings: {
      distractionSites: Array.isArray(payload.distractionSites)
        ? payload.distractionSites
        : [...DEFAULT_DISTRACTIONS],
    },
  });
  return {
    tasks: migrated.tasks,
    focusLog: migrated.focusLog,
    distractionSites: migrated.settings.distractionSites,
  };
}
