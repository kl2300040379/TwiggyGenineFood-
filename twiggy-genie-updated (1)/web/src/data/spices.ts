export interface SpiceInfo {
  id: string;
  name: string;
  hindiName: string;
  origin: string;
  image: string;
  levelMin: number;
  levelMax: number;
  heatLabel: string;
  flavorNotes: string[];
  description: string;
  jainFriendly: boolean;
  pairsWith: string[];
  prompt: string;
}

export const SPICES: SpiceInfo[] = [
  {
    id: "cumin-coriander",
    name: "Roasted Cumin & Coriander",
    hindiName: "Jeera–Dhaniya",
    origin: "Rajasthan & Gujarat",
    image: "/spices/cumin-coriander.jpg",
    levelMin: 0,
    levelMax: 0,
    heatLabel: "Mild · 0/5",
    flavorNotes: ["Nutty", "Earthy", "Comforting"],
    description:
      "Warm toasted cumin and golden coriander seeds bring gentle aroma with zero chilli burn — ideal for light lunches and mild palates.",
    jainFriendly: true,
    pairsWith: ["Jeera Rice", "Rava Upma", "Millet Khichdi"],
    prompt: "Find me mild, comforting food with spice level 0 to 1",
  },
  {
    id: "turmeric",
    name: "Golden Turmeric",
    hindiName: "Haldi",
    origin: "Erode & Sangli",
    image: "/spices/turmeric.jpg",
    levelMin: 1,
    levelMax: 1,
    heatLabel: "Gentle · 1/5",
    flavorNotes: ["Warm", "Slightly Peppery", "Golden"],
    description:
      "Sun-dried Indian turmeric lends its unmistakable amber hue and gentle medicinal warmth to everyday dals, khichdis, and coastal bowls.",
    jainFriendly: true,
    pairsWith: ["Lemon Rice", "Idli Sambar", "Dal Tadka"],
    prompt: "Find me gentle, light dishes around spice level 1",
  },
  {
    id: "garam-masala",
    name: "Cardamom & Garam Masala",
    hindiName: "Elaichi Masala",
    origin: "Kerala & Old Delhi",
    image: "/spices/garam-masala.jpg",
    levelMin: 2,
    levelMax: 2,
    heatLabel: "Aromatic · 2/5",
    flavorNotes: ["Fragrant", "Sweet-Warm", "Rich"],
    description:
      "Green cardamom, cinnamon, and star anise freshly stone-ground for layered fragrance and soft background heat across curries and biryanis.",
    jainFriendly: true,
    pairsWith: ["Paneer Butter Masala", "Veg Dum Biryani", "Kadai Paneer"],
    prompt: "Find me aromatic, mildly spiced dishes around spice level 2",
  },
  {
    id: "black-pepper",
    name: "Tellicherry Black Pepper",
    hindiName: "Kali Mirch",
    origin: "Malabar Coast, Kerala",
    image: "/spices/black-pepper.jpg",
    levelMin: 3,
    levelMax: 3,
    heatLabel: "Medium Kick · 3/5",
    flavorNotes: ["Crisp", "Woody", "Zesty"],
    description:
      "Late-harvest Malabar peppercorns deliver a clean, sharp warmth that builds slowly — classic in South Indian roasts and street snacks.",
    jainFriendly: true,
    pairsWith: ["Vada Pav", "Veg Hakka Noodles", "Sprouts Chaat"],
    prompt: "Find me medium spicy dishes around spice level 3",
  },
  {
    id: "kashmiri-chilli",
    name: "Kashmiri Red Chilli",
    hindiName: "Kashmiri Mirch",
    origin: "Pampore, Kashmir",
    image: "/spices/kashmiri-chilli.jpg",
    levelMin: 4,
    levelMax: 4,
    heatLabel: "Spicy · 4/5",
    flavorNotes: ["Smoky", "Vibrant Red", "Balanced"],
    description:
      "Deep crimson, wrinkled pods prized for rich colour and smoky, rounded heat that lifts dosas, tikka gravies, and spiced biryanis.",
    jainFriendly: true,
    pairsWith: ["Mysore Masala Dosa", "Pav Bhaji", "Paneer Biryani"],
    prompt: "Order something spicy under ₹300 that arrives in 30 minutes",
  },
  {
    id: "guntur-chilli",
    name: "Guntur Fiery Chilli",
    hindiName: "Teekhi Guntur Mirch",
    origin: "Guntur, Andhra Pradesh",
    image: "/spices/guntur-chilli.jpg",
    levelMin: 5,
    levelMax: 5,
    heatLabel: "Extra Fiery · 5/5",
    flavorNotes: ["Intense", "Sharp", "Bold"],
    description:
      "One of India's hottest everyday chillies — bright red heat built for true spice lovers ordering Schezwan bowls, Andhra curries, and fiery fry.",
    jainFriendly: true,
    pairsWith: ["Schezwan Fried Rice", "Chettinad Chicken", "Crab Masala"],
    prompt: "Find me extra spicy fiery dishes at spice level 5",
  },
];

export function getSpiceForLevel(level: number): SpiceInfo {
  const clamped = Math.max(0, Math.min(5, Math.round(level)));
  return SPICES[clamped] ?? SPICES[0];
}
