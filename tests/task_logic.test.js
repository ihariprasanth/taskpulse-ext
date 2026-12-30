import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_DISTRACTIONS,
  classifyTaskStatus,
  computeBadgeState,
  computeDailyStats,
  extractHostname,
  isDistractionHost,
  localDateKey,
  normalizeUrl,
  snoozeTask,
  sortTasks,
  validateImportPayload,
} from "../src/core/task_logic.js";

const NOW = new Date("2026-12-30T12:00:00Z").getTime();
const MIN = 60 * 1000;

test("normalizeUrl and extractHostname handle valid and invalid inputs", () => {
  assert.equal(normalizeUrl("leetcode.com/problems/two-sum"), "https://leetcode.com/problems/two-sum");
  assert.equal(normalizeUrl("http://127.0.0.1:8000/app"), "http://127.0.0.1:8000/app");
  assert.equal(normalizeUrl("javascript:alert(1)"), "");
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

test("computeBadgeState prioritizes active focus, then overdue, due_soon, pending, empty", () => {
  const empty = computeBadgeState([], NOW, null);
  assert.equal(empty.text, "");
  assert.equal(empty.color, "#10b981");

  const tasks = [
    { completed: false, dueAt: new Date(NOW + 90 * MIN).toISOString() },
    { completed: false, dueAt: new Date(NOW + 5 * MIN).toISOString() },
  ];
  const soon = computeBadgeState(tasks, NOW, null);
  assert.equal(soon.text, "1");
  assert.equal(soon.color, "#f59e0b");

  tasks.push({ completed: false, dueAt: new Date(NOW - 2 * MIN).toISOString() });
  const over = computeBadgeState(tasks, NOW, null);
  assert.equal(over.text, "1");
  assert.equal(over.color, "#ef4444");

  const focus = computeBadgeState(tasks, NOW, { title: "Graph DP", endsAt: NOW + 12 * MIN });
  assert.equal(focus.text, "12m");
  assert.equal(focus.color, "#0ea5e9");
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

test("validateImportPayload sanitizes tasks and rejects invalid objects", () => {
  assert.throws(() => validateImportPayload({}));
  const clean = validateImportPayload({
    tasks: [
      { title: "  Valid Task  ", priority: "urgent", url: "javascript:bad()" },
      { title: "" },
    ],
    distractionSites: ["reddit.com", ""],
  });
  assert.equal(clean.tasks.length, 1);
  assert.equal(clean.tasks[0].title, "Valid Task");
  assert.equal(clean.tasks[0].priority, "medium");
  assert.equal(clean.tasks[0].url, "");
  assert.deepEqual(clean.distractionSites, ["reddit.com"]);
});
