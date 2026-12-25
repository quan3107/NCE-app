/**
 * src/config/deployment.ts — image-only preload for rehearsal and production.
 * Reject unsafe overrides before the server can load dotenv or enable dev identities.
 */
if (process.env.NODE_ENV !== 'production') {
  throw new Error('The deployed API requires NODE_ENV=production')
}
