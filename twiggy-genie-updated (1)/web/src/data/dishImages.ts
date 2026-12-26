/**
 * Maps any Twiggy dish name or restaurant cuisine to one of our 14 generated
 * editorial overhead food/spice photographs (matching the warm linen palette).
 */
export function getDishImage(dishName: string, cuisine?: string): string {
  const n = (dishName || "").toLowerCase();
  const c = (cuisine || "").toLowerCase();

  // Specific regional biryanis
  if (n.includes("jain") && n.includes("biryani")) return "/biryanis/jain-subz-biryani.jpg";
  if (n.includes("egg") && n.includes("biryani")) return "/biryanis/kolkata-egg-biryani.jpg";
  if (n.includes("mutton") && n.includes("biryani")) return "/biryanis/mutton-biryani.jpg";
  if (n.includes("paneer") && n.includes("biryani")) return "/biryanis/paneer-tikka-biryani.jpg";
  if (n.includes("veg") && n.includes("biryani")) return "/biryanis/lucknowi-veg-dum.jpg";
  if (n.includes("biryani") || n.includes("pulao")) return "/biryanis/hyderabadi-chicken.jpg";

  // South Indian classics
  if (/(dosa|idli|vada|upma|uttapam|sambar|appam|pongal|lemon rice)/.test(n)) {
    return "/dishes/south-indian-dosa.jpg";
  }

  // Street food & chaat
  if (/(pav bhaji|vada pav|pani puri|dabeli|bhel|chaat|samosa|kathi roll|roll|kachori|sev puri)/.test(n)) {
    return "/dishes/street-food-chaat.jpg";
  }

  // Desserts & sweets
  if (/(rasmalai|gulab jamun|custard|brownie|chikki|kheer|halwa|laddu|barfi|jalebi|falooda|payasam|sweet)/.test(n)) {
    return "/spices/garam-masala.jpg";
  }

  // Healthy & grain bowls
  if (/(sprouts|quinoa|salad|millet|khichdi|oats|bowl)/.test(n)) {
    return "/biryanis/jain-subz-biryani.jpg";
  }

  // Seafood
  if (/(prawn|crab|fish|coastal|seafood)/.test(n)) {
    return "/spices/guntur-chilli.jpg";
  }

  // Chinese / Indo-Chinese
  if (/(manchurian|noodles|hakka|schezwan|fried rice|kung pao|chilli paneer|momos|spring roll)/.test(n)) {
    return "/spices/kashmiri-chilli.jpg";
  }

  // North Indian curries / paneer / rice
  if (/(paneer|kadai|butter masala|dal|rogan josh|chole|bhature|naan|roti|paratha|tikka|korma)/.test(n)) {
    return "/biryanis/paneer-tikka-biryani.jpg";
  }
  if (/(jeera rice|curd rice)/.test(n)) {
    return "/spices/cumin-coriander.jpg";
  }

  // Cuisine fallback
  if (c.includes("south indian")) return "/dishes/south-indian-dosa.jpg";
  if (c.includes("street food")) return "/dishes/street-food-chaat.jpg";
  if (c.includes("biryani")) return "/biryanis/hyderabadi-chicken.jpg";
  if (c.includes("north indian")) return "/biryanis/paneer-tikka-biryani.jpg";
  if (c.includes("healthy")) return "/biryanis/jain-subz-biryani.jpg";
  if (c.includes("dessert")) return "/spices/garam-masala.jpg";
  if (c.includes("seafood")) return "/spices/guntur-chilli.jpg";
  if (c.includes("chinese")) return "/spices/kashmiri-chilli.jpg";

  return "/dishes/south-indian-dosa.jpg";
}

export function getRestaurantImage(cuisine: string): string {
  return getDishImage("", cuisine);
}
