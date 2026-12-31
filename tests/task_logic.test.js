import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_DISTRACTIONS,
  SCHEMA_VERSION,
  classifyTaskStatus,
  completeTaskWithRecurrence,
  computeBadgeState,
  computeDailyStats,
  computeNextOccurrence,
  extractHostname,
  filterTasks,
  isDistractionHost,
  localDateKey,
  migrateState,
  normalizeRecurrence,
  normalizeUrl,
  sanitizeTaskPatch,
  snoozeTask,
  sortTasks,
  validateImportPayload,
} from "../src/core/task_logic.js";

const NOW = new Date("2026-12-30T12:00:00Z").getTime(); // Wednesday
const MIN = 60 * 1000;

test("normalizeUrl and extractHostname handle valid and invalid inputs", () => {
  assert.equal(normalizeUrl("leetcode.com/problems/two-sum"), "https://leetcode.com/problems/two-sum");
  assert.equal(normalizeUrl("http://127.0.0.1:8000/app"), "http://127.0.0.1:8000/app");
  assert.equal(normalizeUrl("javascript:alert(1)"), "");
  assert.equal(normalizeUrl("data:text/html,<script>"), "");
  assert.equal(normalizeUrl(""), "");
  assert.equal(extractHostname("https://www.YouTube.com/watch?v=123"), "youtube.com");
});

test("classifyTaskStatus identifies overdue, due_soon, upcoming, pending, done", () => {
  assert.equal(classifyTaskStatus({ completed: true, dueAt: new Date(NOW - MIN).toISOString() }, NOW), "done");
  assert.equal(classifyTaskStatus({ completed: false, dueAt: null }, NOW), "pending");
  assert.equal(classifyTaskStatus({ completed: false, dueAt: new Date(NOW - 5 * MIN).toISOString() }, NOW), "overdue");
  assert.equal(classifyTaskStatus({ completed: false, dueAt: new Date(NOW + 10 * MIN).toISOString() }, NOW), "due_soon");
  assert.equal(classifyTaskStatus({ completed: false, dueAt: new Date(NOW + 60 * MIN).toISOString() }, NOW), "upcoming");
});

test("computeNextOccurrence advances daily, weekly, and weekdays skipping weekends", () => {
  assert.equal(normalizeRecurrence("invalid"), "none");
  assert.equal(computeNextOccurrence(new Date(NOW).toISOString(), "none", NOW), null);

  const daily = new Date(computeNextOccurrence("2026-12-30T12:00:00Z", "daily", NOW));
  assert.equal(daily.toISOString(), "2026-12-31T12:00:00.000Z");

  const weekly = new Date(computeNextOccurrence("2026-12-30T12:00:00Z", "weekly", NOW));
  assert.equal(weekly.toISOString(), "2027-01-06T12:00:00.000Z");

  // Friday -> Monday (skip Sat & Sun)
  const friday = new Date("2027-01-01T10:00:00Z").getTime();
  const nextWeekday = new Date(computeNextOccurrence("2027-01-01T10:00:00Z", "weekdays", friday));
  assert.equal(nextWeekday.getUTCDay(), 1); // Monday
  assert.equal(nextWeekday.toISOString().slice(0, 10), "2027-01-04");
});

test("completeTaskWithRecurrence spawns next occurrence and preserves completed item", () => {
  const initial = [
    {
      id: "r1",
      title: "Daily DSA",
      tag: "Study",
      priority: "high",
      recurrence: "daily",
      dueAt: new Date(NOW).toISOString(),
      completed: false,
      notifiedDueSoon: true,
      notifiedOverdue: true,
    },
  ];
  const { tasks, spawned } = completeTaskWithRecurrence(initial, "r1", NOW);
  assert.ok(spawned);
  assert.equal(tasks.length, 2);
  assert.equal(spawned.completed, false);
  assert.equal(spawned.notifiedDueSoon, false);
  assert.equal(spawned.notifiedOverdue, false);
  const doneOriginal = tasks.find((t) => t.id === "r1");
  assert.equal(doneOriginal.completed, true);
});

test("sanitizeTaskPatch validates title, priority, recurrence, url, and dueAt", () => {
  assert.throws(() => sanitizeTaskPatch({ title: "   " }));
  assert.throws(() => sanitizeTaskPatch({ dueAt: "not-a-date" }));
  const clean = sanitizeTaskPatch({
    title: "  Updated  ",
    priority: "bogus",
    recurrence: "WEEKLY",
    estMinutes: 999,
    url: "javascript:void(0)",
    dueAt: "2026-12-31T08:00:00Z",
  });
  assert.equal(clean.title, "Updated");
  assert.equal(clean.priority, "medium");
  assert.equal(clean.recurrence, "weekly");
  assert.equal(clean.estMinutes, 240);
  assert.equal(clean.url, "");
  assert.equal(clean.notifiedOverdue, false);
});

test("filterTasks filters by status, tag, and search query", () => {
  const tasks = [
    { id: "1", title: "Fix CI workflow", tag: "Coding", priority: "high", completed: false, dueAt: new Date(NOW - MIN).toISOString() },
    { id: "2", title: "Read OS chapter", tag: "Study", priority: "low", completed: false, dueAt: new Date(NOW + 90 * MIN).toISOString() },
    { id: "3", title: "Send invoice", tag: "Work", priority: "medium", completed: true, dueAt: null },
  ];
  assert.deepEqual(filterTasks(tasks, { status: "overdue" }, NOW).map((t) => t.id), ["1"]);
  assert.deepEqual(filterTasks(tasks, { tag: "study" }, NOW).map((t) => t.id), ["2"]);
  assert.deepEqual(filterTasks(tasks, { query: "workflow" }, NOW).map((t) => t.id), ["1"]);
  assert.deepEqual(filterTasks(tasks, { status: "done" }, NOW).map((t) => t.id), ["3"]);
});

