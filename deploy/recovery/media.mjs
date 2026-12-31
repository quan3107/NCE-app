// deploy/recovery/media.mjs checks a private export before encryption and after restore.
// Treat storage keys as metadata only. Never interpret them as filesystem paths.
import { createHash } from "node:crypto";
import {
  createReadStream,
  lstatSync,
  readdirSync,
  readFileSync,
} from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const uuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

function check(ok) {
  if (!ok) throw new Error("Incomplete or inconsistent private media");
}

async function checksum(file) {
  const stat = lstatSync(file);
  check(stat.isFile());
  const hash = createHash("sha256");
  for await (const bytes of createReadStream(file)) hash.update(bytes);
  return { size: stat.size, sha256: hash.digest("hex") };
}

function entries(dir) {
  check(lstatSync(dir).isDirectory());
  return readdirSync(dir).sort();
}

async function assets(dir, prefix = "") {
  const files = [];
  for (const name of entries(dir)) {
    const path = join(dir, name);
    if (lstatSync(path).isDirectory()) {
      // Keep empty directories in the recovery point as well as regular files.
      files.push({ path: prefix + name + "/" });
      files.push(...(await assets(path, prefix + name + "/")));
    } else {
      files.push({ path: prefix + name, ...(await checksum(path)) });
    }
  }
  return files;
}

// The bucket is checked separately at each endpoint. IDs, owners, keys and
// checksums must stay identical even after an approved bucket replacement.
export async function inventory(dir, bucket) {
  check(lstatSync(dir).isDirectory());
  check(
    typeof bucket === "string" &&
      /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket),
  );
  const index = join(dir, "files.json");
  check(lstatSync(index).isFile());
  const rows = JSON.parse(readFileSync(index, "utf8"));
  const audio = await assets(join(dir, "assets"));
  check(Array.isArray(rows));
  const objects = join(dir, "objects");
  const remaining = new Set(entries(objects));
  const files = [];
  for (const row of rows) {
    const { id, owner, key, mime, size, sha256, deleted } = row;
    check(typeof id === "string" && uuid.test(id) && remaining.delete(id));
    check(typeof owner === "string" && uuid.test(owner));
    check(row.bucket === bucket && typeof key === "string");
    const prefix = "uploads/" + owner + "/" + id + "/";
    const name = key.slice(prefix.length);
    check(key.startsWith(prefix) && /^[a-zA-Z0-9._-]+$/.test(name));
    check(name !== "." && name !== ".." && typeof deleted === "boolean");
    check(typeof mime === "string" && mime.length > 0);
    const copy = await checksum(join(objects, id));
    check(size > 0 && size === copy.size && sha256 === copy.sha256);
    files.push({ id, owner, key, mime, size, sha256, deleted });
  }
  check(remaining.size === 0);
  return { audio, files };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const result = await inventory(process.argv[2], process.argv[3]);
    process.stdout.write(
      createHash("sha256").update(JSON.stringify(result)).digest("hex") + "\n",
    );
  } catch {
    console.error("Media check failed. Keep access closed.");
    process.exitCode = 1;
  }
}
