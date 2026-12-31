/**
 * File: tests/server.test.ts
 * Purpose: Verify backend startup sequencing.
 * Why: The API must not accept queue-producing traffic before job enqueueing is ready.
 */
import { PassThrough } from "node:stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deferred } from "./setup/deferred.js";

const mocks = vi.hoisted(() => {
  const events: string[] = [];
  const server = {
    listening: true,
    listen: vi.fn((_: number, callback?: () => void) => {
      events.push("listen");
      callback?.();
      return server;
    }),
    close: vi.fn(),
  };

  return {
    events,
    server,
    handler: { handle: vi.fn() },
    writer: { handle: vi.fn() },
    stop: vi.fn(async () => {
      events.push("stopped");
    }),
    disconnect: vi.fn(async () => {
      events.push("disconnected");
    }),
    startJobRunner: vi.fn(async () => {
      events.push("jobs");
    }),
  };
});

vi.mock("node:http", () => ({
  createServer: vi.fn(() => mocks.server),
}));

vi.mock("../src/app.js", () => ({
  app: {
    router: { stack: [{ route: { stack: [mocks.handler, mocks.writer] } }] },
  },
}));

vi.mock("../src/config/env.js", () => ({
  config: {
    databaseUrl: "postgres://example.test/nce",
    nodeEnv: "production",
    port: 4010,
  },
}));

