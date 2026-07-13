import Redis from 'ioredis';
import { env } from './env.js';

export const redis = new Redis({
  host: env.redis.host,
  port: env.redis.port,
  maxRetriesPerRequest: null,
  lazyConnect: true,
});

redis.on('error', (err) => {
  console.error('[redis] connection error', err.message);
});

let connectPromise = null;

export function connectRedis() {
  if (!connectPromise) {
    connectPromise = redis.connect().catch((err) => {
      console.error('[redis] failed to connect, continuing without cache:', err.message);
      connectPromise = null;
    });
  }
  return connectPromise;
}
