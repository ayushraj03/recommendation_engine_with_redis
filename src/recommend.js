const { SKUS_BY_ID, POPULARITY_FALLBACK } = require('./data/skus');
const { getCandidateNeighbors } = require('./redis/cooccurrenceRepository');
const { getAvailableStockBatch } = require('./redis/stockRepository');
const { filterInStock, filterNotInCart, filterWeightLimit, computeCartWeightGrams } = require('./rules');
const { computeGap, scoreCandidate } = require('./scoring');

const TOP_N = 5;

// Phase 1 (offline, precomputed - retrieved here from Redis): union the
// co-occurrence neighbors of every item already in the cart, summing raw
// weights for items that show up next to more than one cart item.
async function generateCandidates(cartSkuIds) {
  const rawScores = await getCandidateNeighbors(cartSkuIds);

  // Graceful fallback: cold-start cart or no known co-occurrence signal.
  if (rawScores.size === 0) {
    const fallback = new Map();
    for (const skuId of POPULARITY_FALLBACK) {
      if (!cartSkuIds.has(skuId)) fallback.set(skuId, 1);
    }
    return fallback;
  }

  return rawScores;
}

async function getRecommendations({ dark_store_id, cart_items, cart_total, free_delivery_threshold }) {
  const cartSkuIds = new Set(cart_items.map((item) => item.sku_id));
  const currentCartWeightGrams = computeCartWeightGrams(cart_items);
  const gap = computeGap(cart_total, free_delivery_threshold);

  const rawScores = await generateCandidates(cartSkuIds);

  let candidates = Array.from(rawScores.keys())
    .map((skuId) => SKUS_BY_ID.get(skuId))
    .filter(Boolean);

  // Phase 2 (online): hard-constraint filtering.
  candidates = filterNotInCart(candidates, cartSkuIds); // R-02

  const stockMap = await getAvailableStockBatch(dark_store_id, candidates.map((sku) => sku.sku_id));
  candidates = filterInStock(candidates, stockMap); // R-01 (single batched MGET, not N lookups)

  candidates = filterWeightLimit(candidates, currentCartWeightGrams); // R-04

  const maxRaw = Math.max(0, ...candidates.map((sku) => rawScores.get(sku.sku_id) || 0));

  const scored = candidates.map((sku) => {
    const { score, nudgeReason } = scoreCandidate(sku, rawScores.get(sku.sku_id) || 0, maxRaw, gap);
    return {
      sku_id: sku.sku_id,
      title: sku.title,
      price: sku.price,
      score,
      nudge_reason: nudgeReason
    };
  });

  scored.sort((a, b) => b.score - a.score);
  const recommendations = scored.slice(0, TOP_N);

  return {
    status: 'success',
    dark_store_id,
    cart_goal_nudge: gap > 0
      ? { goal_type: 'FREE_DELIVERY', amount_remaining: Number(gap.toFixed(2)) }
      : { goal_type: 'FREE_DELIVERY', amount_remaining: 0 },
    recommendations
  };
}

module.exports = { getRecommendations };
