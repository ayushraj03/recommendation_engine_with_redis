const Redis = require('ioredis');

const REDIS_URL = process.env.REDIS_URL || 'redis://localhost:6379';
const POOL_SIZE = Number(process.env.REDIS_POOL_SIZE || 8);

// ioredis multiplexes every command from one client over a single TCP
// connection. Under concurrent load that connection becomes a queueing
// bottleneck — measured empirically here: p99 rose from ~25ms to ~500ms
// going from 20 to 100 concurrent requests against a single connection,
// even though individual Redis commands stayed sub-millisecond. A small
// round-robin pool of independent connections spreads that queueing out.
//
// enableOfflineQueue:false + a short commandTimeout mean a stalled/unreachable
// Redis fails fast instead of queueing — callers fall back to the in-memory
// seed snapshot rather than blowing the 20ms request budget waiting on Redis.
function createConnection(index) {
  const client = new Redis(REDIS_URL, {
    enableOfflineQueue: false,
    maxRetriesPerRequest: 1,
    commandTimeout: 15,
    retryStrategy: (times) => Math.min(times * 200, 2000)
  });
  client.on('error', (err) => console.error(`redis connection error (pool #${index}):`, err.message));
  return client;
}

const pool = Array.from({ length: POOL_SIZE }, (_, i) => createConnection(i));

let cursor = 0;
function getConnection() {
  const client = pool[cursor];
  cursor = (cursor + 1) % pool.length;
  return client;
}

module.exports = { getConnection, pool };
