// Cart weight above which we stop suggesting "heavy" items (R-04).
const MAX_CART_WEIGHT_GRAMS = 12000;
// A SKU counts as "heavy" for R-04 purposes above this weight.
const HEAVY_SKU_WEIGHT_GRAMS = 1000;

// R-01: Dark Store Stock Validation
// "Only return SKUs where available_stock > 0 for the specific dark_store_id"
// stockMap is pre-fetched in one batched Redis MGET (see recommend.js) rather
// than looked up here per-candidate.
function filterInStock(candidateSkus, stockMap) {
  return candidateSkus.filter((sku) => (stockMap.get(sku.sku_id) || 0) > 0);
}

// R-02: Cart Deduplication
// "Never recommend items already residing in the user's active cart"
function filterNotInCart(candidateSkus, cartSkuIds) {
  return candidateSkus.filter((sku) => !cartSkuIds.has(sku.sku_id));
}

// R-04: Weight & Bag Limit Filter
// "Exclude heavy SKUs if the current cart weight exceeds 12 kg"
function filterWeightLimit(candidateSkus, currentCartWeightGrams) {
  if (currentCartWeightGrams <= MAX_CART_WEIGHT_GRAMS) return candidateSkus;
  return candidateSkus.filter((sku) => sku.weight_grams < HEAVY_SKU_WEIGHT_GRAMS);
}

function computeCartWeightGrams(cartItems) {
  return cartItems.reduce((sum, item) => sum + item.weight_grams * item.qty, 0);
}

module.exports = {
  filterInStock,
  filterNotInCart,
  filterWeightLimit,
  computeCartWeightGrams,
  MAX_CART_WEIGHT_GRAMS,
  HEAVY_SKU_WEIGHT_GRAMS
};
