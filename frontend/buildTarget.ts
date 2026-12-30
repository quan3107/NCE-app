/**
 * frontend/buildTarget.ts — check the effective Vite target before writing
 * files. Only an independent release input can authorize the public API.
 */
import { isIP } from 'node:net';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

function approvedApi(value: string | undefined) {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = url.hostname;
    const labels = host.split('.');
    return value === `https://${host}/api/v1` &&
      !isIP(host) && host.length <= 253 && labels.length >= 2 &&
      !host.endsWith('.localhost') &&
      labels.every(label => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label));
  } catch {
    return false;
  }
}

export function checkBuildTarget(): Plugin {
  return {
    name: 'check-frontend-target',
    apply: 'build',
    // Keep developer dotenv files out of the build, including the benchmark.
    config: () => ({ envDir: false }),
    configResolved(config) {
      const api = config.env.VITE_API_BASE_URL;
      const extra = Object.keys(config.env).some(
        key => key.startsWith('VITE_') && key !== 'VITE_API_BASE_URL',
      );
      if (!config.isProduction || extra) {
        throw new Error('Build in production with only the approved public API setting.');
      }
      if (config.mode === 'x07') {
        const output = resolve(config.root, config.build.outDir);
        if (api === 'http://127.0.0.1:4008/api/v1' &&
            output === resolve(config.root, '.cache/x07')) return;
        throw new Error('X-07 requires its isolated output and fixed loopback API.');
      }
      if (!approvedApi(api) || api !== process.env.NCE_APPROVED_API_BASE_URL) {
        throw new Error('Set VITE_API_BASE_URL to the independently approved HTTPS API ending in /api/v1.');
      }
    },
  };
}
