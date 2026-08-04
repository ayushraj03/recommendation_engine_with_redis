// Loads the seed dataset (src/data/*) into Redis. Run once before the app
// starts — see the `seed` service in docker-compose.yml.

// This one-shot script only ever needs a single connection, unlike the app's
// pooled client (see src/redis/client.js) which spreads request-time load
// across several connections to avoid queueing under concurrency.
process.env.REDIS_POOL_SIZE = '1';

const { getConnection } = require('../src/redis/client');
const { STOCK } = require('../src/data/stock');
const { COOCCURRENCE } = require('../src/data/cooccurrence');

const redis = getConnection();

// The client disables offline queueing (fail-fast is what the app wants at
// request time), which means commands sent before the connection is ready
// are rejected outright — so the seed script has to wait explicitly.
function waitForReady(client) {
  if (client.status === 'ready') return Promise.resolve();
  return new Promise((resolve, reject) => {
    client.once('ready', resolve);
    client.once('error', reject);
  });
}

async function seed() {
  await waitForReady(redis);

  const pipeline = redis.pipeline();

  for (const [darkStoreId, skus] of Object.entries(STOCK)) {
    for (const [skuId, qty] of Object.entries(skus)) {
      pipeline.set(`stock:${darkStoreId}:${skuId}`, qty);
    }
  }

  for (const [skuId, neighbors] of Object.entries(COOCCURRENCE)) {
    if (Object.keys(neighbors).length > 0) {
      pipeline.hset(`cooccur:${skuId}`, neighbors);
    }
  }

  const results = await pipeline.exec();
  const failed = results.filter(([err]) => err);
  if (failed.length > 0) {
    console.error(`${failed.length} seed commands failed`);
    process.exit(1);
  }

  console.log(`Redis seeded: ${Object.keys(STOCK).length} dark stores, ${Object.keys(COOCCURRENCE).length} co-occurrence entries.`);
  process.exit(0);
}

seed().catch((err) => {
  console.error('Seeding failed:', err.message);
  process.exit(1);
});