vi.mock("../src/config/logger.js", () => ({
  logger: {
    error: vi.fn(),
    fatal: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("../src/jobs/jobRunner.js", () => ({
  startJobRunner: mocks.startJobRunner,
  stopJobRunner: mocks.stop,
}));

vi.mock("../src/modules/ielts-config/ielts-config.readiness.js", () => ({
  getIeltsConfigReadinessReport: vi.fn(async () => ({
    activeVersion: "test",
    counts: {},
    ready: true,
  })),
}));

vi.mock("../src/prisma/client.js", () => ({
  shutdownPrisma: mocks.disconnect,
}));

describe("server startup", () => {
  const exit = () =>
    vi.spyOn(process, "exit").mockImplementation(() => undefined as never);
  let signals: ReturnType<typeof capture>;
  function capture() {
    return vi.spyOn(process, "on");
  }
  function signal(name: "SIGTERM" | "SIGINT") {
    const listener = signals.mock.calls.find(([event]) => event === name)?.[1];
    expect(listener).toBeDefined();
    listener?.();
  }
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.stubEnv("NCE_WORKERS_PAUSED", undefined);
    mocks.server.listening = true;
    mocks.handler.handle = vi.fn();
    mocks.writer.handle = vi.fn();
    signals = capture();
    mocks.server.close.mockImplementation((done: () => void) => done());
    mocks.events.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
    for (const [name, listener] of signals.mock.calls) {
      if (name === "SIGINT" || name === "SIGTERM") process.off(name, listener);
    }
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("starts the job runner before accepting HTTP traffic", async () => {
    await import("../src/server.js");

    await vi.waitFor(() => {
      expect(mocks.server.listen).toHaveBeenCalled();
    });

    expect(mocks.events).toEqual(["jobs", "listen"]);
  });

  it("keeps HTTP ready without starting workers during maintenance", async () => {
    vi.stubEnv("NCE_WORKERS_PAUSED", "true");
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.events).toEqual(["listen"]));
  });

  it("rejects an invalid worker switch", async () => {
    const exited = exit();
    vi.stubEnv("NCE_WORKERS_PAUSED", "yes");
    await import("../src/server.js");
    await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(1));
    expect(mocks.events).toEqual([]);
  });

  it("drains HTTP then jobs once before closing Prisma", async () => {
    const exited = exit();
    let complete!: () => void;
    mocks.server.close.mockImplementationOnce((done) => {
      complete = done;
    });
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.server.listen).toHaveBeenCalled());
    signal("SIGTERM");
    signal("SIGINT");
    expect(mocks.server.close).toHaveBeenCalledTimes(1);
    expect(mocks.stop).not.toHaveBeenCalled();
    complete();
    await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(0));
    expect(mocks.events).toEqual(["jobs", "listen", "stopped", "disconnected"]);
  });

  it.each(["SIGINT", "SIGTERM"] as const)(
    "waits for HTTP work and job drain before disconnecting on %s",
    async (first) => {
      const exited = exit();
      const http = deferred();
      const job = deferred();
      const database = deferred();
      try {
        mocks.disconnect.mockImplementationOnce(async () => {
          await database.promise;
          mocks.events.push("disconnected");
        });
        mocks.handler.handle.mockReturnValue(http.promise);
        mocks.stop.mockImplementationOnce(async () => {
          await job.promise;
          mocks.events.push("stopped");
        });
        await import("../src/server.js");
        await vi.waitFor(() => expect(mocks.server.listen).toHaveBeenCalled());
        void mocks.handler.handle();
        signal(first);
        await new Promise((resolve) => setImmediate(resolve));
        expect(mocks.server.close).toHaveBeenCalledOnce();
        expect(mocks.stop).not.toHaveBeenCalled();
        expect(mocks.disconnect).not.toHaveBeenCalled();
        expect(exited).not.toHaveBeenCalled();

        http.resolve();
        await vi.waitFor(() => expect(mocks.stop).toHaveBeenCalledOnce());
        signal(first === "SIGINT" ? "SIGTERM" : "SIGINT");
        await new Promise((resolve) => setImmediate(resolve));
        expect(mocks.disconnect).not.toHaveBeenCalled();
        expect(exited).not.toHaveBeenCalled();

        job.resolve();
        await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
        expect(exited).not.toHaveBeenCalled();
        database.resolve();
        await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(0));
        expect(mocks.server.close).toHaveBeenCalledOnce();
        expect(mocks.stop).toHaveBeenCalledOnce();
        expect(mocks.disconnect).toHaveBeenCalledOnce();
        expect(mocks.disconnect).toHaveBeenCalledBefore(exited);
        expect(exited).toHaveBeenCalledOnce();
        expect(mocks.events).toEqual([
          "jobs",
          "listen",
          "stopped",
          "disconnected",
        ]);
      } finally {
        // Even a failed ordering assertion must not strand a drain or leak
        // a one-shot mock into the next signal case.
        http.resolve();
        job.resolve();
        database.resolve();
        await new Promise((resolve) => setImmediate(resolve));
        mocks.stop.mockReset();
        mocks.disconnect.mockReset();
      }
    },
  );

  it("waits for a disconnected client's handler after socket close", async () => {
    const exited = exit();
    let complete!: () => void;
    mocks.handler.handle.mockReturnValue(
      new Promise<void>((done) => {
        complete = done;
      }),
    );
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.server.listen).toHaveBeenCalled());
    void mocks.handler.handle();
    signal("SIGTERM");
    await new Promise((resolve) => setImmediate(resolve));
    expect(mocks.server.close).toHaveBeenCalled();
    expect(mocks.stop).not.toHaveBeenCalled();
    expect(mocks.disconnect).not.toHaveBeenCalled();
    complete();
    await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(0));
    expect(mocks.events).toEqual(["jobs", "listen", "stopped", "disconnected"]);
  });

  it("waits through a delayed body parser and its write on SIGTERM", async () => {
    const exited = exit();
    const { trackedBodyParser } =
      await import("../src/middleware/requestDrain.js");
    let parsed!: () => void;
    let complete!: () => void;
    mocks.handler.handle = vi.fn(
      trackedBodyParser((_req, _res, next) => {
        parsed = () => next();
      }),
    );
    mocks.writer.handle.mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          complete = () => {
            mocks.events.push("written");
            resolve();
          };
        }),
    );
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.server.listen).toHaveBeenCalled());
    const req = Object.assign(new PassThrough(), { complete: true });
    void mocks.handler.handle(req, {}, () =>
      mocks.writer.handle(req, {}, vi.fn()),
    );
    signal("SIGTERM");
    await new Promise((resolve) => setImmediate(resolve));
    expect(mocks.server.close).toHaveBeenCalled();
    expect(mocks.stop).not.toHaveBeenCalled();
    parsed();
    parsed();
    await new Promise((resolve) => setImmediate(resolve));
    expect(mocks.stop).not.toHaveBeenCalled();
    expect(mocks.disconnect).not.toHaveBeenCalled();
    expect(exited).not.toHaveBeenCalled();
    complete();
    await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(0));
    expect(mocks.events).toEqual([
      "jobs",
      "listen",
      "written",
      "stopped",
      "disconnected",
    ]);
  });

  it("exits unsuccessfully if an abandoned handler misses the deadline", async () => {
    const exited = exit();
    mocks.handler.handle.mockReturnValue(new Promise<void>(() => {}));
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.server.listen).toHaveBeenCalled());
    vi.useFakeTimers();
    void mocks.handler.handle();
    signal("SIGTERM");
    await vi.advanceTimersByTimeAsync(110_000);
    expect(exited).toHaveBeenCalledWith(1);
    expect(mocks.stop).not.toHaveBeenCalled();
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });

  it("drains a starting worker before reporting an interrupted startup", async () => {
    const exited = exit();
    mocks.server.listening = false;
    let finish!: () => void;
    mocks.startJobRunner.mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          mocks.events.push("jobs");
          finish = done;
        }),
    );
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.events).toEqual(["jobs"]));
    signal("SIGTERM");
    signal("SIGINT");
    expect(exited).not.toHaveBeenCalled();
    finish();
    await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(1));
    expect(mocks.events).toEqual(["jobs", "stopped", "disconnected"]);
    expect(mocks.server.close).not.toHaveBeenCalled();
  });

  it("fails closed when the runner cannot drain", async () => {
    const exited = exit();
    mocks.stop.mockRejectedValueOnce(new Error("drain failed"));
    await import("../src/server.js");
    await vi.waitFor(() => expect(mocks.server.listen).toHaveBeenCalled());
    signal("SIGTERM");
    await vi.waitFor(() => expect(exited).toHaveBeenCalledWith(1));
    expect(mocks.disconnect).not.toHaveBeenCalled();
  });
});
