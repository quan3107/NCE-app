/**
 * scripts/deployment/accountTarget.ts — bind account writes to the approved
 * private PostgreSQL container, even when every host uses the same URL.
 */
import { Client } from 'pg'
import { z } from 'zod'

export const clusterId = z.string().regex(/^[1-9][0-9]{15,19}$/)
// A different length from all three 64-hex database credentials prevents
// literal reuse without passing the runtime or worker secrets to this job.
export const freshPassword = z.string().regex(/^[a-f0-9]{48}$/)

export async function onAccountTarget(
  approvedCluster: string,
  write: (client: Client, environment: string | null) => Promise<void>,
) {
  const url = process.env.DIRECT_URL
  if (
    process.env.NODE_ENV !== 'production' ||
    !url ||
    url !== process.env.DATABASE_URL ||
    !/^postgresql:\/\/postgres:[a-f0-9]{64}@127\.0\.0\.1:5432\/nce$/.test(url) ||
    Object.keys(process.env).some((key) => /^PG/i.test(key))
  ) {
    throw new Error('Expected the private owner launcher')
  }
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 5000 })
  try {
    await client.connect()
    await client.query('BEGIN ISOLATION LEVEL READ COMMITTED')
    // Serialize competing bootstraps before inspecting users or the durable
    // database marker. A session setting alone can be stale after waiting.
    await client.query("SET LOCAL lock_timeout = '5s'")
    await client.query('LOCK TABLE public.users IN SHARE ROW EXCLUSIVE MODE')
    const target = await client.query<{ environment: string | null }>(
      `
      SELECT (SELECT split_part(setting, '=', 2)
              FROM pg_catalog.pg_db_role_setting s, unnest(s.setconfig) setting
              WHERE s.setdatabase = d.oid AND s.setrole = 0
                AND starts_with(setting, 'nce.bootstrap=')) AS environment
      FROM pg_catalog.pg_database d, pg_catalog.pg_control_system() c
      WHERE d.datname = current_database() AND d.datname = 'nce'
        AND current_user = 'postgres' AND c.system_identifier::text = $1
        AND current_setting('server_version_num')::int BETWEEN 170000 AND 179999
    `,
      [clusterId.parse(approvedCluster)],
    )
    if (target.rowCount !== 1) throw new Error('Unapproved database')
    await write(client, target.rows[0].environment)
    await client.query('COMMIT')
  } finally {
    // Closing this dedicated connection also aborts any uncommitted work.
    await client.end()
  }
}
