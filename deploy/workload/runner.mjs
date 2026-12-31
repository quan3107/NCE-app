// DEP-16 standalone external runner. Copy only private synthetic inputs.
import { lstatSync, realpathSync, readFileSync, writeFileSync } from "node:fs";
import { check } from "./integrity.mjs";
import {
  originFor,
  login,
  rotate,
  isolation,
  identity,
  request,
} from "./session.mjs";

async function main() {
  const env = process.env,
    dir = env.X07_EVIDENCE_DIR;
  const origin = originFor(env.X07_ORIGIN, env.X07_APPROVED_ORIGIN);
  check(
    !env.DIRECT_URL &&
      !env.DATABASE_URL &&
      !env.JOB_DATABASE_URL &&
      realpathSync(dir) === dir,
    "Runner environment",
  );
  const privatePath = (path, directory = false) => {
    const stat = lstatSync(path);
    check(
      stat.uid === process.getuid() &&
        !(stat.mode & 0o077) &&
        (directory ? stat.isDirectory() : stat.isFile()),
      "Private inputs required",
    );
    return path;
  };
  privatePath(dir, true);
  const read = (name) =>
    JSON.parse(readFileSync(privatePath(dir + "/" + name + ".json"), "utf8"));
  const save = (name, value) =>
    writeFileSync(dir + "/" + name + ".json", JSON.stringify(value), {
      mode: 0o600,
      flag: "wx",
    });
  const { run, mode, deadline } = read("run"),
    fixture = read("fixture"),
    users = read("actors");
  check(
    run &&
      ["session", "compare", "soak", "shared", "burst"].includes(mode) &&
      (mode !== "shared" || env.X07_SHARED === "isolated-synthetic-address") &&
      users.length === 50 &&
      new Set(users.map((u) => u.id)).size === 50 &&
      new Set(users.map((u) => u.password)).size === 50 &&
      new Set(users.map((u) => u.email)).size === 50,
    "Unexpected workload",
  );
  const issued = new Set();
  const actors = users.map((user, index) => {
    const reference = fixture.users[index < 48 ? index : index + 52];
    check(
      user.role === (index < 48 ? "student" : "teacher") &&
        user.id === reference.id &&
        user.email === reference.email &&
        user.email.endsWith("@x07.example.test") &&
        /^[a-f0-9]{48}$/.test(user.password),
      "Unexpected account",
    );
    return { index, user, origin, issued };
  });
  let files, storage;
  if (mode === "burst") {
    check(
      env.X07_BURST === "isolated-transfer-window" &&
        env.X07_STORAGE_BUCKET &&
        Date.parse(deadline) > Date.now() &&
        Date.parse(deadline) < Date.now() + 300000,
      "Missing transfer window",
    );
    storage = originFor(env.X07_STORAGE_ORIGIN, env.X07_STORAGE_ORIGIN);
    check(storage !== origin, "Separate storage origin required");
  }
  save("started", { run, mode });
  const writes = [];
  for (const vu of actors) await login(vu);
  await isolation(actors);
  const fileReceipts = [];
  try {
    if (mode === "burst") {
      const { burst } = await import("./burst.mjs");
      files = await burst({
        fileReceipts,
        actors,
        writes,
        run,
        save,
        origin: storage,
        fixture,
        bucket: env.X07_STORAGE_BUCKET,
        deadline,
      });
    } else if (mode === "shared") {
      const { shared } = await import("./shared.mjs");
      await shared({ actors, run, save });
    } else if (mode !== "session") {
      const { paced } = await import("./paced.mjs");
      await paced({ actors, fixture, writes, mode, run, save });
    } else
      for (const vu of [actors[0], actors[48]]) {
        await rotate(vu);
        identity(vu, (await request(vu, "/me")).profile);
        await rotate(vu);
      }
    await isolation(actors);
  } catch (e) {
    if (mode === "burst")
      save("partial", {
        run,
        mode,
        complete: false,
        isolation: false,
        acknowledged: writes.length,
        writes,
        files: fileReceipts.sort((a, b) => a.id.localeCompare(b.id)),
      });
    throw e;
  }
  save("receipts", {
    run,
    mode,
    files,
    complete: true,
    isolation: true,
    acknowledged: writes.length,
    writes,
  });
  console.log(
    JSON.stringify({
      mode,
      actors: actors.length,
      acknowledged: writes.length,
      isolation: true,
    }),
  );
}
try {
  await main();
} catch {
  console.error(
    "Workload failed. Withhold acceptance and inspect private evidence.",
  );
  // Other parallel clients must stop immediately after a failed check.
  process.exit(1);
}
