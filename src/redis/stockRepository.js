const { getConnection } = require('./client');
const { redisCommandDuration } = require('../metrics');
const { STOCK: FALLBACK_STOCK } = require('../data/stock');

function fallbackStock(darkStoreId, skuIds) {
  const store = FALLBACK_STOCK[darkStoreId] || {};
  const map = new Map();
  for (const skuId of skuIds) map.set(skuId, store[skuId] || 0);
  return map;
}

// One batched MGET for every candidate SKU's stock at this dark store,
// instead of N sequential round-trips.
async function getAvailableStockBatch(darkStoreId, skuIds) {
  if (skuIds.length === 0) return new Map();

  // prom-client's Histogram.startTimer() reports seconds, not ms - measure
  // manually so this metric's unit matches its name and http_request_duration_ms.
  const start = process.hrtime.bigint();
  try {
    const keys = skuIds.map((skuId) => `stock:${darkStoreId}:${skuId}`);
    const values = await getConnection().mget(keys);
    redisCommandDuration.labels('stock_mget', 'ok').observe(Number(process.hrtime.bigint() - start) / 1e6);

    const map = new Map();
    skuIds.forEach((skuId, i) => map.set(skuId, Number(values[i]) || 0));
    return map;
  } catch (err) {
    redisCommandDuration.labels('stock_mget', 'error').observe(Number(process.hrtime.bigint() - start) / 1e6);
    console.error('stock MGET failed, falling back to seed snapshot:', err.message);
    return fallbackStock(darkStoreId, skuIds);
  }
}

module.exports = { getAvailableStockBatch };
