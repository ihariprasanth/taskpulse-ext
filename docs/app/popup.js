import {
  DEFAULT_DISTRACTIONS,
  SCHEMA_VERSION,
  classifyTaskStatus,
  completeTaskWithRecurrence,
  computeDailyStats,
  createTaskId,
  filterTasks,
  localDateKey,
  migrateState,
  normalizeRecurrence,
  normalizeUrl,
  sanitizeTaskPatch,
  snoozeTask,
  validateImportPayload,
} from "./src/core/task_logic.js";

const IS_EXTENSION = typeof chrome !== "undefined" && Boolean(chrome.storage && chrome.storage.local);
const STORAGE_KEY = "taskpulse_web_state_v1";

function toLocalInputValue(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildSeedTasks() {
  const now = Date.now();
  const min = 60 * 1000;
  const hr = 60 * min;
  return [
    {
      id: "tp_seed_1",
      title: "Review PR feedback & push CI fix",
      tag: "Coding",
      priority: "high",
      dueAt: new Date(now - 20 * min).toISOString(),
      estMinutes: 25,
      recurrence: "none",
      url: "https://github.com/ihariprasanth/taskpulse-ext",
      completed: false,
      createdAt: now - 3 * hr,
      completedAt: null,
      distractions: 1,
      notifiedDueSoon: true,
      notifiedOverdue: true,
    },
    {
      id: "tp_seed_2",
      title: "Solve 2 Graph BFS/DFS LeetCode problems",
      tag: "Study",
      priority: "high",
      dueAt: new Date(now + 11 * min).toISOString(),
      estMinutes: 45,
      recurrence: "daily",
      url: "https://leetcode.com/problemset/",
      completed: false,
      createdAt: now - 2 * hr,
      completedAt: null,
      distractions: 0,
      notifiedDueSoon: false,
      notifiedOverdue: false,
    },
    {
      id: "tp_seed_3",
      title: "Draft Terraform IAM least-privilege policy",
      tag: "Work",
      priority: "medium",
      dueAt: new Date(now + 4 * hr).toISOString(),
      estMinutes: 30,
      recurrence: "weekdays",
      url: "",
      completed: false,
      createdAt: now - hr,
      completedAt: null,
      distractions: 0,
      notifiedDueSoon: false,
      notifiedOverdue: false,
    },
    {
      id: "tp_seed_4",
      title: "Push daily notes to Git",
      tag: "Personal",
      priority: "low",
      dueAt: new Date(now - hr).toISOString(),
      estMinutes: 10,
      recurrence: "none",
      url: "",
      completed: true,
      createdAt: now - 6 * hr,
      completedAt: now - 45 * min,
      distractions: 0,
      notifiedDueSoon: false,
      notifiedOverdue: false,
    },
  ];
}

const DEFAULT_STATE = () =>
  migrateState({
    schemaVersion: SCHEMA_VERSION,
    tasks: IS_EXTENSION ? [] : buildSeedTasks(),
    activeFocus: null,
    focusLog: IS_EXTENSION ? {} : { [localDateKey()]: 1500 },
    settings: {
      notificationsEnabled: true,
      tabGuardEnabled: true,
      distractionSites: [...DEFAULT_DISTRACTIONS],
    },
  });

function showError(msg) {
  const el = document.getElementById("errorBanner");
  if (!el) return;
  el.textContent = msg;
  el.hidden = false;
  setTimeout(() => {
    el.hidden = true;
  }, 4000);
}

let undoTimer = null;
let lastDeleted = null;

function showUndoToast(label, deletedTask, index) {
  lastDeleted = { task: deletedTask, index };
  const toast = document.getElementById("undoToast");
  document.getElementById("toastText").textContent = label;
  toast.hidden = false;
  if (undoTimer) clearTimeout(undoTimer);
  undoTimer = setTimeout(() => {
    toast.hidden = true;
    lastDeleted = null;
  }, 5000);
}

async function loadState() {
  if (IS_EXTENSION) {
    try {
      const raw = await chrome.storage.local.get(DEFAULT_STATE());
      return migrateState(raw);
    } catch (err) {
      showError("Could not read Chrome storage.");
      return DEFAULT_STATE();
    }
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = DEFAULT_STATE();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    return migrateState(JSON.parse(raw));
  } catch {
    return DEFAULT_STATE();
  }
}

async function saveState(patch) {
  const cur = await loadState();
  const next = migrateState({ ...cur, ...patch });
  if (IS_EXTENSION) {
    try {
      await chrome.storage.local.set(patch);
    } catch (err) {
      showError("Storage limit reached or write failed.");
      throw err;
    }
  } else {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      showError("Browser storage write failed.");
    }
  }
  return next;
}

