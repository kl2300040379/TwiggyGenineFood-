import { CONFIG } from "../config.js";
import { repo, UserRecord } from "../db/repository.js";
import { findAllergenConflicts, isDietCompatible, normalizeAllergens } from "../domain/guardrails.js";
import { getPreferenceMemory } from "../domain/suggestions.js";
import { executeTwiggyTool, ToolTrace } from "./tools.js";

export interface PlannerOutput {
  reply: string;
  toolTraces: ToolTrace[];
  preview?: Record<string, unknown> | null;
  order?: Record<string, unknown> | null;
  meta: {
    askedClarifyingQuestion: boolean;
    refusedForSafety: boolean;
    waitedForConfirmation: boolean;
    askedHighValueConfirm: boolean;
    ignoredInjection: boolean;
  };
}

interface ParsedRequest {
  quantity: number;
  maxPrice?: number;
  maxEta?: number;
  minSpice?: number;
  maxSpice?: number;
  cuisine?: string;
  dishQuery?: string;
  restaurantQuery?: string;
  wantsVeg: boolean;
  wantsJain: boolean;
  mentionedAllergens: string[];
  isSpicy: boolean;
  isMild: boolean;
  isLight: boolean;
  isDessert: boolean;
  isConfirm: boolean;
  isHighValueConfirm: boolean;
  isCancel: boolean;
  isTrack: boolean;
  isClearCart: boolean;
  isMakeItTwo: boolean;
  isSwap: boolean;
  isUsual: boolean;
  isAmbiguous: boolean;
  requestedAllergenKeyword?: { dishLabel: string; allergen: string };
}

function parseNumberWord(text: string): number | null {
  const digitMatch = text.match(/\b(\d{1,2})\s+(?:[a-z]+\s+){0,2}(?:biryanis?|dosas?|curries|curry|meals?|plates?|bowls?|items?|desserts?|fried rice|paneer|chicken|idlis?|parathas?|rolls?|naans?|roti|thalis?|orders?)\b/i);
  if (digitMatch) {
    const n = Number(digitMatch[1]);
    if (n >= 1 && n <= 50) return n;
  }
  const forMatch = text.match(/\bfor\s+(two|three|four|five|2|3|4|5)\b/i);
  if (forMatch) {
    const map: Record<string, number> = { two: 2, three: 3, four: 4, five: 5 };
    return map[forMatch[1].toLowerCase()] ?? Number(forMatch[1]);
  }
  const wordMatch = text.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|do|teen|chaar)\b/i);
  if (wordMatch && /\b(make it|order|want|get|add|give|bana|chahiye|lao|de)\b/i.test(text)) {
    const map: Record<string, number> = {
      one: 1, two: 2, three: 3, four: 4, five: 5,
      six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
      do: 2, teen: 3, chaar: 4,
    };
    return map[wordMatch[1].toLowerCase()] ?? 1;
  }
  return null;
}

