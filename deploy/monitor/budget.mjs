// deploy/monitor/budget.mjs checks private aggregate forecasts before allowing another batch.
// Do all allowance comparisons in integer units. No provider credentials or network calls.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
const day = 86400;

function valid(ok) {
  if (!ok) throw Error("Invalid evidence");
}

export function warnings(input, now = Math.floor(Date.now() / 1000)) {
  const {
    checkedAt,
    finishBy,
    storageStart,
    mailStart,
    dailyPeakBytes,
    extraBytes,
    classA,
    classB,
    extraA,
    extraB,
    accountUsed,
    pending,
    planned,
    retries,
    otherTraffic,
    reserve,
  } = input;
  valid(Object.keys(input).length === 16 && Array.isArray(dailyPeakBytes));
  valid(
    [
      checkedAt,
      finishBy,
      storageStart,
      mailStart,
      extraBytes,
      classA,
      classB,
      extraA,
      extraB,
      accountUsed,
      pending,
      planned,
      retries,
      otherTraffic,
      reserve,
      ...dailyPeakBytes,
    ].every((n) => Number.isSafeInteger(n) && n >= 0),
  );
  valid(checkedAt <= now && now - checkedAt <= 900 && reserve > 0);
  valid(
    mailStart <= checkedAt &&
      now - mailStart < day &&
      storageStart <= checkedAt,
  );
  // Do not carry yesterday's sample into a new reporting day.
  const days = dailyPeakBytes.length;
  valid(
    days > 0 &&
      days <= 30 &&
      days === 1 + Math.floor((now - storageStart) / day) &&
      days === 1 + Math.floor((checkedAt - storageStart) / day),
  );
  // A pass applies only through a bounded step in the current provider windows.
  valid(
    finishBy > now &&
      finishBy <= now + 300 &&
      finishBy <= checkedAt + 900 &&
      finishBy < mailStart + day &&
      finishBy < storageStart + days * day,
  );
  const alerts = [];
  function check(label, used, limit) {
    if (used * 5n >= limit * 4n) alerts.push(label);
  }
  // Keep today's peak plus planned additions for every remaining day, including today.
  const today = BigInt(dailyPeakBytes.at(-1)) + BigInt(extraBytes);
  const past = dailyPeakBytes
    .slice(0, -1)
    .reduce((sum, n) => sum + BigInt(n), 0n);
  check("storage", past + today * BigInt(31 - days), 300_000_000_000n);
  // A copy made on the final day can carry a full month of storage forward.
  check("storage-next", today * 30n, 300_000_000_000n);
  check("class-a", BigInt(classA) + BigInt(extraA), 1_000_000n);
  check("class-b", BigInt(classB) + BigInt(extraB), 10_000_000n);
  const mail = [
    accountUsed,
    pending,
    planned,
    retries,
    otherTraffic,
    reserve,
  ].reduce((sum, n) => sum + BigInt(n), 0n);
  check("mail", mail, 300n);
  return alerts;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  try {
    const results = warnings(JSON.parse(readFileSync(0, "utf8")));
    if (results.length) {
      console.error("NCE budget warning", results.join(" "));
      process.exitCode = 2;
    } else console.log("NCE below warning thresholds");
  } catch {
    console.error("NCE budget evidence unavailable");
    process.exitCode = 1;
  }
}
