// Per-dark-store inventory snapshot: dark_store_id -> sku_id -> available_stock.
// In production this is a real-time feed (e.g. via Kafka/CDC from the store's
// inventory system) kept warm in Redis/local cache — see ARCHITECTURE.md.
const STOCK = {
  ds_south_04: {
    sku_diapers_m: 12, sku_diapers_s: 8, sku_baby_wipes: 40, sku_baby_lotion: 15,
    sku_baby_powder: 0, sku_baby_food: 20, sku_milk_1l: 30, sku_yogurt: 18,
    sku_cheese: 10, sku_eggs: 25, sku_bread: 14, sku_chips: 50, sku_cookies: 22,
    sku_chocolate: 33, sku_juice: 16, sku_soda: 0, sku_water_6pk: 9,
    sku_detergent: 5, sku_tissue: 12, sku_dish_soap: 0
  },
  ds_north_01: {
    sku_diapers_m: 0, sku_diapers_s: 6, sku_baby_wipes: 10, sku_baby_lotion: 0,
    sku_baby_powder: 7, sku_baby_food: 5, sku_milk_1l: 12, sku_yogurt: 0,
    sku_cheese: 9, sku_eggs: 20, sku_bread: 8, sku_chips: 15, sku_cookies: 0,
    sku_chocolate: 18, sku_juice: 6, sku_soda: 24, sku_water_6pk: 30,
    sku_detergent: 11, sku_tissue: 0, sku_dish_soap: 14
  }
};

function getAvailableStock(darkStoreId, skuId) {
  const store = STOCK[darkStoreId];
  if (!store) return 0;
  return store[skuId] || 0;
}

module.exports = { STOCK, getAvailableStock };
