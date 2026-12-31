// DEP-16 independent file, export and deadline waves. Keep signed URLs private.
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { bounded, request } from "./session.mjs";
import { check } from "./integrity.mjs";
import { submit } from "./mix.mjs";

export async function transfer(origin, target, bucket, key, bytes) {
  const url = new URL(target);
  check(
    url.origin === origin &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      !url.hash &&
      url.searchParams.get("X-Amz-Signature") &&
      url.pathname ===
        (url.hostname.startsWith(bucket + ".")
          ? "/" + key
          : "/" + bucket + "/" + key),
    "Unapproved storage destination",
  );
  const response = await fetch(url, {
    method: bytes ? "PUT" : "GET",
    headers: bytes ? { "Content-Type": "application/pdf" } : {},
    body: bytes,
    redirect: "manual",
    signal: AbortSignal.timeout(30000),
  });
  check(
    response.status === 200 && !response.headers.has("cf-mitigated"),
    "Storage failed",
  );
  return bounded(response, 1024);
}

export function verifyGrade(item, submissionId, grade) {
  check(
    item.submissionId === submissionId &&
      item.id === grade.id &&
      item.graderId === grade.graderId &&
      item.gradedAt === grade.gradedAt &&
      Number(item.rawScore) === 70 &&
      Number(item.finalScore) === 70 &&
      item.feedback === grade.feedback,
    "Wrong grade",
  );
}
export async function settle(tasks) {
  const results = await Promise.allSettled(tasks);
  const failure = results.find((r) => r.status === "rejected");
  if (failure) throw failure.reason;
  return results.map((r) => r.value);
}

export async function burst({
  fileReceipts,
  actors,
  writes,
  run,
  save,
  origin,
  bucket,
  deadline,
  fixture,
}) {
  const timing = { run, startUtc: Date.now(), deadline };
  async function wave(name, list, task) {
    const start = performance.now();
    const samples = [];
    const results = await settle(
      list.map(async (item) => {
        const t = performance.now();
        const value = await task(item);
        samples.push(performance.now() - t);
        return value;
      }),
    );
    timing[name] = { elapsedMs: performance.now() - start, samplesMs: samples };
    return results;
  }
  const objects = await wave("sign", actors.slice(0, 4), async (vu) => {
    const bytes = Buffer.from(
      ("%PDF-1.4\n% synthetic " + vu.index + "\n").padEnd(1018, " ") +
        "%%EOF\n",
    );
    const meta = {
      mime: "application/pdf",
      size: bytes.length,
      checksum: createHash("sha256").update(bytes).digest("hex"),
    };
    const signed = await request(vu, "/files/sign", "POST", {
      fileName: "sample.pdf",
      ...meta,
    });
    check(
      signed.bucket === bucket &&
        signed.method === "PUT" &&
        signed.objectKey.startsWith("pending/" + vu.user.id + "/"),
      "Unexpected upload",
    );
    return { vu, bytes, meta, signed };
  });
  await wave("upload", objects, ({ signed, bytes }) =>
    transfer(origin, signed.uploadUrl, bucket, signed.objectKey, bytes),
  );
  const files = await wave(
    "complete",
    objects,
    async ({ vu, signed, meta }) => {
      const { objectKey, uploadToken } = signed;
      const row = await request(
        vu,
        "/files/complete",
        "POST",
        { ...meta, bucket, objectKey, uploadToken },
        [201],
      );
      check(
        row.id === objectKey.split("/")[2] &&
          row.ownerId === vu.user.id &&
          row.bucket === bucket &&
          row.objectKey === objectKey.replace(/^pending\//, "uploads/") &&
          row.mime === meta.mime &&
          row.checksum === meta.checksum &&
          row.size === meta.size &&
          row.deletedAt === null,
        "Unexpected file",
      );
      const receipt = {
        id: row.id,
        owner: row.ownerId,
        key: row.objectKey,
        bucket,
        ...meta,
        deletedAt: null,
      };
      fileReceipts.push(receipt);
      return receipt;
    },
  );
  const downloads = await wave("authorize", objects, async ({ vu, bytes }) => {
    const path = "/files/" + files[vu.index].id + "/download";
    const { url } = await request(vu, path);
    return { bytes, url, path, key: files[vu.index].key };
  });
  await wave("download", downloads, async ({ url, bytes, key }) =>
    check(
      bytes.equals(await transfer(origin, url, bucket, key)),
      "File changed",
    ),
  );
  for (const { path } of downloads) {
    const denied = await request(actors[4], path, "GET", null, [403, 404]);
    check(
      ["Forbidden", "File not found."].includes(denied.message) &&
        Object.keys(denied).length === 1,
      "Peer exposure",
    );
  }
  await wave("csv", actors.slice(48), async (vu) => {
    const csv = await request(
      vu,
      "/analytics/teacher?format=csv",
      "GET",
      null,
      [200],
      "csv",
    );
    const courses = fixture.courses.filter((c) => c.owner === vu.user.id);
    const lines = csv.trimEnd().split("\r\n").slice(1);
    check(
      lines.length === 3 &&
        lines.every((line) => line.split(",")[1] === vu.user.id) &&
        courses.every((c) =>
          lines.some((line) =>
            line.startsWith("course," + vu.user.id + "," + c.id + ","),
          ),
        ),
      "Wrong course scope",
    );
    check(
      csv.startsWith("row_type,teacher_id,course_id") &&
        csv.includes("overall," + vu.user.id + ",") &&
        !csv.includes(actors[97 - vu.index].user.id),
      "Wrong export",
    );
  });
  const due = Date.parse(deadline);
  const wait = due - Date.now() - 3000;
  check(wait > 0 && wait < 300000, "Missed deadline setup");
  await sleep(wait);
  timing.launchOffsetMs = Date.now() - due;
  check(
    timing.launchOffsetMs >= -5000 && timing.launchOffsetMs < 0,
    "Missed launch",
  );
  const rows = await wave("submission", actors.slice(0, 48), (vu) =>
    submit(
      vu,
      "70000000-0000-4000-8000-000000002025",
      "submitted",
      "Synthetic deadline answer " + vu.index,
      writes,
    ),
  );
  timing.late = rows.filter((r) => r.status === "late").length;
  const submissionId = rows[0].id,
    path = "/submissions/" + submissionId + "/grade";
  const feedback = "Synthetic deadline feedback";
  const row = await request(
    actors[48],
    path,
    "PUT",
    {
      rawScore: 70,
      finalScore: 70,
      feedbackMd: feedback,
      expectedSubmissionVersion: 1,
    },
    [200],
  );
  const grade = {
    id: row.id,
    graderId: actors[48].user.id,
    gradedAt: row.gradedAt,
    raw: "70.00",
    final: "70.00",
    feedback,
  };
  verifyGrade(row, submissionId, grade);
  writes.push({ kind: "grade", submissionId, grade });
  const own = await request(actors[0], path);
  verifyGrade(own, submissionId, grade);
  const denied = await request(actors[1], path, "GET", null, [404]);
  check(
    denied.message === "Grade not found." &&
      denied.details?.identifier === submissionId &&
      Object.keys(denied).length === 2 &&
      Object.keys(denied.details).length === 1,
    "Wrong denial",
  );
  save("burst", timing);
  return files.sort((a, b) => a.id.localeCompare(b.id));
}
