const { getConnection } = require('./client');
const { redisCommandDuration } = require('../metrics');
const { COOCCURRENCE: FALLBACK_COOCCURRENCE } = require('../data/cooccurrence');

function fallbackNeighbors(cartSkuIds) {
  const rawScores = new Map();
  for (const skuId of cartSkuIds) {
    const neighbors = FALLBACK_COOCCURRENCE[skuId];
    if (!neighbors) continue;
    for (const [neighborSkuId, weight] of Object.entries(neighbors)) {
      if (cartSkuIds.has(neighborSkuId)) continue;
      rawScores.set(neighborSkuId, (rawScores.get(neighborSkuId) || 0) + weight);
    }
  }
  return rawScores;
}

// One pipelined HGETALL per cart item (single round-trip for the whole
// batch), unioning neighbor weights across every item already in the cart.
async function getCandidateNeighbors(cartSkuIds) {
  if (cartSkuIds.size === 0) return new Map();

  // prom-client's Histogram.startTimer() reports seconds, not ms - measure
  // manually so this metric's unit matches its name and http_request_duration_ms.
  const start = process.hrtime.bigint();
  try {
    const skuIds = Array.from(cartSkuIds);
    const pipeline = getConnection().pipeline();
    skuIds.forEach((skuId) => pipeline.hgetall(`cooccur:${skuId}`));
    const results = await pipeline.exec();

    // Unlike a single command, a pipeline resolves even when every queued
    // command failed individually (e.g. connection down) — each entry is
    // [err, result] rather than the whole promise rejecting. Treat "every
    // command errored" as a real Redis failure, not "no neighbors found".
    if (results.every(([err]) => err)) {
      throw results[0][0];
    }
    redisCommandDuration.labels('cooccurrence_pipeline', 'ok').observe(Number(process.hrtime.bigint() - start) / 1e6);

    const rawScores = new Map();
    for (const [err, hash] of results) {
      if (err || !hash) continue;
      for (const [neighborSkuId, weight] of Object.entries(hash)) {
        if (cartSkuIds.has(neighborSkuId)) continue;
        rawScores.set(neighborSkuId, (rawScores.get(neighborSkuId) || 0) + Number(weight));
      }
    }
    return rawScores;
  } catch (err) {
    redisCommandDuration.labels('cooccurrence_pipeline', 'error').observe(Number(process.hrtime.bigint() - start) / 1e6);
    console.error('cooccurrence pipeline failed, falling back to seed snapshot:', err.message);
    return fallbackNeighbors(cartSkuIds);
  }
}

module.exports = { getCandidateNeighbors };
