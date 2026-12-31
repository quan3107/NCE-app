// deploy/recovery/media.test.mjs exercises isolated loss, corruption and bucket remapping.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inventory } from "./media.mjs";

test("recover the complete tree and only accepted media under their original keys", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "nce-media-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const copy = join(root, "protected");
  const target = join(root, "target");
  const asset = "assets/nce/lesson.ogg";
  const id = randomUUID();
  const owner = randomUUID();
  const bytes = Buffer.from("synthetic recording");
  const row = {
    id,
    owner,
    bucket: "original",
    key: "uploads/" + owner + "/" + id + "/file.ogg",
    mime: "audio/ogg",
    size: bytes.length,
    deleted: false,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  mkdirSync(join(copy, "assets/nce"), { recursive: true });
  mkdirSync(join(copy, "assets/nce/empty"));
  mkdirSync(join(copy, "objects"));
  writeFileSync(join(copy, "assets/.keep"), "");
  writeFileSync(join(copy, "files.json"), "[]");
  const empty = await inventory(copy, "original");
  assert.equal(empty.files.length, 0);
  assert.equal(empty.audio[0].size, 0);
  writeFileSync(join(copy, "files.json"), JSON.stringify([row]));
  writeFileSync(join(copy, asset), "protected lesson");
  writeFileSync(join(copy, "objects", id), bytes);
  const before = await inventory(copy, "original");
  cpSync(copy, target, { recursive: true });
  const emptyDirectory = join(target, "assets/nce/empty");
  rmSync(emptyDirectory, { recursive: true });
  assert.notDeepEqual(await inventory(target, "original"), before);
  mkdirSync(emptyDirectory);
  assert.deepEqual(await inventory(target, "original"), before);
  for (const file of [asset, "objects/" + id]) {
    rmSync(join(target, file));
    if (file === asset) {
      assert.notDeepEqual(await inventory(target, "original"), before);
    } else {
      await assert.rejects(inventory(target, "original"));
    }
    cpSync(join(copy, file), join(target, file));
    assert.deepEqual(await inventory(target, "original"), before);
  }

  await assert.rejects(inventory(target, "replacement"));
  row.bucket = "replacement";
  const changed = { ...row, key: row.key.replace("file.ogg", "other.ogg") };
  writeFileSync(join(target, "files.json"), JSON.stringify([changed]));
  assert.notDeepEqual(await inventory(target, "replacement"), before);
  writeFileSync(join(target, "files.json"), JSON.stringify([row]));
  assert.deepEqual(await inventory(target, "replacement"), before);
  writeFileSync(join(target, asset), "different lesson");
  assert.notDeepEqual(await inventory(target, "replacement"), before);
  writeFileSync(join(target, "objects", id), Buffer.alloc(bytes.length));
  await assert.rejects(inventory(target, "replacement"));
  rmSync(join(target, "objects", id));
  symlinkSync(join(copy, "objects", id), join(target, "objects", id));
  await assert.rejects(inventory(target, "replacement"));
});
