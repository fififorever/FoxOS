import type { PoolOptions } from 'mysql2/promise'

/** Source installs use a connection URL; Compose passes separate credentials without URL-escaping rules. */
export function databaseConfig(environment: NodeJS.ProcessEnv = process.env): PoolOptions {
  if (environment.DATABASE_URL) return { uri: environment.DATABASE_URL }
  const { DATABASE_HOST: host, DATABASE_USER: user, DATABASE_NAME: database } = environment
  if (!host || !user || !database)
    throw new Error('Database configuration is missing. Run npm run setup or set DATABASE_URL.')
  const port = Number(environment.DATABASE_PORT ?? 3306)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('DATABASE_PORT must be between 1 and 65535.')
  return { host, port, user, password: environment.DATABASE_PASSWORD ?? '', database }
}