test("computeBadgeState prioritizes active focus, then overdue, due_soon, pending, empty", () => {
  const empty = computeBadgeState([], NOW, null);
  assert.equal(empty.text, "");
  assert.equal(empty.color, "#1e8e3e");

  const tasks = [
    { completed: false, dueAt: new Date(NOW + 90 * MIN).toISOString() },
    { completed: false, dueAt: new Date(NOW + 5 * MIN).toISOString() },
  ];
  const soon = computeBadgeState(tasks, NOW, null);
  assert.equal(soon.text, "1");
  assert.equal(soon.color, "#e37400");

  tasks.push({ completed: false, dueAt: new Date(NOW - 2 * MIN).toISOString() });
  const over = computeBadgeState(tasks, NOW, null);
  assert.equal(over.text, "1");
  assert.equal(over.color, "#d93025");

  const focus = computeBadgeState(tasks, NOW, { title: "Graph DP", endsAt: NOW + 12 * MIN });
  assert.equal(focus.text, "12m");
  assert.equal(focus.color, "#1a73e8");
});

test("isDistractionHost matches exact domains and subdomains only", () => {
  assert.equal(isDistractionHost("https://m.youtube.com/shorts/abc", DEFAULT_DISTRACTIONS), true);
  assert.equal(isDistractionHost("https://instagram.com/explore", DEFAULT_DISTRACTIONS), true);
  assert.equal(isDistractionHost("https://notyoutube.com/", DEFAULT_DISTRACTIONS), false);
  assert.equal(isDistractionHost("https://github.com/ihariprasanth", DEFAULT_DISTRACTIONS), false);
});

test("sortTasks orders overdue before due_soon, upcoming, pending, done", () => {
  const ordered = sortTasks(
    [
      { id: "d", completed: true, priority: "high", dueAt: new Date(NOW - 20 * MIN).toISOString() },
      { id: "u", completed: false, priority: "high", dueAt: new Date(NOW + 120 * MIN).toISOString() },
      { id: "s", completed: false, priority: "low", dueAt: new Date(NOW + 5 * MIN).toISOString() },
      { id: "o", completed: false, priority: "low", dueAt: new Date(NOW - 10 * MIN).toISOString() },
    ],
    NOW
  );
  assert.deepEqual(
    ordered.map((t) => t.id),
    ["o", "s", "u", "d"]
  );
});

test("snoozeTask advances deadline and clears notification flags", () => {
  const task = {
    id: "t1",
    dueAt: new Date(NOW - 30 * MIN).toISOString(),
    notifiedDueSoon: true,
    notifiedOverdue: true,
  };
  const snoozed = snoozeTask(task, 15, NOW);
  assert.equal(snoozed.notifiedDueSoon, false);
  assert.equal(snoozed.notifiedOverdue, false);
  assert.equal(new Date(snoozed.dueAt).getTime(), NOW + 15 * MIN);
});

test("computeDailyStats calculates completion percentage, focus minutes, and streak", () => {
  const todayKey = localDateKey(NOW);
  const yesterday = NOW - 86400000;
  const twoDaysAgo = NOW - 2 * 86400000;
  const tasks = [
    { completed: true, completedAt: NOW, dueAt: null },
    { completed: true, completedAt: yesterday, dueAt: null },
    { completed: true, completedAt: twoDaysAgo, dueAt: null },
    { completed: false, dueAt: new Date(NOW - 10 * MIN).toISOString() },
  ];
  const stats = computeDailyStats(tasks, { [todayKey]: 1800 }, NOW);
  assert.equal(stats.total, 4);
  assert.equal(stats.completed, 3);
  assert.equal(stats.overdue, 1);
  assert.equal(stats.completionPct, 75);
  assert.equal(stats.todayFocusMin, 30);
  assert.equal(stats.streak, 3);
  assert.equal(stats.last7.length, 7);
});

test("migrateState upgrades legacy v1 state and validateImportPayload rejects bad payloads", () => {
  const migrated = migrateState({ tasks: [{ title: "Legacy task" }] });
  assert.equal(migrated.schemaVersion, SCHEMA_VERSION);
  assert.equal(migrated.tasks[0].recurrence, "none");
  assert.equal(migrated.settings.notificationsEnabled, true);

  assert.throws(() => validateImportPayload({}));
  const clean = validateImportPayload({
    tasks: [
      { title: "  Valid Task  ", priority: "urgent", recurrence: "daily", url: "javascript:bad()" },
      { title: "" },
    ],
    distractionSites: ["reddit.com", ""],
  });
  assert.equal(clean.tasks.length, 1);
  assert.equal(clean.tasks[0].title, "Valid Task");
  assert.equal(clean.tasks[0].priority, "medium");
  assert.equal(clean.tasks[0].recurrence, "daily");
  assert.equal(clean.tasks[0].url, "");
  assert.deepEqual(clean.distractionSites, ["reddit.com"]);
});