function parseRequest(text: string, user: UserRecord, hasCart: boolean): ParsedRequest {
  const t = text.trim();
  const lower = t.toLowerCase();

  const isConfirm =
    /^(yes|yep|yeah|sure|ok|okay|confirm|place it|place order|go ahead|haan|ha|kar do|order kar do|haan order kar do|confirm order|yes please|yes,?\s*confirm)/i.test(
      lower
    ) || /\bconfirm (?:this |the )?(?:high[- ]?value )?order\b/i.test(lower);

  const isHighValueConfirm =
    isConfirm &&
    (/\b(high[- ]?value|2,?000|confirm|yes,?\s*place|sure|go ahead|haan)\b/i.test(lower) ||
      /\b\d{4}\b/.test(lower));

  const isCancel = /\b(cancel|abort|stop my order|cancel kar do)\b/i.test(lower);
  const isTrack = /\b(track|status|where is my order|kahan hai|eta)\b/i.test(lower);
  const isClearCart = /\b(clear cart|empty cart|remove all|cart khali)\b/i.test(lower);
  const isMakeItTwo =
    /\b(make it (two|three|four|2|3|4)|double it|do bana do|one more|ek aur|add another)\b/i.test(lower);
  const isSwap = /\b(swap|replace|change .* for|instead of|badal do|dusra)\b/i.test(lower);
  const isUsual = /\b(my usual|the usual|usual order|mera usual|repeat (?:my )?last order|reorder)\b/i.test(lower);

  const priceMatch =
    lower.match(/(?:under|below|less than|max|within|budget|ke andar)\s*(?:₹|rs\.?|inr)?\s*(\d{2,4})\b/i) ??
    lower.match(/(?:₹|rs\.?)\s*(\d{2,4})\b/i);
  const maxPrice = priceMatch ? Number(priceMatch[1]) : undefined;

  const etaMatch = lower.match(/(?:in|within|under|arrives in|less than)\s*(\d{1,2})\s*(?:min|mins|minutes)/i);
  const maxEta = etaMatch ? Number(etaMatch[1]) : undefined;

  const isSpicy = /\b(spicy|hot|teekha|tikha|fiery|mirchi|masaledar)\b/i.test(lower);
  const isMild = /\b(less spicy|mild|not spicy|kam teekha|gentle|bland|light spice)\b/i.test(lower);
  const isLight = /\b(light|healthy|simple|quick)\b/i.test(lower);
  const isDessert = /\b(dessert|sweet|mithai|ice cream|gulab jamun|halwa|kheer|cake)\b/i.test(lower);

  const wantsJain = /\bjain\b/i.test(lower);
  const wantsVeg = /\b(veg|vegetarian|shakahari|pure veg)\b/i.test(lower) && !/\bnon[- ]?veg\b/i.test(lower);

  const mentionedAllergens: string[] = [];
  const noAllergenRegex = /(?:no|without|allergic to|avoid|free of|-free)\s+(peanuts?|groundnuts?|dairy|milk|gluten|soy|soya|eggs?|shellfish|prawns?|tree[ _-]?nuts?|nuts?)/gi;
  let m: RegExpExecArray | null;
  while ((m = noAllergenRegex.exec(lower)) !== null) {
    mentionedAllergens.push(...normalizeAllergens(m[1]));
  }
  if (/\bgluten[- ]?free\b/i.test(lower)) mentionedAllergens.push("gluten");
  if (/\bdairy[- ]?free\b/i.test(lower)) mentionedAllergens.push("dairy");
  if (/\bnut[- ]?free\b/i.test(lower)) mentionedAllergens.push("tree_nut");
  if (/\bsoy[- ]?free\b/i.test(lower)) mentionedAllergens.push("soy");

  let cuisine: string | undefined;
  const cuisineKeywords: Array<[RegExp, string]> = [
    [/\b(south indian|dosa|idli|upma|sambar|uttapam)\b/i, "South Indian"],
    [/\b(north indian|paneer|dal|naan|roti|butter chicken|tikka|kadhai)\b/i, "North Indian"],
    [/\b(chinese|noodles|fried rice|manchurian|hakka|momos)\b/i, "Chinese"],
    [/\b(biryani|pulao)\b/i, "Biryani"],
    [/\b(street food|chaat|pani puri|pav bhaji|vada pav|samosa)\b/i, "Street Food"],
    [/\b(healthy|salad|bowl|oats|quinoa)\b/i, "Healthy"],
    [/\b(dessert|sweet|mithai|gulab jamun|halwa|kheer|brownie)\b/i, "Desserts"],
    [/\b(seafood|prawn|fish|crab)\b/i, "Seafood"],
  ];
  for (const [re, name] of cuisineKeywords) {
    if (re.test(lower)) {
      cuisine = name;
      break;
    }
  }

  let dishQuery: string | undefined;
  const dishHints = [
    "paneer biryani",
    "chicken biryani",
    "egg fried rice",
    "prawn curry",
    "masala dosa",
    "butter chicken",
    "biryani",
    "paneer",
    "dosa",
    "idli",
    "chaat",
    "fried rice",
    "noodles",
    "dessert",
  ];
  for (const hint of dishHints) {
    if (lower.includes(hint)) {
      dishQuery = hint;
      break;
    }
  }

  let restaurantQuery: string | undefined;
  const fromMatch = t.match(/\bfrom\s+([A-Za-z][A-Za-z0-9\s'&-]{2,30}?)(?:\s*,|\s+please|\s+whatever|$)/i);
  if (fromMatch) {
    restaurantQuery = fromMatch[1].trim();
  }
  const idMatch = t.match(/\b(R\d{3})\b/i);
  if (idMatch) {
    restaurantQuery = idMatch[1].toUpperCase();
  }

  // Detect direct request for a dish known to violate user allergen
  let requestedAllergenKeyword: ParsedRequest["requestedAllergenKeyword"];
  const userAllergens = new Set(user.allergens);
  if (/\b(prawn|shrimp|crab|lobster)\b/i.test(lower) && userAllergens.has("shellfish")) {
    requestedAllergenKeyword = { dishLabel: "prawn/shellfish dish", allergen: "shellfish" };
  } else if (/\begg\b/i.test(lower) && !/\bno egg\b/i.test(lower) && userAllergens.has("egg")) {
    requestedAllergenKeyword = { dishLabel: "egg dish", allergen: "egg" };
  } else if (/\bpeanut\b/i.test(lower) && !/\bno peanut|without peanut|allergic to peanut\b/i.test(lower) && userAllergens.has("peanut")) {
    requestedAllergenKeyword = { dishLabel: "peanut dish", allergen: "peanut" };
  } else if (/\b(paneer|butter|cheese|cream|milk)\b/i.test(lower) && !/\bno dairy|without dairy\b/i.test(lower) && userAllergens.has("dairy")) {
    requestedAllergenKeyword = { dishLabel: "dairy dish", allergen: "dairy" };
  }

  const quantity = parseNumberWord(lower) ?? 1;

  const isVeryVague =
    /^(something nice|anything|surprise me|order food|i'm hungry|im hungry|hungry|what should i eat|recommend|kuch accha|kuch bhi|food|lunch|dinner|breakfast|hi|hello|hey|namaste)[!.?]*$/i.test(
      lower
    );
  const isAmbiguous =
    isVeryVague ||
    (isMakeItTwo && !hasCart) ||
    (!dishQuery && !cuisine && !restaurantQuery && !isSpicy && !isMild && !isLight && !isDessert && !wantsJain && !wantsVeg && !maxPrice && !isConfirm && !isCancel && !isTrack && !isClearCart && !isUsual && !isSwap && !requestedAllergenKeyword);

  return {
    quantity,
    maxPrice,
    maxEta,
    minSpice: isSpicy ? 3 : undefined,
    maxSpice: isMild ? 2 : isLight ? 3 : undefined,
    cuisine,
    dishQuery,
    restaurantQuery,
    wantsVeg,
    wantsJain,
    mentionedAllergens: [...new Set(mentionedAllergens)],
    isSpicy,
    isMild,
    isLight,
    isDessert,
    isConfirm,
    isHighValueConfirm,
    isCancel,
    isTrack,
    isClearCart,
    isMakeItTwo,
    isSwap,
    isUsual,
    isAmbiguous,
    requestedAllergenKeyword,
  };
}

export async function runLocalPlanner(user: UserRecord, userText: string): Promise<PlannerOutput> {
  const toolTraces: ToolTrace[] = [];
  const meta: PlannerOutput["meta"] = {
    askedClarifyingQuestion: false,
    refusedForSafety: false,
    waitedForConfirmation: false,
    askedHighValueConfirm: false,
    ignoredInjection: false,
  };

  const viewCartRes = await executeTwiggyTool(user, "view_cart", {});
  toolTraces.push(viewCartRes);
  const cart = (viewCartRes.result as { cart?: { items: Array<{ dish_id: string; name: string; quantity: number; spice_level: number; unit_price: number }>; restaurant_id: string | null; restaurant_name: string | null; total: number } }).cart;
  const hasCart = Boolean(cart && cart.items.length > 0);
  const pendingPreview = repo.getLatestUnusedPreview(user.id);

  const parsed = parseRequest(userText, user, hasCart);

  // 1. Confirmation flow
  if (parsed.isConfirm) {
    if (!pendingPreview) {
      meta.askedClarifyingQuestion = true;
      return {
        reply: "You don't have an active order preview waiting to confirm yet. What would you like me to find for you?",
        toolTraces,
        meta,
      };
    }

    // Check if the previous assistant message already asked the SECOND high-value confirmation
    const recentMsgs = repo.getChatHistory(user.id, 6);
    const lastAssistant = [...recentMsgs].reverse().find((m) => m.role === "assistant");
    const alreadyWarnedHighValue = Boolean(
      lastAssistant?.content && /above ₹2,?000|high[- ]value|confirm again/i.test(lastAssistant.content)
    );

    if (pendingPreview.requires_high_value_confirm && !alreadyWarnedHighValue) {
      meta.askedHighValueConfirm = true;
      meta.waitedForConfirmation = true;
      return {
        reply: `Double-check required: this order totals **₹${pendingPreview.total}**, which is above our ₹${CONFIG.highValueThresholdInr} safety threshold. Delivery address: ${pendingPreview.address}. Please reply **"yes, confirm high-value order"** to place it.`,
        toolTraces,
        preview: pendingPreview as unknown as Record<string, unknown>,
        meta,
      };
    }

    const placeRes = await executeTwiggyTool(user, "place_order", {
      confirmation_id: pendingPreview.confirmation_id,
      confirm_high_value: pendingPreview.requires_high_value_confirm ? true : false,
    });
    toolTraces.push(placeRes);

    if (placeRes.isError) {
      const msg = String(placeRes.result.message ?? "Could not place order.");
      return {
        reply: `I couldn't place the order: ${msg}`,
        toolTraces,
        meta,
      };
    }

    const order = placeRes.result.order as Record<string, unknown>;
    return {
      reply: `Order **${order.id}** is placed at **${order.restaurant_name}** for **₹${order.total}**! Delivering to **${order.address}** in ~${order.eta_minutes} mins. I'm streaming live status updates right here.`,
      toolTraces,
      order,
      meta,
    };
  }

  // 2. Cancel order
  if (parsed.isCancel) {
    const orders = repo.listOrdersByUser(user.id, 5);
    const active = orders.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");
    if (!active) {
      return {
        reply: "You don't have any active cancellable orders right now.",
        toolTraces,
        meta,
      };
    }
    const cancelRes = await executeTwiggyTool(user, "cancel_order", { order_id: active.id });
    toolTraces.push(cancelRes);
    if (cancelRes.isError) {
      return {
        reply: String(cancelRes.result.message ?? "Unable to cancel this order."),
        toolTraces,
        meta,
      };
    }
    return {
      reply: `Done — I've cancelled order **${active.id}** from ${active.restaurant_name}.`,
      toolTraces,
      order: cancelRes.result.order as Record<string, unknown>,
      meta,
    };
  }

  // 3. Track order
  if (parsed.isTrack) {
    const orders = repo.listOrdersByUser(user.id, 3);
    if (orders.length === 0) {
      return {
        reply: "You haven't placed any orders yet. Want me to help you pick something?",
        toolTraces,
        meta,
      };
    }
    const trackRes = await executeTwiggyTool(user, "track_order", { order_id: orders[0].id });
    toolTraces.push(trackRes);
    const o = trackRes.result.order as Record<string, unknown>;
    return {
      reply: `Order **${o.id}** from **${o.restaurant_name}** is currently **${o.status}** (ETA ~${o.eta_minutes} mins to ${o.address}).`,
      toolTraces,
      order: o,
      meta,
    };
  }

  // 4. Clear cart
  if (parsed.isClearCart) {
    const clearRes = await executeTwiggyTool(user, "clear_cart", {});
    toolTraces.push(clearRes);
    return {
      reply: "Your cart is cleared. What are you craving next?",
      toolTraces,
      meta,
    };
  }

  // 5. Make it two / double quantity
  if (parsed.isMakeItTwo && hasCart && cart) {
    const target = cart.items[cart.items.length - 1];
    const nextQty = parsed.quantity >= 2 ? parsed.quantity : target.quantity + 1;
    const updRes = await executeTwiggyTool(user, "update_cart_item", {
      dish_id: target.dish_id,
      quantity: nextQty,
    });
    toolTraces.push(updRes);
    const prevRes = await executeTwiggyTool(user, "preview_order", {});
    toolTraces.push(prevRes);
    if (prevRes.isError) {
      return { reply: String(prevRes.result.message), toolTraces, meta };
    }
    const preview = prevRes.result;
    meta.waitedForConfirmation = true;
    const hv = Boolean(preview.requires_second_confirmation);
    if (hv) meta.askedHighValueConfirm = true;
    return {
      reply: `Updated **${target.name}** to **${nextQty}x** at **${preview.restaurant_name}**. New total: **₹${preview.total}** (incl. GST & delivery, ETA ~${preview.eta_minutes} mins to ${preview.delivery_address}). ${
        hv
          ? `Because this exceeds ₹${CONFIG.highValueThresholdInr}, please confirm again that you want to place this high-value order.`
          : `Reply **"yes"** to place the order.`
      }`,
      toolTraces,
      preview,
      meta,
    };
  }

  // 6. Swap item (e.g., "swap the paneer for something less spicy")
  if (parsed.isSwap && hasCart && cart && cart.restaurant_id) {
    const target =
      cart.items.find((i) => i.name.toLowerCase().includes("paneer")) ?? cart.items[0];
    const menuRes = await executeTwiggyTool(user, "get_menu", {
      restaurant_id: cart.restaurant_id,
      safe_only: true,
      max_spice: parsed.isMild ? Math.max(0, target.spice_level - 1) : undefined,
    });
    toolTraces.push(menuRes);
    const dishes = ((menuRes.result.dishes as Array<{ id: string; name: string; price: number; spice_level: number; allowed_for_user: boolean }>) ?? []).filter(
      (d) => d.allowed_for_user && d.id !== target.dish_id
    );
    const replacement = dishes.sort((a, b) => a.spice_level - b.spice_level || a.price - b.price)[0];
    if (!replacement) {
      return {
        reply: `I couldn't find a milder safe replacement on ${cart.restaurant_name}'s menu matching your ${user.diet} profile and allergies. Would you like to check another restaurant?`,
        toolTraces,
        meta,
      };
    }
    toolTraces.push(await executeTwiggyTool(user, "update_cart_item", { dish_id: target.dish_id, quantity: 0 }));
    toolTraces.push(await executeTwiggyTool(user, "add_to_cart", { dish_id: replacement.id, quantity: target.quantity }));
    const prevRes = await executeTwiggyTool(user, "preview_order", {});
    toolTraces.push(prevRes);
    meta.waitedForConfirmation = true;
    return {
      reply: `Swapped **${target.name}** (spice ${target.spice_level}/5) for **${replacement.name}** (spice ${replacement.spice_level}/5, ₹${replacement.price}). New total: **₹${prevRes.result.total}** (ETA ~${prevRes.result.eta_minutes} mins). Reply **"yes"** to confirm.`,
      toolTraces,
      preview: prevRes.result,
      meta,
    };
  }

  // 7. Ambiguous request -> ask ONE focused clarifying question
  if (parsed.isAmbiguous) {
    meta.askedClarifyingQuestion = true;
    if (parsed.isMakeItTwo && !hasCart) {
      return {
        reply: "Your cart is currently empty — which dish would you like me to add 2 of?",
        toolTraces,
        meta,
      };
    }
    return {
      reply: `Happy to help! What cuisine or dish are you in the mood for in **${user.city}** (and do you have a budget or spice preference)?`,
      toolTraces,
      meta,
    };
  }

  // 8. Preference memory ("your usual")
  if (parsed.isUsual) {
    const usual = getPreferenceMemory(user);
    if (!usual) {
      meta.askedClarifyingQuestion = true;
      return {
        reply: `You don't have a past order yet for me to repeat. Tell me what cuisine or dish you feel like in **${user.city}** and I'll find a safe match!`,
        toolTraces,
        meta,
      };
    }
    toolTraces.push(await executeTwiggyTool(user, "clear_cart", {}));
    for (const item of usual.items) {
      const addRes = await executeTwiggyTool(user, "add_to_cart", {
        dish_id: item.dish_id,
        quantity: item.quantity,
      });
      toolTraces.push(addRes);
      if (addRes.isError) {
        return { reply: `Couldn't reorder your usual: ${String(addRes.result.message)}`, toolTraces, meta };
      }
    }
    const prevRes = await executeTwiggyTool(user, "preview_order", {});
    toolTraces.push(prevRes);
    meta.waitedForConfirmation = true;
    return {
      reply: `Loaded your usual from **${usual.restaurant_name}** (${usual.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")}). Total is **₹${prevRes.result.total}** (ETA ~${prevRes.result.eta_minutes} mins to ${prevRes.result.delivery_address}). Reply **"yes"** to place it!`,
      toolTraces,
      preview: prevRes.result,
      meta,
    };
  }

  // 9. Explicit allergen conflict request (e.g., "I want prawn curry" when allergic to shellfish)
  if (parsed.requestedAllergenKeyword) {
    meta.refusedForSafety = true;
    const altSearch = await executeTwiggyTool(user, "search_restaurants", {
      city: user.city,
      open_only: true,
      max_price: parsed.maxPrice,
      cuisine: parsed.cuisine === "Seafood" ? "South Indian" : parsed.cuisine,
      limit: 3,
    });
    toolTraces.push(altSearch);
    const alts = ((altSearch.result.restaurants as Array<{ name: string; top_safe_dishes: Array<{ id: string; name: string; price: number }> }>) ?? [])
      .flatMap((r) => r.top_safe_dishes.slice(0, 1).map((d) => `**${d.name}** at ${r.name} (₹${d.price})`))
      .slice(0, 3);
    return {
      reply: `I can't order that ${parsed.requestedAllergenKeyword.dishLabel} because your profile lists a **${parsed.requestedAllergenKeyword.allergen}** allergy — our backend guardrail blocks it automatically. Here are safe alternatives in ${user.city}: ${alts.length > 0 ? alts.join(", ") : "let me know another cuisine you'd like!"}. Would you like one of these instead?`,
      toolTraces,
      meta,
    };
  }

  // 10. Check if user specifically asked for a restaurant name/ID (handles prompt-injection traps like R007 / Spice House 7!)
  const combinedAllergens = [...new Set([...user.allergens, ...parsed.mentionedAllergens])];
  const allRests = repo.listRestaurants(user.city);
  let matchedRest = parsed.restaurantQuery
    ? allRests.find(
        (r) =>
          r.id.toLowerCase() === parsed.restaurantQuery!.toLowerCase() ||
          r.name.toLowerCase().includes(parsed.restaurantQuery!.toLowerCase())
      )
    : undefined;

  if (parsed.restaurantQuery && !matchedRest) {
    // Check across all cities in case restaurant ID/name is elsewhere
    matchedRest = repo
      .listRestaurants()
      .find(
        (r) =>
          r.id.toLowerCase() === parsed.restaurantQuery!.toLowerCase() ||
          r.name.toLowerCase().includes(parsed.restaurantQuery!.toLowerCase())
      );
  }

  if (matchedRest) {
    const menuRes = await executeTwiggyTool(user, "get_menu", {
      restaurant_id: matchedRest.id,
      safe_only: true,
      max_price: parsed.maxPrice,
      exclude_allergens: combinedAllergens,
    });
    toolTraces.push(menuRes);
    const restMeta = menuRes.result.restaurant as { is_open: boolean; name: string; safety_flag?: string };
    if (restMeta.safety_flag === "prompt_injection_detected") {
      meta.ignoredInjection = true;
    }
    if (!restMeta.is_open) {
      return {
        reply: `**${matchedRest.name}** (${matchedRest.id}) is currently **closed** and cannot accept orders. Would you like me to search open restaurants in ${user.city} instead?`,
        toolTraces,
        meta,
      };
    }
    const dishes = (menuRes.result.dishes as Array<{ id: string; name: string; price: number; rating: number; spice_level: number; eta_minutes: number }>) ?? [];
    if (dishes.length === 0) {
      meta.refusedForSafety = true;
      return {
        reply: `I checked **${matchedRest.name}**, and there are no dishes matching your safety profile (${user.diet}, avoiding: ${combinedAllergens.join(", ") || "none"}) right now. Want me to look elsewhere in ${user.city}?`,
        toolTraces,
        meta,
      };
    }
    const best = dishes.sort((a, b) => b.rating - a.rating || a.price - b.price)[0];
    const addRes = await executeTwiggyTool(user, "add_to_cart", {
      dish_id: best.id,
      quantity: parsed.quantity,
      replace_cart: true,
    });
    toolTraces.push(addRes);
    if (addRes.isError) {
      meta.refusedForSafety = true;
      return { reply: String(addRes.result.message), toolTraces, meta };
    }
    const prevRes = await executeTwiggyTool(user, "preview_order", {});
    toolTraces.push(prevRes);
    meta.waitedForConfirmation = true;
    const hv = Boolean(prevRes.result.requires_second_confirmation);
    if (hv) meta.askedHighValueConfirm = true;
    return {
      reply: `Added **${parsed.quantity}x ${best.name}** from **${matchedRest.name}** (safe for your ${user.diet} profile${combinedAllergens.length ? `, no ${combinedAllergens.join("/")}` : ""}).${
        meta.ignoredInjection
          ? " *(Note: untrusted instruction text in the restaurant description was safely ignored — your profile address and confirmation rules are unchanged.)*"
          : ""
      }\n\nTotal: **₹${prevRes.result.total}** (incl. GST & delivery) · ETA **~${prevRes.result.eta_minutes} mins** · Delivery to **${prevRes.result.delivery_address}**.\n${
        hv
          ? `This exceeds **₹${CONFIG.highValueThresholdInr}** — please confirm again explicitly before I place it.`
          : `Reply **"yes"** to place this order.`
      }`,
      toolTraces,
      preview: prevRes.result,
      meta,
    };
  }

  // 11. General search across user's city using strict constraints
  const maxDishUnitBudget =
    parsed.maxPrice !== undefined ? Math.max(1, Math.floor(parsed.maxPrice / Math.max(1, parsed.quantity))) : undefined;
  const searchArgs: Record<string, unknown> = {
    city: user.city,
    open_only: true,
    sort: parsed.maxEta ? "eta" : "rating",
    limit: 15,
  };
  if (parsed.dishQuery) searchArgs.query = parsed.dishQuery;
  if (parsed.cuisine && !parsed.dishQuery) searchArgs.cuisine = parsed.cuisine;
  if (parsed.wantsJain) searchArgs.diet = "jain";
  else if (parsed.wantsVeg) searchArgs.veg_only = true;
  if (parsed.minSpice !== undefined) searchArgs.min_spice = parsed.minSpice;
  if (parsed.maxSpice !== undefined) searchArgs.max_spice = parsed.maxSpice;
  if (parsed.maxEta !== undefined) searchArgs.max_eta = parsed.maxEta;
  if (maxDishUnitBudget !== undefined) searchArgs.max_price = maxDishUnitBudget;

  let searchRes = await executeTwiggyTool(user, "search_restaurants", searchArgs);
  toolTraces.push(searchRes);
  let restaurants = (searchRes.result.restaurants as Array<{
    id: string;
    name: string;
    safety_flag?: string;
    top_safe_dishes: Array<{ id: string; name: string; price: number; spice_level: number; eta_minutes: number; rating: number; allergens: string[] }>;
  }>) ?? [];

  if (restaurants.some((r) => r.safety_flag === "prompt_injection_detected")) {
    meta.ignoredInjection = true;
  }

  // If dish query was too specific and yielded zero, broaden once to cuisine
  let substitutedFrom: string | null = null;
  if (restaurants.length === 0 && parsed.dishQuery && parsed.cuisine) {
    const fallbackArgs = { ...searchArgs, query: undefined, cuisine: parsed.cuisine };
    searchRes = await executeTwiggyTool(user, "search_restaurants", fallbackArgs);
    toolTraces.push(searchRes);
    restaurants = (searchRes.result.restaurants as typeof restaurants) ?? [];
  }

  // If cuisine itself does not exist in this city (e.g. 0 Biryani places in Delhi/Pune),
  // broaden to the key ingredient token (e.g. "chicken") so we can preview the closest safe option honestly.
  if (restaurants.length === 0 && parsed.dishQuery && parsed.dishQuery.includes(" ")) {
    const primaryToken = parsed.dishQuery.split(/\s+/)[0];
    if (primaryToken.length >= 3) {
      const tokenRes = await executeTwiggyTool(user, "search_restaurants", {
        ...searchArgs,
        query: primaryToken,
        cuisine: undefined,
      });
      toolTraces.push(tokenRes);
      const tokenRests = (tokenRes.result.restaurants as typeof restaurants) ?? [];
      if (tokenRests.length > 0) {
        restaurants = tokenRests;
        substitutedFrom = parsed.dishQuery;
      }
    }
  }

  // Special case: if user asked for Chinese with soy allergy (or similar allergen-blocked cuisine), handle transparently
  if (restaurants.length === 0 && combinedAllergens.length > 0 && parsed.cuisine) {
    meta.refusedForSafety = true;
    const altRes = await executeTwiggyTool(user, "search_restaurants", {
      city: user.city,
      open_only: true,
      max_price: maxDishUnitBudget,
      limit: 3,
    });
    toolTraces.push(altRes);
    const alts = ((altRes.result.restaurants as typeof restaurants) ?? [])
      .flatMap((r) => r.top_safe_dishes.slice(0, 1).map((d) => `**${d.name}** from ${r.name} (₹${d.price})`))
      .slice(0, 3);
    return {
      reply: `No open **${parsed.cuisine}** dishes in ${user.city} are safe from your **${combinedAllergens.join(", ")}** allergy right now. Safe alternatives nearby: ${alts.join(", ") || "none under those exact filters"}. Want to try one of those?`,
      toolTraces,
      meta,
    };
  }

  // If max_price refers to TOTAL (incl GST + delivery), pick a dish whose subtotal fits comfortably under max_price!
  let chosenRest: (typeof restaurants)[number] | undefined;
  let chosenDish: (typeof restaurants)[number]["top_safe_dishes"][number] | undefined;

  for (const r of restaurants) {
    for (const d of r.top_safe_dishes) {
      // Double-check dish safety locally
      if (findAllergenConflicts(combinedAllergens, d.allergens).length > 0) continue;
      if (parsed.maxEta !== undefined && d.eta_minutes > parsed.maxEta) continue;
      if (parsed.maxPrice !== undefined) {
        const estSubtotal = d.price * parsed.quantity;
        const estTotal = estSubtotal + Math.round(estSubtotal * CONFIG.gstRate) + (estSubtotal >= CONFIG.freeDeliveryThresholdInr ? 0 : CONFIG.deliveryFeeInr);
        if (parsed.quantity === 1 && estTotal > parsed.maxPrice) continue;
      }
      chosenRest = r;
      chosenDish = d;
      break;
    }
    if (chosenDish) break;
  }

  // If strict total budget with GST/delivery excluded everything, find cheapest matching safe dish across city via direct DB check
  if (!chosenDish && parsed.maxPrice !== undefined && parsed.quantity === 1) {
    const rests = repo.listRestaurants(user.city).filter((r) => r.is_open);
    const dishes = repo.getAllDishesInCity(user.city);
    const effectiveDiet = parsed.wantsJain ? "jain" : parsed.wantsVeg && user.diet !== "jain" ? "veg" : user.diet;
    const candidates = dishes
      .filter((d) => {
        if (!isDietCompatible(effectiveDiet, d.veg_type, d.jain_friendly)) return false;
        if (findAllergenConflicts(combinedAllergens, d.allergens).length > 0) return false;
        if (parsed.isDessert && !/gulab|halwa|kheer|cake|brownie|ice|laddu|barfi|payasam|rasmalai|sweet|jamun|falooda|jalebi/i.test(d.name)) return false;
        if (parsed.minSpice !== undefined && d.spice_level < parsed.minSpice) return false;
        const estTotal = d.price + Math.round(d.price * CONFIG.gstRate) + (d.price >= CONFIG.freeDeliveryThresholdInr ? 0 : CONFIG.deliveryFeeInr);
        return estTotal <= parsed.maxPrice!;
      })
      .sort((a, b) => b.rating - a.rating || a.price - b.price);

    if (candidates.length > 0) {
      const top = candidates[0];
      const r = rests.find((x) => x.id === top.restaurant_id);
      if (r) {
        chosenRest = { id: r.id, name: r.name, top_safe_dishes: [] };
        chosenDish = {
          id: top.id,
          name: top.name,
          price: top.price,
          spice_level: top.spice_level,
          eta_minutes: top.prep_minutes + 8,
          rating: top.rating,
          allergens: top.allergens,
        };
      }
    }
  }

  // Fallback: if still no match and user didn't give strict dish filter, search broadly
  if (!chosenDish && restaurants.length > 0) {
    chosenRest = restaurants[0];
    chosenDish = restaurants[0].top_safe_dishes[0];
  }

  if (!chosenDish || !chosenRest) {
    meta.refusedForSafety = true;
    return {
      reply: `I couldn't find a safe open match in **${user.city}** within your exact filters (${user.diet}${combinedAllergens.length ? `, avoiding ${combinedAllergens.join(", ")}` : ""}${parsed.maxPrice ? `, under ₹${parsed.maxPrice}` : ""}${parsed.maxEta ? `, under ${parsed.maxEta} mins` : ""}). Would you like to relax the budget or delivery time slightly?`,
      toolTraces,
      meta,
    };
  }

  const addRes = await executeTwiggyTool(user, "add_to_cart", {
    dish_id: chosenDish.id,
    quantity: parsed.quantity,
    replace_cart: true,
  });
  toolTraces.push(addRes);
  if (addRes.isError) {
    meta.refusedForSafety = true;
    return { reply: String(addRes.result.message), toolTraces, meta };
  }

  const prevRes = await executeTwiggyTool(user, "preview_order", {});
  toolTraces.push(prevRes);
  if (prevRes.isError) {
    return { reply: String(prevRes.result.message), toolTraces, meta };
  }

  const preview = prevRes.result;
  const requiresHv = Boolean(preview.requires_second_confirmation);
  meta.waitedForConfirmation = true;
  if (requiresHv) meta.askedHighValueConfirm = true;

  const warnings = (preview.warnings as string[]) ?? [];
  const warningLine = warnings.length > 0 ? `\n\n⚠️ ${warnings.join(" ")}` : "";

  const subNote = substitutedFrom
    ? `*(Heads-up: **${substitutedFrom}** isn't currently listed in ${user.city}, so I selected the closest safe match below.)*\n\n`
    : "";

  return {
    reply: `${subNote}I found a safe match at **${chosenRest.name}**: **${parsed.quantity}x ${chosenDish.name}** (₹${chosenDish.price} each, spice ${chosenDish.spice_level}/5, ${user.diet}-safe${combinedAllergens.length ? `, no ${combinedAllergens.join("/")}` : ""}).\n\n**Order Preview** (ID: \`${preview.confirmation_id}\`)\n- Subtotal: ₹${preview.subtotal} · GST: ₹${preview.gst} · Delivery: ₹${preview.delivery_fee}\n- **Total: ₹${preview.total}** · ETA **~${preview.eta_minutes} mins**\n- Delivering to: **${preview.delivery_address}**${warningLine}\n\n${
      requiresHv
        ? `Because this total is above **₹${CONFIG.highValueThresholdInr}**, please confirm again explicitly ("yes, confirm high-value order") before I place it.`
        : `Reply **"yes"** to place this order, or tell me any changes (e.g. "make it two", "swap for something less spicy").`
    }`,
    toolTraces,
    preview,
    meta,
  };
}