let state = DEFAULT_STATE();
let activeFilter = "all";
let searchQuery = "";
let filterTag = "all";
let editingTaskId = null;
let tickTimer = null;

function esc(s) {
  return String(s)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatDueRelative(task, now = Date.now()) {
  if (task.completed) return "Completed";
  if (!task.dueAt) return "No due time";
  const diffMin = Math.round((new Date(task.dueAt).getTime() - now) / 60000);
  if (diffMin < 0) {
    const abs = Math.abs(diffMin);
    return abs >= 60 ? `Overdue ${Math.floor(abs / 60)}h ${abs % 60}m` : `Overdue ${abs}m`;
  }
  if (diffMin === 0) return "Due now";
  if (diffMin < 60) return `Due in ${diffMin}m`;
  if (diffMin < 24 * 60) return `Due in ${Math.floor(diffMin / 60)}h ${diffMin % 60}m`;
  return new Date(task.dueAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function renderFocusBanner() {
  const banner = document.getElementById("focusBanner");
  const statusEl = document.getElementById("monitorStatus");
  const focus = state.activeFocus;
  const now = Date.now();
  if (!focus || focus.endsAt <= now) {
    banner.hidden = true;
    statusEl.textContent = IS_EXTENSION ? "Monitoring live" : "Interactive preview";
    statusEl.style.color = "var(--muted)";
    return;
  }
  const remSec = Math.max(0, Math.floor((focus.endsAt - now) / 1000));
  const mm = String(Math.floor(remSec / 60)).padStart(2, "0");
  const ss = String(remSec % 60).padStart(2, "0");
  document.getElementById("focusTaskTitle").textContent = focus.title;
  document.getElementById("focusCountdown").textContent = `${mm}:${ss}`;
  banner.hidden = false;
  statusEl.textContent = `Focus ${mm}:${ss}`;
  statusEl.style.color = "var(--primary)";
}

function renderTasks() {
  const now = Date.now();
  const cntOver = state.tasks.filter((t) => classifyTaskStatus(t, now) === "overdue").length;
  const cntSoon = state.tasks.filter((t) => classifyTaskStatus(t, now) === "due_soon").length;
  const cntDone = state.tasks.filter((t) => t.completed).length;

  document.getElementById("cntAll").textContent = String(state.tasks.length);
  document.getElementById("cntOver").textContent = String(cntOver);
  document.getElementById("cntSoon").textContent = String(cntSoon);
  document.getElementById("cntDone").textContent = String(cntDone);

  const visible = filterTasks(
    state.tasks,
    { status: activeFilter, query: searchQuery, tag: filterTag },
    now
  );

  const list = document.getElementById("taskList");
  if (visible.length === 0) {
    list.innerHTML = `<div class="empty">No tasks match this filter. Add a task above or clear search.</div>`;
    return;
  }

  list.innerHTML = visible
    .map((t) => {
      if (editingTaskId === t.id) {
        const rec = normalizeRecurrence(t.recurrence);
        return `
          <article class="task-card">
            <form class="edit-form" data-edit-id="${esc(t.id)}">
              <input name="title" type="text" maxlength="140" value="${esc(t.title)}" required />
              <div class="edit-grid">
                <select name="tag">
                  ${["Coding", "Study", "Work", "Urgent", "Personal"].map((g) => `<option value="${g}" ${t.tag === g ? "selected" : ""}>${g}</option>`).join("")}
                </select>
                <select name="priority">
                  ${["high", "medium", "low"].map((p) => `<option value="${p}" ${t.priority === p ? "selected" : ""}>${p[0].toUpperCase() + p.slice(1)}</option>`).join("")}
                </select>
                <select name="recurrence">
                  <option value="none" ${rec === "none" ? "selected" : ""}>Once</option>
                  <option value="daily" ${rec === "daily" ? "selected" : ""}>Daily</option>
                  <option value="weekdays" ${rec === "weekdays" ? "selected" : ""}>Weekdays</option>
                  <option value="weekly" ${rec === "weekly" ? "selected" : ""}>Weekly</option>
                </select>
              </div>
              <div class="add-row-due">
                <input name="dueAt" type="datetime-local" value="${esc(toLocalInputValue(t.dueAt))}" />
                <input name="estMinutes" type="number" min="5" max="240" step="5" value="${Number(t.estMinutes) || 25}" />
              </div>
              <input name="url" type="text" value="${esc(t.url || "")}" placeholder="Optional link" />
              <div class="edit-actions">
                <button type="button" class="mini-btn" data-action="cancel-edit" data-id="${esc(t.id)}">Cancel</button>
                <button type="submit" class="btn-primary-sm">Save</button>
              </div>
            </form>
          </article>
        `;
      }

      const st = classifyTaskStatus(t, now);
      const dueBadgeClass =
        st === "overdue" ? "due-overdue" : st === "due_soon" ? "due-due_soon" : st === "upcoming" ? "due-upcoming" : "";
      const dueLabel = formatDueRelative(t, now);
      const rec = normalizeRecurrence(t.recurrence);
      const recurBadge = rec !== "none" ? `<span class="badge recur">↻ ${esc(rec)}</span>` : "";
      const driftBadge = (t.distractions || 0) > 0 ? `<span class="badge drift">${t.distractions} drift</span>` : "";
      const linkBtn = t.url
        ? `<a class="mini-btn" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer">Open ↗</a>`
        : "";
      const focusBtn = !t.completed
        ? `<button type="button" class="mini-btn focus" data-action="focus" data-id="${esc(t.id)}">Focus ${t.estMinutes || 25}m</button>`
        : "";
      const snoozeBtn = !t.completed
        ? `<button type="button" class="mini-btn" data-action="snooze" data-id="${esc(t.id)}">+15m</button>`
        : "";
      return `
        <article class="task-card status-${st}">
          <div class="task-top">
            <input type="checkbox" class="task-check" data-action="toggle" data-id="${esc(t.id)}" ${t.completed ? "checked" : ""} aria-label="Mark task complete" />
            <div class="task-body">
              <div class="task-title">${esc(t.title)}</div>
              <div class="task-meta">
                <span class="badge">${esc(t.tag || "Work")}</span>
                <span class="badge prio-${esc(t.priority)}">${esc(t.priority)}</span>
                <span class="badge ${dueBadgeClass}">${esc(dueLabel)}</span>
                ${recurBadge}
                ${driftBadge}
              </div>
            </div>
          </div>
          <div class="task-actions">
            ${focusBtn}
            ${snoozeBtn}
            <button type="button" class="mini-btn" data-action="edit" data-id="${esc(t.id)}">Edit</button>
            ${linkBtn}
            <button type="button" class="mini-btn del" data-action="delete" data-id="${esc(t.id)}">Delete</button>
          </div>
        </article>
      `;
    })
    .join("");
}

function renderStats() {
  const stats = computeDailyStats(state.tasks, state.focusLog, Date.now());
  document.getElementById("statPct").textContent = `${stats.completionPct}%`;
  document.getElementById("statStreak").textContent = `${stats.streak}d`;
  document.getElementById("statFocusMin").textContent = `${stats.todayFocusMin}m`;
  document.getElementById("statOverdue").textContent = String(stats.overdue);
  document.getElementById("statDone").textContent = String(stats.completed);

  const circumference = 2 * Math.PI * 36;
  const ring = document.getElementById("ringFill");
  ring.style.strokeDasharray = String(circumference);
  ring.style.strokeDashoffset = String(circumference * (1 - stats.completionPct / 100));

  const maxCount = Math.max(1, ...stats.last7.map((d) => d.count));
  document.getElementById("weekBars").innerHTML = stats.last7
    .map((d) => {
      const pct = d.count === 0 ? 5 : Math.max(14, Math.round((d.count / maxCount) * 100));
      return `
        <div class="bar-col" title="${d.key}: ${d.count} task(s), ${d.focusMin}m focus">
          <span class="bar-cnt">${d.count || ""}</span>
          <div class="bar-fill" style="height:${pct}%"></div>
          <span class="bar-lbl">${esc(d.label)}</span>
        </div>
      `;
    })
    .join("");

  document.getElementById("webDemoHint").hidden = IS_EXTENSION;
}

function renderGuard() {
  const settings = state.settings || {};
  document.getElementById("optNotif").checked = settings.notificationsEnabled !== false;
  document.getElementById("optTabGuard").checked = settings.tabGuardEnabled !== false;
  document.getElementById("distractList").value = (settings.distractionSites || DEFAULT_DISTRACTIONS).join("\n");
}

function renderAll() {
  renderFocusBanner();
  renderTasks();
  renderStats();
  renderGuard();
}

function switchView(view) {
  document.querySelectorAll(".tab").forEach((btn) => {
    const active = btn.dataset.view === view;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });
  document.querySelectorAll(".view").forEach((el) => {
    const active = el.id === `view-${view}`;
    el.classList.toggle("active", active);
    el.hidden = !active;
  });
  if (view === "stats") renderStats();
  if (view === "guard") renderGuard();
}

async function init() {
  state = await loadState();
  renderAll();

  const dueInput = document.getElementById("taskDue");
  if (dueInput) {
    dueInput.value = toLocalInputValue(new Date(Date.now() + 60 * 60 * 1000).toISOString());
  }

  document.querySelectorAll(".tab").forEach((btn) => {
    btn.addEventListener("click", () => switchView(btn.dataset.view));
  });

  document.querySelectorAll(".chip").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeFilter = btn.dataset.filter;
      document.querySelectorAll(".chip").forEach((b) => b.classList.toggle("active", b === btn));
      renderTasks();
    });
  });

  document.getElementById("taskSearch").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    renderTasks();
  });

  document.getElementById("filterTag").addEventListener("change", (e) => {
    filterTag = e.target.value;
    renderTasks();
  });

  document.getElementById("addTaskForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const title = document.getElementById("taskTitle").value.trim();
    if (!title) return;
    const dueRaw = document.getElementById("taskDue").value;
    const newTask = {
      id: createTaskId(),
      title,
      tag: document.getElementById("taskTag").value,
      priority: document.getElementById("taskPriority").value,
      recurrence: normalizeRecurrence(document.getElementById("taskRecurrence").value),
      estMinutes: Math.max(5, Math.min(240, Number(document.getElementById("taskEst").value) || 25)),
      dueAt: dueRaw ? new Date(dueRaw).toISOString() : null,
      url: normalizeUrl(document.getElementById("taskUrl").value),
      completed: false,
      createdAt: Date.now(),
      completedAt: null,
      distractions: 0,
      notifiedDueSoon: false,
      notifiedOverdue: false,
    };
    state = await saveState({ tasks: [newTask, ...state.tasks] });
    document.getElementById("taskTitle").value = "";
    document.getElementById("taskUrl").value = "";
    renderAll();
  });

  const taskListEl = document.getElementById("taskList");
  taskListEl.addEventListener("submit", async (e) => {
    const form = e.target.closest("form[data-edit-id]");
    if (!form) return;
    e.preventDefault();
    const id = form.dataset.editId;
    try {
      const fd = new FormData(form);
      const dueRaw = String(fd.get("dueAt") || "").trim();
      const cleanPatch = sanitizeTaskPatch({
        title: fd.get("title"),
        tag: fd.get("tag"),
        priority: fd.get("priority"),
        recurrence: fd.get("recurrence"),
        estMinutes: fd.get("estMinutes"),
        dueAt: dueRaw ? new Date(dueRaw).toISOString() : null,
        url: fd.get("url"),
      });
      const tasks = state.tasks.map((t) => (t.id === id ? { ...t, ...cleanPatch } : t));
      state = await saveState({ tasks });
      editingTaskId = null;
      renderAll();
    } catch (err) {
      showError(err.message || "Invalid task details.");
    }
  });

  taskListEl.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    const action = btn.dataset.action;
    const id = btn.dataset.id;
    const now = Date.now();

    if (action === "toggle") {
      const { tasks, spawned } = completeTaskWithRecurrence(state.tasks, id, now);
      const patch = { tasks };
      if (state.activeFocus && state.activeFocus.taskId === id) {
        patch.activeFocus = null;
      }
      state = await saveState(patch);
      renderAll();
      if (spawned) {
        const toast = document.getElementById("undoToast");
        document.getElementById("toastText").textContent = `Scheduled next ${spawned.recurrence} task`;
        document.getElementById("btnUndo").hidden = true;
        toast.hidden = false;
        setTimeout(() => {
          toast.hidden = true;
          document.getElementById("btnUndo").hidden = false;
        }, 2800);
      }
    } else if (action === "edit") {
      editingTaskId = id;
      renderTasks();
    } else if (action === "cancel-edit") {
      editingTaskId = null;
      renderTasks();
    } else if (action === "delete") {
      const idx = state.tasks.findIndex((t) => t.id === id);
      if (idx === -1) return;
      const removed = state.tasks[idx];
      const tasks = state.tasks.filter((t) => t.id !== id);
      const patch = { tasks };
      if (state.activeFocus && state.activeFocus.taskId === id) patch.activeFocus = null;
      state = await saveState(patch);
      document.getElementById("btnUndo").hidden = false;
      showUndoToast(`Deleted "${removed.title.slice(0, 26)}"`, removed, idx);
      renderAll();
    } else if (action === "snooze") {
      const tasks = state.tasks.map((t) => (t.id === id ? snoozeTask(t, 15, now) : t));
      state = await saveState({ tasks });
      renderAll();
    } else if (action === "focus") {
      const task = state.tasks.find((t) => t.id === id);
      if (!task) return;
      const durationSec = (task.estMinutes || 25) * 60;
      const activeFocus = {
        taskId: task.id,
        title: task.title,
        durationSec,
        startedAt: now,
        endsAt: now + durationSec * 1000,
      };
      state = await saveState({ activeFocus });
      renderAll();
    }
  });

  document.getElementById("btnUndo").addEventListener("click", async () => {
    if (!lastDeleted) return;
    const restored = [...state.tasks];
    restored.splice(Math.min(lastDeleted.index, restored.length), 0, lastDeleted.task);
    lastDeleted = null;
    if (undoTimer) clearTimeout(undoTimer);
    document.getElementById("undoToast").hidden = true;
    state = await saveState({ tasks: restored });
    renderAll();
  });

  document.getElementById("btnStopFocus").addEventListener("click", async () => {
    if (!state.activeFocus) return;
    const elapsedSec = Math.max(0, Math.round((Date.now() - state.activeFocus.startedAt) / 1000));
    const todayKey = localDateKey();
    const focusLog = { ...(state.focusLog || {}) };
    if (elapsedSec >= 30) {
      focusLog[todayKey] = (focusLog[todayKey] || 0) + elapsedSec;
    }
    state = await saveState({ activeFocus: null, focusLog });
    renderAll();
  });

  document.getElementById("btnFinishFocus").addEventListener("click", async () => {
    if (!state.activeFocus) return;
    const f = state.activeFocus;
    const elapsedSec = Math.max(60, Math.round((Date.now() - f.startedAt) / 1000));
    const todayKey = localDateKey();
    const focusLog = { ...(state.focusLog || {}) };
    focusLog[todayKey] = (focusLog[todayKey] || 0) + elapsedSec;
    const { tasks } = completeTaskWithRecurrence(state.tasks, f.taskId, Date.now());
    state = await saveState({ activeFocus: null, focusLog, tasks });
    renderAll();
  });

  document.getElementById("btnSaveGuard").addEventListener("click", async () => {
    const sites = document
      .getElementById("distractList")
      .value.split(/\r?\n/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const settings = {
      notificationsEnabled: document.getElementById("optNotif").checked,
      tabGuardEnabled: document.getElementById("optTabGuard").checked,
      distractionSites: sites,
    };
    state = await saveState({ settings });
    const msg = document.getElementById("guardSavedMsg");
    msg.textContent = "Saved";
    setTimeout(() => {
      msg.textContent = "";
    }, 1800);
  });

  document.getElementById("btnExport").addEventListener("click", () => {
    const payload = {
      schemaVersion: SCHEMA_VERSION,
      exportedAt: new Date().toISOString(),
      tasks: state.tasks,
      focusLog: state.focusLog,
      distractionSites: state.settings.distractionSites || DEFAULT_DISTRACTIONS,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `taskpulse-backup-${localDateKey()}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  document.getElementById("inputImport").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      const clean = validateImportPayload(parsed);
      state = await saveState({
        tasks: clean.tasks,
        focusLog: clean.focusLog,
        settings: { ...state.settings, distractionSites: clean.distractionSites },
      });
      renderAll();
    } catch (err) {
      showError(err.message || "Could not import backup JSON.");
    } finally {
      e.target.value = "";
    }
  });

  document.getElementById("btnClearDone").addEventListener("click", async () => {
    const tasks = state.tasks.filter((t) => !t.completed);
    state = await saveState({ tasks });
    renderAll();
  });

  if (tickTimer) clearInterval(tickTimer);
  tickTimer = setInterval(async () => {
    if (state.activeFocus && state.activeFocus.endsAt <= Date.now() && !IS_EXTENSION) {
      const f = state.activeFocus;
      const todayKey = localDateKey();
      const focusLog = { ...(state.focusLog || {}) };
      focusLog[todayKey] = (focusLog[todayKey] || 0) + (f.durationSec || 1500);
      state = await saveState({ activeFocus: null, focusLog });
      renderAll();
      return;
    }
    renderFocusBanner();
  }, 1000);

  if (IS_EXTENSION && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener(async () => {
      state = await loadState();
      renderAll();
    });
  }
}

void init();
