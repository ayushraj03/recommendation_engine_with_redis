// In-memory SKU catalog. In production this would live in Postgres and be
// synced into a fast read cache (see ARCHITECTURE.md).
const SKUS = [
  { sku_id: 'sku_diapers_m', title: 'Diapers Medium Pack', category: 'baby', price: 18.50, weight_grams: 1200, profit_margin: 0.25 },
  { sku_id: 'sku_diapers_s', title: 'Diapers Small Pack', category: 'baby', price: 17.00, weight_grams: 1100, profit_margin: 0.25 },
  { sku_id: 'sku_baby_wipes', title: 'Baby Wipes 80ct', category: 'baby', price: 4.00, weight_grams: 400, profit_margin: 0.30 },
  { sku_id: 'sku_baby_lotion', title: 'Gentle Baby Lotion 200ml', category: 'baby', price: 9.00, weight_grams: 250, profit_margin: 0.35 },
  { sku_id: 'sku_baby_powder', title: 'Baby Powder 100g', category: 'baby', price: 5.50, weight_grams: 150, profit_margin: 0.32 },
  { sku_id: 'sku_baby_food', title: 'Baby Food Puree 4pk', category: 'baby', price: 7.20, weight_grams: 480, profit_margin: 0.28 },
  { sku_id: 'sku_milk_1l', title: 'Full Cream Milk 1L', category: 'dairy', price: 3.20, weight_grams: 1050, profit_margin: 0.12 },
  { sku_id: 'sku_yogurt', title: 'Greek Yogurt 500g', category: 'dairy', price: 4.80, weight_grams: 520, profit_margin: 0.18 },
  { sku_id: 'sku_cheese', title: 'Cheddar Cheese Block 200g', category: 'dairy', price: 6.50, weight_grams: 210, profit_margin: 0.22 },
  { sku_id: 'sku_eggs', title: 'Eggs 12pk', category: 'dairy', price: 4.50, weight_grams: 700, profit_margin: 0.15 },
  { sku_id: 'sku_bread', title: 'Whole Wheat Bread', category: 'bakery', price: 2.80, weight_grams: 400, profit_margin: 0.30 },
  { sku_id: 'sku_chips', title: 'Potato Chips 150g', category: 'snacks', price: 2.50, weight_grams: 150, profit_margin: 0.40 },
  { sku_id: 'sku_cookies', title: 'Chocolate Cookies 300g', category: 'snacks', price: 3.80, weight_grams: 320, profit_margin: 0.38 },
  { sku_id: 'sku_chocolate', title: 'Dark Chocolate Bar 100g', category: 'snacks', price: 3.00, weight_grams: 100, profit_margin: 0.42 },
  { sku_id: 'sku_juice', title: 'Orange Juice 1L', category: 'beverages', price: 4.20, weight_grams: 1080, profit_margin: 0.20 },
  { sku_id: 'sku_soda', title: 'Cola 1.5L', category: 'beverages', price: 3.50, weight_grams: 1550, profit_margin: 0.18 },
  { sku_id: 'sku_water_6pk', title: 'Mineral Water 6x500ml', category: 'beverages', price: 5.00, weight_grams: 3200, profit_margin: 0.10 },
  { sku_id: 'sku_detergent', title: 'Laundry Detergent 1L', category: 'household', price: 8.90, weight_grams: 1300, profit_margin: 0.15 },
  { sku_id: 'sku_tissue', title: 'Facial Tissue 4pk', category: 'household', price: 3.60, weight_grams: 600, profit_margin: 0.25 },
  { sku_id: 'sku_dish_soap', title: 'Dish Soap 500ml', category: 'household', price: 3.20, weight_grams: 550, profit_margin: 0.20 }
];

const SKUS_BY_ID = new Map(SKUS.map((s) => [s.sku_id, s]));

// Ranked fallback list used when a cart has no co-occurrence signal
// (empty cart / cold start) so the API still returns something useful.
const POPULARITY_FALLBACK = [
  'sku_baby_wipes', 'sku_milk_1l', 'sku_eggs', 'sku_chips',
  'sku_bread', 'sku_chocolate', 'sku_juice', 'sku_tissue'
];

module.exports = { SKUS, SKUS_BY_ID, POPULARITY_FALLBACK };
