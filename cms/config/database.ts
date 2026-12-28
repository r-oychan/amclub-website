import path from 'path';
import type { Core } from '@strapi/strapi';

type KnexTarnPoolConfig = NonNullable<
  Core.Config.Database<'postgres'>['connection']['pool']
> & {
  propagateCreateError?: boolean;
  maxConnectionLifetimeMillis?: number;
  maxConnectionLifetimeJitterMillis?: number;
};

const config = ({ env }: Core.Config.Shared.ConfigParams): Core.Config.Database => {
  const client = env('DATABASE_CLIENT', 'sqlite');

  // Release idle sockets after 30s (`min: 0`), rotate long-lived sockets every
  // 30m (+60s jitter), and queue onto active pooled connections instead of
  // throwing immediate 500s (`propagateCreateError: false`) if PostgreSQL
  // temporarily refuses opening a new backend connection.
  const pool: KnexTarnPoolConfig = {
    min: env.int('DATABASE_POOL_MIN', 0),
    max: env.int('DATABASE_POOL_MAX', 10),
    propagateCreateError: env.bool('DATABASE_POOL_PROPAGATE_CREATE_ERROR', false),
    createTimeoutMillis: env.int('DATABASE_POOL_CREATE_TIMEOUT', 10000),
    idleTimeoutMillis: env.int('DATABASE_POOL_IDLE_TIMEOUT', 30000),
    reapIntervalMillis: env.int('DATABASE_POOL_REAP_INTERVAL', 1000),
    createRetryIntervalMillis: env.int('DATABASE_POOL_CREATE_RETRY_INTERVAL', 200),
    maxConnectionLifetimeMillis: env.int('DATABASE_POOL_MAX_LIFETIME_MS', 1800000),
    maxConnectionLifetimeJitterMillis: env.int('DATABASE_POOL_MAX_LIFETIME_JITTER_MS', 60000),
  };

  const connections = {
    mysql: {
      connection: {
        host: env('DATABASE_HOST', 'localhost'),
        port: env.int('DATABASE_PORT', 3306),
        database: env('DATABASE_NAME', 'strapi'),
        user: env('DATABASE_USERNAME', 'strapi'),
        password: env('DATABASE_PASSWORD', 'strapi'),
        ssl: env.bool('DATABASE_SSL', false) && {
          key: env('DATABASE_SSL_KEY', undefined),
          cert: env('DATABASE_SSL_CERT', undefined),
          ca: env('DATABASE_SSL_CA', undefined),
          capath: env('DATABASE_SSL_CAPATH', undefined),
          cipher: env('DATABASE_SSL_CIPHER', undefined),
          rejectUnauthorized: env.bool('DATABASE_SSL_REJECT_UNAUTHORIZED', true),
        },
      },
      pool,
    },
    postgres: {
      connection: {
        connectionString: env('DATABASE_URL'),
        host: env('DATABASE_HOST', 'localhost'),
        port: env.int('DATABASE_PORT', 5432),
        database: env('DATABASE_NAME', 'strapi'),
        user: env('DATABASE_USERNAME', 'strapi'),
        password: env('DATABASE_PASSWORD', 'strapi'),
        ssl: env.bool('DATABASE_SSL', false) && {
          key: env('DATABASE_SSL_KEY', undefined),
          cert: env('DATABASE_SSL_CERT', undefined),
          ca: env('DATABASE_SSL_CA', undefined),
          capath: env('DATABASE_SSL_CAPATH', undefined),
          cipher: env('DATABASE_SSL_CIPHER', undefined),
          rejectUnauthorized: env.bool('DATABASE_SSL_REJECT_UNAUTHORIZED', true),
        },
        schema: env('DATABASE_SCHEMA', 'public'),
        keepAlive: env.bool('DATABASE_KEEP_ALIVE', true),
        keepAliveInitialDelayMillis: env.int('DATABASE_KEEP_ALIVE_DELAY_MS', 30000),
      },
      pool,
    },
    sqlite: {
      connection: {
        filename: path.join(__dirname, '..', '..', env('DATABASE_FILENAME', '.tmp/data.db')),
      },
      useNullAsDefault: true,
    },
  };

  return {
    connection: {
      client,
      ...connections[client],
      acquireConnectionTimeout: env.int('DATABASE_CONNECTION_TIMEOUT', 10000),
    },
  };
};

export default config;
