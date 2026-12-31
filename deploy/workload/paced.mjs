// DEP-16 fixed windows use start times, never mix setup, warmup, rotations or probes into API latency.
import { setTimeout as sleep } from "node:timers/promises";
import { action, prepareDrafts } from "./mix.mjs";
import { rotate, TransientRead } from "./session.mjs";
import { check } from "./integrity.mjs";

export function stats(rows) {
  const ms = rows.map((r) => r.ms).sort((a, b) => a - b);
  const q = (f) => ms[Math.ceil(ms.length * f) - 1] ?? null;
  return { n: ms.length, p50: q(0.5), p95: q(0.95), p99: q(0.99), max: q(1) };
}

export function summarize(rows, activities, start, minutes) {
  const measured = (r) => r.start >= start && r.start < start + minutes * 60000;
  const api = rows.filter((r) => measured(r) && !r.auth);
  const refresh = rows.filter((r) => r.auth);
  const actions = activities.filter(measured);
  const successes = Array.from({ length: minutes }, () => new Set());
  for (const row of actions)
    if (!row.failed)
      successes[Math.floor((row.start - start) / 60000)].add(row.index);
  const activeEveryMinute = [...successes[0]].filter((index) =>
    successes.every((set) => set.has(index)),
  ).length;
  const errors = api.filter((r) => !r.ok).length;
  return {
    minutes,
    api: stats(api),
    rps: api.length / (minutes * 60),
    errors,
    errorPercent: api.length ? (100 * errors) / api.length : null,
    draft: stats(api.filter((r) => r.draft)),
    refresh: stats(refresh),
    refreshUsers: new Set(refresh.map((r) => r.index)).size,
    activities: stats(actions),
    activityErrors: actions.filter((a) => a.failed).length,
    teacherDashboard: stats(
      actions.filter((r) => r.index >= 48 && r.name === "dashboard"),
    ),
    activeEveryMinute,
    perMinute: successes.map((s) => s.size),
  };
}

// Start each wave ten minutes after setup, with 2.6 s between users.
// Absolute offsets avoid accumulating drift from activity durations.
export function renewal(origin, index, wave) {
  return origin + 600000 + index * 2600 + wave * 780000;
}

export async function paced({ actors, fixture, writes, mode, run, save }) {
  await prepareDrafts(actors, writes);
  const rows = [],
    activities = [];
  const minutes = mode === "compare" ? 5 : 60;
  const origin = performance.now(),
    start = origin + 90000,
    end = start + minutes * 60000;
  const startUtc = Math.round(performance.timeOrigin + start);
  check(
    actors.every((v) => origin - v.authTime < 60000),
    "Setup took too long",
  );
  console.log(JSON.stringify({ mode, startUtc, minutes }));
  try {
    await Promise.all(
      actors.map(async (vu) => {
        vu.record = (row) => rows.push(row);
        await sleep((vu.index * 30000) / 49);
        let step = 0,
          wave = 0;
        while (performance.now() < end) {
          if (performance.now() >= renewal(origin, vu.index, wave)) {
            await rotate(vu);
            wave++;
          }
          const begin = performance.now();
          if (begin >= end) break;
          let name,
            failed = false;
          try {
            ({ name } = await action(vu, step, fixture, writes));
            step++;
          } catch (e) {
            if (!(e instanceof TransientRead)) throw e;
            // Repeat this action after normal pacing, preserving dashboard and cursor dependencies.
            failed = true;
          }
          activities.push({
            index: vu.index,
            start: begin,
            ms: performance.now() - begin,
            name,
            failed,
          });
          const pacing = 3000 + ((vu.index * 997 + step * 1543) % 5001);
          await sleep(Math.min(pacing, Math.max(0, end - performance.now())));
        }
        delete vu.record;
      }),
    );
  } catch (e) {
    save("interrupted", {
      run,
      mode,
      startUtc,
      ...summarize(rows, activities, start, minutes),
    });
    throw e;
  }
  const report = {
    run,
    mode,
    complete: true,
    startUtc,
    endUtc: startUtc + minutes * 60000,
    ...summarize(rows, activities, start, minutes),
  };

  check(
    report.api.n &&
      report.draft.n &&
      report.teacherDashboard.n &&
      Number.isFinite(report.errorPercent) &&
      (mode === "compare" ||
        actors.every(
          (v) =>
            rows.filter((r) => r.auth && r.ok && r.index === v.index).length ===
            4,
        )),
    "Incomplete workload",
  );
  save("timing", report);
  console.log(JSON.stringify(report));
}
