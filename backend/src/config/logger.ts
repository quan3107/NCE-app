/**
 * File: src/config/logger.ts
 * Purpose: Provide a centralized Pino logger configured from environment settings.
 * Why: Ensures consistent structured logging and prevents ad-hoc console usage across the service.
 */
import { stdout } from "node:process";

import pino from "pino";

import { config } from "./env.js";
import { logEvents, logMessages } from "./logLabels.js";

const LEVEL_LABELS: Record<string, string> = {
  trace: "TRACE",
  debug: "DEBUG",
  info: "INFO",
  warn: "WARN",
  error: "ERROR",
  fatal: "FATAL",
};

const IGNORED_FIELDS = new Set([
  "time",
  "level",
  "levelValue",
  "hostname",
  "pid",
  "msg",
]);

const formatValue = (value: unknown): string => {
  if (
    value === null ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }

  if (typeof value === "string") {
    return value;
  }

  return JSON.stringify(value, null, 2)
    .split("\n")
    .map((line, index) => (index === 0 ? line : `    ${line}`))
    .join("\n");
};

// Keep a small set of operational fields. An error, validation detail or
// provider response can contain a complete URL, request body or cookies.
const numericFields = new Set([
  "statusCode",
  "status",
  "port",
  "auth_sessions",
  "notification_metadata",
  "auth_session_batches",
  "notification_metadata_batches",
  "batch_size",
  "max_batches",
  "processed_count",
  "recovered_count",
  "attempt_count",
  "max_attempts",
  "user_count",
  "fallback_count",
]);
const methods = new Set([
  "GET",
  "HEAD",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
]);

function safeFields(input: unknown) {
  const fields: Record<string, string | number | boolean> = {};
  if (!input || typeof input !== "object" || input instanceof Error)
    return fields;
  for (const [key, value] of Object.entries(input)) {
    if (
      numericFields.has(key) &&
      typeof value === "number" &&
      Number.isFinite(value)
    ) {
      fields[key] = value;
    } else if (
      key === "method" &&
      typeof value === "string" &&
      methods.has(value)
    ) {
      fields.method = value;
    } else if (
      key === "event" &&
      typeof value === "string" &&
      logEvents.has(value)
    ) {
      fields.event = value;
    } else if (
      (key === "auth_session_batch_limit_reached" ||
        key === "notification_metadata_batch_limit_reached") &&
      typeof value === "boolean"
    ) {
      fields[key] = value;
    }
  }
  return fields;
}

const formatStructuredLine = (line: string): string => {
  if (!line.trim()) {
    return "";
  }

  try {
    const parsed = JSON.parse(line) as Record<string, unknown>;
    const timestamp =
      typeof parsed.time === "string"
        ? parsed.time
        : new Date(Number(parsed.time ?? Date.now())).toISOString();
    const levelKey = typeof parsed.level === "string" ? parsed.level : "";
    const level = LEVEL_LABELS[levelKey] ?? levelKey.toUpperCase();
    const message =
      typeof parsed.msg === "string" && parsed.msg.length > 0 ? parsed.msg : "";

    const header = [timestamp, level].filter(Boolean).join(" ");
    const lines = [`${header}${message ? ` ${message}` : ""}`];

    for (const [key, value] of Object.entries(parsed)) {
      if (IGNORED_FIELDS.has(key) || value === undefined) {
        continue;
      }
      lines.push(`  ${key}: ${formatValue(value)}`);
    }

    return `${lines.join("\n")}\n`;
  } catch {
    return `${line}\n`;
  }
};

const prettyDestination =
  config.logPretty && stdout.isTTY
    ? {
        write(chunk: string | Buffer) {
          const payload = chunk.toString();
          const formatted = payload
            .split(/\r?\n/)
            .map((line) => formatStructuredLine(line))
            .join("");
          if (formatted.length > 0) {
            stdout.write(formatted);
          }
        },
      }
    : undefined;

const baseLogger: pino.LoggerOptions = {
  level: config.logLevel,
  hooks: {
    // Filter before Pino can copy err.message into msg or serialize a
    // request. Call sites use fixed event labels, never interpolation.
    logMethod(args, method) {
      const [input, label] = args;
      const message = typeof input === "string" ? input : label;
      const safeMessage =
        typeof message === "string" && logMessages.has(message)
          ? message
          : "Backend event";
      method.call(this, safeFields(input), safeMessage);
    },
  },
  formatters: {
    level(label: string, number: number) {
      return { level: label, levelValue: number };
    },
  },
  timestamp: pino.stdTimeFunctions.isoTime,
};

export const logger = prettyDestination
  ? pino(baseLogger, prettyDestination)
  : pino(baseLogger);
