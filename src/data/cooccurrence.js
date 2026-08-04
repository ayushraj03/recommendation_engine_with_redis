// Offline-computed co-occurrence matrix: sku_id -> { other_sku_id: raw_count }.
// In production this is a nightly batch job over order history (Spark/BigQuery)
// that gets published into a fast in-memory/Redis store for online retrieval —
// see ARCHITECTURE.md "Phase 1: Offline Candidate Generation".
const COOCCURRENCE = {
  sku_diapers_m: { sku_baby_wipes: 92, sku_baby_lotion: 61, sku_baby_powder: 40, sku_baby_food: 35, sku_diapers_s: 10 },
  sku_diapers_s: { sku_baby_wipes: 85, sku_baby_lotion: 50, sku_baby_powder: 38, sku_baby_food: 30 },
  sku_baby_wipes: { sku_diapers_m: 92, sku_diapers_s: 85, sku_baby_lotion: 55, sku_baby_powder: 45, sku_baby_food: 33 },
  sku_baby_lotion: { sku_baby_wipes: 55, sku_diapers_m: 61, sku_baby_powder: 48, sku_baby_food: 20 },
  sku_baby_powder: { sku_baby_wipes: 45, sku_diapers_m: 40, sku_baby_lotion: 48, sku_baby_food: 18 },
  sku_baby_food: { sku_diapers_m: 35, sku_baby_wipes: 33, sku_baby_lotion: 20, sku_baby_powder: 18 },

  sku_milk_1l: { sku_bread: 70, sku_eggs: 65, sku_cheese: 40, sku_cookies: 22, sku_yogurt: 30 },
  sku_bread: { sku_milk_1l: 70, sku_eggs: 58, sku_cheese: 35, sku_dish_soap: 5 },
  sku_eggs: { sku_milk_1l: 65, sku_bread: 58, sku_cheese: 25, sku_yogurt: 20 },
  sku_yogurt: { sku_milk_1l: 30, sku_eggs: 20, sku_chips: 12, sku_juice: 18 },
  sku_cheese: { sku_bread: 35, sku_milk_1l: 40, sku_eggs: 25, sku_juice: 10 },

  sku_chips: { sku_cookies: 60, sku_chocolate: 45, sku_soda: 50, sku_water_6pk: 20, sku_yogurt: 12 },
  sku_cookies: { sku_chips: 60, sku_chocolate: 55, sku_milk_1l: 22, sku_juice: 15 },
  sku_chocolate: { sku_cookies: 55, sku_chips: 45, sku_juice: 20 },

  sku_juice: { sku_water_6pk: 30, sku_soda: 15, sku_chocolate: 20, sku_cookies: 15, sku_yogurt: 18 },
  sku_soda: { sku_chips: 50, sku_water_6pk: 25, sku_juice: 15 },
  sku_water_6pk: { sku_juice: 30, sku_soda: 25, sku_chips: 20 },

  sku_detergent: { sku_dish_soap: 42, sku_tissue: 28 },
  sku_tissue: { sku_detergent: 28, sku_dish_soap: 20, sku_bread: 5 },
  sku_dish_soap: { sku_detergent: 42, sku_tissue: 20 }
};

module.exports = { COOCCURRENCE };
