import { resolveCity } from "../config.js";
import { repo, UserRecord } from "../db/repository.js";
import { searchRestaurantsForUser } from "./commerce.js";

export interface SuggestionBundle {
  meal_slot: string;
  greeting: string;
  weather: { condition: string; tempC: number; hint: string };
  usual: {
    restaurant_id: string;
    restaurant_name: string;
    items: Array<{ dish_id: string; name: string; quantity: number; unit_price: number }>;
    order_count: number;
    last_total: number;
  } | null;
  recommended_prompts: string[];
  featured_restaurants: Array<{
    id: string;
    name: string;
    cuisine: string;
    rating: number;
    eta_minutes: number;
    min_dish_price: number;
  }>;
}

export function getMealSlot(hour: number): { slot: string; cuisineHint: string; label: string } {
  if (hour >= 6 && hour < 11) {
    return { slot: "Breakfast", cuisineHint: "South Indian", label: "Crisp morning fuel" };
  }
  if (hour >= 11 && hour < 16) {
    return { slot: "Lunch", cuisineHint: "North Indian", label: "Fast midday meal" };
  }
  if (hour >= 16 && hour < 19) {
    return { slot: "Evening Chai", cuisineHint: "Street Food", label: "Quick evening bites" };
  }
  if (hour >= 19 && hour < 23) {
    return { slot: "Dinner", cuisineHint: "Biryani", label: "Hearty dinner picks" };
  }
  return { slot: "Late Night", cuisineHint: "Chinese", label: "Late-night cravings" };
}

export function getPreferenceMemory(user: UserRecord): SuggestionBundle["usual"] {
  const pastOrders = repo.listOrdersByUser(user.id, 20).filter((o) => o.status !== "CANCELLED");
  if (pastOrders.length === 0) return null;

  // Group by restaurant + primary dish signature
  const counts = new Map<string, { count: number; order: (typeof pastOrders)[number] }>();
  for (const o of pastOrders) {
    const key = `${o.restaurant_id}:${o.items.map((i) => i.dish_id).sort().join(",")}`;
    const prev = counts.get(key);
    if (prev) {
      prev.count += 1;
    } else {
      counts.set(key, { count: 1, order: o });
    }
  }
  const best = [...counts.values()].sort((a, b) => b.count - a.count || b.order.created_at - a.order.created_at)[0];
  if (!best) return null;
  return {
    restaurant_id: best.order.restaurant_id,
    restaurant_name: best.order.restaurant_name,
    items: best.order.items.map((i) => ({
      dish_id: i.dish_id,
      name: i.name,
      quantity: i.quantity,
      unit_price: i.unit_price,
    })),
    order_count: best.count,
    last_total: best.order.total,
  };
}

export function getSuggestionsForUser(user: UserRecord): SuggestionBundle {
  // India Standard Time (UTC+5:30)
  const istHour = new Date(Date.now() + 5.5 * 60 * 60 * 1000).getUTCHours();
  const meal = getMealSlot(istHour);
  const cityInfo = resolveCity(user.city);
  const usual = getPreferenceMemory(user);

  const search = searchRestaurantsForUser(user, {
    city: user.city,
    cuisine: meal.cuisineHint,
    open_only: true,
    sort: "rating",
    limit: 3,
  });

  const fallback =
    search.restaurants.length > 0
      ? search.restaurants
      : searchRestaurantsForUser(user, { city: user.city, open_only: true, sort: "rating", limit: 3 }).restaurants;

  const dietPrefix = user.diet === "jain" ? "jain " : user.diet === "veg" ? "veg " : "";
  const recommended_prompts = [
    ...(usual ? [`Order my usual from ${usual.restaurant_name}`] : []),
    `Something spicy ${dietPrefix}under ₹300 that arrives in 30 minutes`,
    `Thoda teekha ${dietPrefix}khana under 350 lao`,
    user.diet === "jain" ? "Light Jain dinner under ₹400" : `Top-rated ${meal.cuisineHint.toLowerCase()} for ${meal.slot.toLowerCase()}`,
    "A dessert under ₹150",
  ].slice(0, 4);

  return {
    meal_slot: meal.slot,
    greeting: `${meal.label} in ${cityInfo.name} · ${cityInfo.weather.condition} (${cityInfo.weather.tempC}°C)`,
    weather: cityInfo.weather,
    usual,
    recommended_prompts,
    featured_restaurants: fallback.map((r) => ({
      id: r.id,
      name: r.name,
      cuisine: r.cuisine,
      rating: r.rating,
      eta_minutes: r.eta_minutes,
      min_dish_price: r.min_dish_price,
    })),
  };
}
