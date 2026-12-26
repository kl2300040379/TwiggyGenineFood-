export interface BiryaniVariety {
  slug: string;
  name: string;
  region: string;
  styleTag: string;
  image: string;
  vegType: "veg" | "egg" | "nonveg";
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  description: string;
  dishIdByCity: Record<string, string>;
  restaurantIdByCity: Record<string, string>;
}

const CITY_REST: Record<string, string> = {
  Bengaluru: "R121",
  Mumbai: "R122",
  Delhi: "R123",
  Hyderabad: "R124",
  Pune: "R125",
  Chennai: "R126",
};

function makeDishIds(offset: number): Record<string, string> {
  return {
    Bengaluru: `D${3001 + offset}`,
    Mumbai: `D${3007 + offset}`,
    Delhi: `D${3013 + offset}`,
    Hyderabad: `D${3019 + offset}`,
    Pune: `D${3025 + offset}`,
    Chennai: `D${3031 + offset}`,
  };
}

export const BIRYANI_VARIETIES: BiryaniVariety[] = [
  {
    slug: "hyderabadi-chicken",
    name: "Hyderabadi Chicken Dum Biryani",
    region: "Hyderabad, Telangana",
    styleTag: "Kachchi Dum",
    image: "/biryanis/hyderabadi-chicken.jpg",
    vegType: "nonveg",
    jainFriendly: false,
    spiceLevel: 4,
    allergens: [],
    price: 299,
    prepMinutes: 20,
    rating: 4.8,
    description:
      "Slow-sealed in a copper handi with saffron basmati, marinated bone-in chicken, crispy birista onions, fresh mint, and cool cucumber raita.",
    dishIdByCity: makeDishIds(0),
    restaurantIdByCity: CITY_REST,
  },
  {
    slug: "lucknowi-veg-dum",
    name: "Lucknowi Veg Dum Biryani",
    region: "Lucknow, Uttar Pradesh",
    styleTag: "Awadhi Style",
    image: "/biryanis/lucknowi-veg-dum.jpg",
    vegType: "veg",
    jainFriendly: false,
    spiceLevel: 2,
    allergens: [],
    price: 259,
    prepMinutes: 18,
    rating: 4.6,
    description:
      "Delicate Awadhi basmati layered with roasted carrots, cauliflower, green peas, cardamom, and star anise — aromatic and nut-free.",
    dishIdByCity: makeDishIds(1),
    restaurantIdByCity: CITY_REST,
  },
  {
    slug: "paneer-tikka-biryani",
    name: "Royal Paneer Tikka Biryani",
    region: "Delhi & Punjab",
    styleTag: "Char-Grilled",
    image: "/biryanis/paneer-tikka-biryani.jpg",
    vegType: "veg",
    jainFriendly: false,
    spiceLevel: 3,
    allergens: ["dairy", "tree_nut"],
    price: 289,
    prepMinutes: 20,
    rating: 4.7,
    description:
      "Smoky tandoor-charred paneer cubes folded into spiced saffron rice with toasted cashews, caramelized onions, and fresh coriander.",
    dishIdByCity: makeDishIds(2),
    restaurantIdByCity: CITY_REST,
  },
  {
    slug: "mutton-biryani",
    name: "Nizam's Mutton Biryani",
    region: "Old City, Hyderabad",
    styleTag: "Royal Handi",
    image: "/biryanis/mutton-biryani.jpg",
    vegType: "nonveg",
    jainFriendly: false,
    spiceLevel: 4,
    allergens: [],
    price: 389,
    prepMinutes: 25,
    rating: 4.9,
    description:
      "Melt-in-the-mouth slow-braised mutton steeped in whole garam masala, Kashmiri chilli, and saffron-streaked long-grain rice.",
    dishIdByCity: makeDishIds(3),
    restaurantIdByCity: CITY_REST,
  },
  {
    slug: "kolkata-egg-biryani",
    name: "Kolkata Egg Biryani",
    region: "Kolkata, West Bengal",
    styleTag: "Classic Aloo",
    image: "/biryanis/kolkata-egg-biryani.jpg",
    vegType: "egg",
    jainFriendly: false,
    spiceLevel: 2,
    allergens: ["egg"],
    price: 249,
    prepMinutes: 16,
    rating: 4.5,
    description:
      "Fragrant yellow-and-white rice pairing spiced golden boiled eggs with Kolkata's signature melt-soft saffron potato and gentle warmth.",
    dishIdByCity: makeDishIds(4),
    restaurantIdByCity: CITY_REST,
  },
  {
    slug: "jain-subz-biryani",
    name: "Jain Subz Saffron Biryani",
    region: "Ahmedabad & Mumbai",
    styleTag: "No Onion · Garlic",
    image: "/biryanis/jain-subz-biryani.jpg",
    vegType: "veg",
    jainFriendly: true,
    spiceLevel: 1,
    allergens: ["tree_nut"],
    price: 269,
    prepMinutes: 18,
    rating: 4.7,
    description:
      "Pure Jain preparation with strictly no onion, garlic, or root vegetables — saffron basmati with sweet corn, green peas, beans, and toasted almonds.",
    dishIdByCity: makeDishIds(5),
    restaurantIdByCity: CITY_REST,
  },
];

export function isBiryaniAllowedForProfile(
  variety: BiryaniVariety,
  diet: "veg" | "jain" | "eggetarian" | "nonveg",
  allergens: string[]
): { allowed: boolean; reason: string | null } {
  const algSet = new Set(allergens.map((a) => a.toLowerCase()));
  const conflict = variety.allergens.filter((a) => algSet.has(a.toLowerCase()));
  if (conflict.length > 0) {
    return { allowed: false, reason: `Contains allergen(s): ${conflict.join(", ")}` };
  }
  if (diet === "jain" && !(variety.vegType === "veg" && variety.jainFriendly)) {
    return { allowed: false, reason: "Not compatible with Jain profile" };
  }
  if (diet === "veg" && variety.vegType !== "veg") {
    return { allowed: false, reason: `Not compatible with veg profile (${variety.vegType})` };
  }
  if (diet === "eggetarian" && variety.vegType === "nonveg") {
    return { allowed: false, reason: "Not compatible with eggetarian profile" };
  }
  return { allowed: true, reason: null };
}
