// Score = (w1 * CoOccurrenceScore) + (w2 * ProfitMargin) + (w3 * GoalProximityFit)
const W1_COOCCURRENCE = 0.5;
const W2_PROFIT_MARGIN = 0.2;
const W3_GOAL_PROXIMITY = 0.3;

// R-03: Cart Goal Gap Nudge
// "If free_delivery_threshold - cart_total = GAP > 0, boost items priced
// between GAP and GAP + $2.00"
const GOAL_GAP_WINDOW = 2.0;

function computeGap(cartTotal, freeDeliveryThreshold) {
  return Number((freeDeliveryThreshold - cartTotal).toFixed(2));
}

// rawCoOccurrence: this sku's summed co-occurrence weight with the cart
// maxCoOccurrence: highest raw co-occurrence weight across all candidates,
//   used to normalize into a 0-1 range for scoring.
function scoreCandidate(sku, rawCoOccurrence, maxCoOccurrence, gap) {
  const coOccurrenceScore = maxCoOccurrence > 0 ? rawCoOccurrence / maxCoOccurrence : 0;
  const profitMargin = sku.profit_margin;

  let goalProximityFit = 0;
  let nudgeReason = 'FREQUENTLY_BOUGHT_TOGETHER';
  if (gap > 0 && sku.price >= gap && sku.price <= gap + GOAL_GAP_WINDOW) {
    goalProximityFit = 1;
    nudgeReason = 'BRIDGES_FREE_DELIVERY_GAP';
  }

  const score = (W1_COOCCURRENCE * coOccurrenceScore) +
                (W2_PROFIT_MARGIN * profitMargin) +
                (W3_GOAL_PROXIMITY * goalProximityFit);

  return { score: Number(score.toFixed(4)), nudgeReason };
}

module.exports = {
  computeGap,
  scoreCandidate,
  W1_COOCCURRENCE,
  W2_PROFIT_MARGIN,
  W3_GOAL_PROXIMITY,
  GOAL_GAP_WINDOW
};
