// frontend/e2e/classroom-targets.ts validates the effective URLs before
// Playwright can start servers or make health probes. Never print inputs.
function requireLoopback(value: string): string {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || !['http:', 'https:'].includes(url.protocol) ||
      !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.search || url.hash) {
    throw new Error('Classroom session checks require the isolated loopback servers.');
  }
  return value;
}

export const baseURL = requireLoopback(process.env.PLAYWRIGHT_BASE_URL ?? 'http://127.0.0.1:3010');
export const apiBaseURL = requireLoopback(
  process.env.PLAYWRIGHT_API_BASE_URL ?? 'http://127.0.0.1:4000/api/v1',
).replace(/\/$/, '');
export const healthURL = requireLoopback(
  process.env.PLAYWRIGHT_BACKEND_HEALTH_URL ?? new URL('/health', apiBaseURL).href,
);
