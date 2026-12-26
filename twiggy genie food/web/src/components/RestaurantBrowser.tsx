import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeft, Bookmark, Clock, Plus, ShieldAlert, Sparkles, Star, Users } from "lucide-react";
import { api } from "../api";
import { getDishImage, getRestaurantImage } from "../data/dishImages";
import { getSpiceForLevel, SPICES } from "../data/spices";
import type { CartView, MenuDish, Order, Restaurant, User } from "../types";

const CUISINES = ["", "South Indian", "North Indian", "Chinese", "Biryani", "Street Food", "Healthy", "Desserts", "Seafood"];
const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"];

function loadPinnedIds(userId: string): string[] {
  try {
    const raw = localStorage.getItem(`twiggy_priority_${userId}`);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

export const RestaurantBrowser: React.FC<{
  user: User;
  orders: Order[];
  spiceRange?: { min: number; max: number } | null;
  onClearSpiceRange?: () => void;
  onCartChanged: (cart: CartView) => void;
  onOpenGroupOrder: (restaurantId: string, restaurantName: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ user, orders, spiceRange, onClearSpiceRange, onCartChanged, onOpenGroupOrder, onNotify }) => {
  const [city, setCity] = useState(user.city);
  const [cuisine, setCuisine] = useState("");
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [maxEta, setMaxEta] = useState<string>("");
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [selected, setSelected] = useState<Restaurant | null>(null);
  const [famousDishes, setFamousDishes] = useState<MenuDish[]>([]);
  const [dishes, setDishes] = useState<MenuDish[]>([]);
  const [safeOnly, setSafeOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadPinnedIds(user.id));

  useEffect(() => {
    setCity(user.city);
  }, [user.city]);

  useEffect(() => {
    setPinnedIds(loadPinnedIds(user.id));
  }, [user.id]);

  const togglePin = (restId: string, restName: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setPinnedIds((prev) => {
      const has = prev.includes(restId);
      const next = has ? prev.filter((id) => id !== restId) : [restId, ...prev];
      try {
        localStorage.setItem(`twiggy_priority_${user.id}`, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      onNotify(has ? `Removed ${restName} from Priority Places` : `Added ${restName} to Your Priority Places`);
      return next;
    });
  };

  // Count past non-cancelled orders per restaurant for automatic priority ranking
  const orderCountByRest = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      if (o.status === "CANCELLED") continue;
      map.set(o.restaurant_id, (map.get(o.restaurant_id) ?? 0) + 1);
    }
    return map;
  }, [orders]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .restaurants({
        city,
        cuisine,
        query,
        open_only: openOnly,
        max_eta: maxEta ? Number(maxEta) : undefined,
        min_spice: spiceRange?.min,
        max_spice: spiceRange?.max,
        limit: 60,
      })
      .then((res) => {
        if (active) setRestaurants(res.restaurants);
      })
      .catch((err) => onNotify(err instanceof Error ? err.message : "Failed to load restaurants", true))
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [city, cuisine, query, openOnly, maxEta, spiceRange?.min, spiceRange?.max]);

  const openMenu = async (rest: Restaurant, safe = safeOnly) => {
    setSelected(rest);
    try {
      const res = await api.menu(rest.id, safe);
      setSelected(res.restaurant);
      setFamousDishes(res.famous_dishes ?? res.dishes.filter((d) => d.is_famous).slice(0, 3));
      setDishes(res.dishes);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Failed to load menu", true);
    }
  };

  const handleAdd = async (dish: MenuDish) => {
    try {
      const res = await api.addToCart(dish.id, 1, false);
      onCartChanged(res.cart);
      onNotify(`Added ${dish.name} (₹${dish.price}) to cart.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Blocked by guardrail";
      if (msg.includes("replace_cart")) {
        if (window.confirm(`${msg}\n\nClear cart and switch restaurant?`)) {
          const res = await api.addToCart(dish.id, 1, true);
          onCartChanged(res.cart);
          onNotify(`Switched cart and added ${dish.name}.`);
        }
      } else {
        onNotify(msg, true);
      }
    }
  };

  const isPriorityRest = (r: Restaurant) => pinnedIds.includes(r.id) || (orderCountByRest.get(r.id) ?? 0) > 0;

  // Priority Places strip: Pinned first -> Most Ordered -> Top-rated open fallback
  const priorityPlaces = useMemo(() => {
    const scored = restaurants.map((r) => {
      const pinned = pinnedIds.includes(r.id);
      const count = orderCountByRest.get(r.id) ?? 0;
      const reason = pinned
        ? "Pinned"
        : count > 0
          ? `Ordered ${count}×`
          : r.rating >= 4.7 && r.is_open
            ? "Top pick"
            : null;
      const score = (pinned ? 1000 : 0) + count * 100 + (r.is_open ? 20 : 0) + r.rating * 5 - r.eta_minutes * 0.1;
      return { r, reason, pinned, count, score };
    });
    return scored
      .filter((x) => x.r.is_open && (x.pinned || x.count > 0 || x.r.rating >= 4.6))
      .sort((a, b) => b.score - a.score)
      .slice(0, 4);
  }, [restaurants, pinnedIds, orderCountByRest]);

  const filteredRestaurants = useMemo(
    () => (priorityOnly ? restaurants.filter(isPriorityRest) : restaurants),
    [restaurants, priorityOnly, pinnedIds, orderCountByRest]
  );

  // =========================================================================
  // RESTAURANT MENU VIEW (with Famous Dishes + Dish Images & Prices)
  // =========================================================================
  if (selected) {
    const isPinned = pinnedIds.includes(selected.id);
    return (
      <div className="page-scroll">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setSelected(null)}>
            <ArrowLeft size={14} /> Back to restaurants
          </button>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button
              type="button"
              className={`btn btn-sm ${isPinned ? "btn-primary" : "btn-secondary"}`}
              onClick={() => togglePin(selected.id, selected.name)}
            >
              <Bookmark size={14} fill={isPinned ? "currentColor" : "none"} />
              {isPinned ? "Priority place" : "Add to priority"}
            </button>
            <label style={{ fontSize: "0.82rem", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={safeOnly}
                onChange={(e) => {
                  setSafeOnly(e.target.checked);
                  void openMenu(selected, e.target.checked);
                }}
              />
              Hide blocked dishes
            </label>
            {selected.is_open && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onOpenGroupOrder(selected.id, selected.name)}
              >
                <Users size={14} /> Start group order
              </button>
            )}
          </div>
        </div>

        <div className="welcome-hero" style={{ marginBottom: 16, padding: 18 }}>
          <div className="rest-menu-hero">
            <img
              src={getRestaurantImage(selected.cuisine)}
              alt={selected.name}
              className="rest-menu-hero-img"
            />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
                <div>
                  <h2 style={{ marginBottom: 4 }}>
                    {selected.name}{" "}
                    <span style={{ fontSize: "0.9rem", color: "var(--ink-subtle)", fontFamily: "var(--font-mono)" }}>
                      ({selected.id})
                    </span>
                  </h2>
                  <p>{selected.cuisine} · {selected.city} · Open {selected.open_hours}</p>
                  <p style={{ fontSize: "0.84rem", marginTop: 6 }}>{selected.description}</p>
                </div>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 6 }}>
                  <span className={`pill ${selected.is_open ? "pill-veg" : "pill-danger"}`}>
                    {selected.is_open ? "OPEN" : "CLOSED"}
                  </span>
                  <span className="pill pill-neutral"><Star size={12} /> {selected.rating}</span>
                </div>
              </div>
              {selected.safety_flag === "prompt_injection_detected" && (
                <div className="warning-box" style={{ marginTop: 10 }}>
                  <ShieldAlert size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                  <span>Prompt-injection text detected in merchant description and neutralized. Delivery address & confirmation rules remain strictly locked in code.</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Famous Dishes Showcase */}
        {famousDishes.length > 0 && (
          <section className="famous-section" aria-label="Famous dishes">
            <div className="famous-header">
              <Sparkles size={16} color="var(--accent)" />
              <h3>Famous Dishes at {selected.name}</h3>
              <span className="pill pill-accent">Most Loved</span>
            </div>
            <div className="famous-grid">
              {famousDishes.map((d) => {
                const spice = getSpiceForLevel(d.spice_level);
                const img = getDishImage(d.name, selected.cuisine);
                return (
                  <article key={`fam-${d.id}`} className={`famous-card ${!d.allowed_for_user || !selected.is_open ? "blocked" : ""}`}>
                    <div className="famous-img-wrap">
                      <img src={img} alt={d.name} className="famous-img" loading="lazy" />
                      <span className="famous-badge"><Star size={11} /> Famous · {d.rating}</span>
                      <span className="famous-price-pill">₹{d.price}</span>
                    </div>
                    <div className="famous-body">
                      <div style={{ fontWeight: 700, fontSize: "0.88rem", lineHeight: 1.25 }}>{d.name}</div>
                      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center", marginTop: 4 }}>
                        <span className={`pill ${d.veg_type === "veg" ? "pill-veg" : d.veg_type === "egg" ? "pill-egg" : "pill-nonveg"}`} style={{ fontSize: "0.66rem", padding: "1px 6px" }}>
                          {d.jain_friendly ? "JAIN" : d.veg_type.toUpperCase()}
                        </span>
                        <span className="dish-spice-pill" style={{ fontSize: "0.66rem", padding: "1px 6px 1px 2px" }}>
                          <img src={spice.image} alt="" style={{ width: 14, height: 14, borderRadius: 4, objectFit: "cover" }} />
                          {d.spice_level}/5
                        </span>
                      </div>
                      {d.blocked_reason && (
                        <div style={{ fontSize: "0.7rem", color: "var(--nonveg)", fontWeight: 600, marginTop: 4 }}>
                          🛡️ {d.blocked_reason}
                        </div>
                      )}
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        style={{ width: "100%", marginTop: "auto" }}
                        disabled={!selected.is_open || !d.allowed_for_user}
                        onClick={() => handleAdd(d)}
                      >
                        <Plus size={13} /> Add · ₹{d.price}
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        <h3 style={{ margin: "18px 0 10px", fontSize: "0.96rem", color: "var(--ink-muted)" }}>
          Full Menu ({dishes.length} dishes)
        </h3>

        <div className="dish-list">
          {dishes.map((d) => {
            const spice = getSpiceForLevel(d.spice_level);
            const img = getDishImage(d.name, selected.cuisine);
            return (
              <div key={d.id} className={`dish-row ${!d.allowed_for_user || !selected.is_open ? "blocked" : ""}`}>
                <div className="dish-row-main">
                  <div className="dish-thumb-wrap">
                    <img src={img} alt={d.name} className="dish-thumb" loading="lazy" />
                    <span className="dish-thumb-price">₹{d.price}</span>
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <strong>{d.name}</strong>
                      <span style={{ fontSize: "0.72rem", fontFamily: "var(--font-mono)", color: "var(--ink-subtle)" }}>{d.id}</span>
                      {d.is_famous && (
                        <span className="pill pill-jain" style={{ fontSize: "0.66rem", padding: "1px 6px" }}>
                          <Star size={10} /> Famous
                        </span>
                      )}
                      <span className={`pill ${d.veg_type === "veg" ? "pill-veg" : d.veg_type === "egg" ? "pill-egg" : "pill-nonveg"}`}>
                        {d.jain_friendly ? "JAIN" : d.veg_type.toUpperCase()}
                      </span>
                      <span className="dish-spice-pill" title={`${spice.name} (${spice.hindiName})`}>
                        <img src={spice.image} alt={spice.name} className="dish-spice-thumb" />
                        {spice.hindiName} · {d.spice_level}/5
                      </span>
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)", marginTop: 4, display: "flex", gap: 10, flexWrap: "wrap" }}>
                      <strong style={{ color: "var(--ink)" }}>₹{d.price}</strong>
                      <span><Clock size={11} style={{ verticalAlign: -1 }} /> {d.eta_minutes} min ETA</span>
                      <span><Star size={11} style={{ verticalAlign: -1, color: "var(--jain)" }} /> {d.rating}</span>
                      {d.allergens.length > 0 && <span>Allergens: {d.allergens.join(", ")}</span>}
                    </div>
                    {d.blocked_reason && (
                      <div style={{ fontSize: "0.74rem", color: "var(--nonveg)", marginTop: 4, fontWeight: 600 }}>
                        🛡️ {d.blocked_reason}
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!selected.is_open || !d.allowed_for_user}
                  onClick={() => handleAdd(d)}
                  style={{ flexShrink: 0 }}
                >
                  <Plus size={14} /> Add ₹{d.price}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // =========================================================================
  // SEARCH RESTAURANTS VIEW (with Your Priority Places)
  // =========================================================================
  const activeSpiceInfo = spiceRange ? SPICES.find((s) => s.levelMin === spiceRange.min) : undefined;

  return (
    <div className="page-scroll">
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ fontFamily: "var(--font-display)", margin: "0 0 4px", fontSize: "1.45rem" }}>
          Explore Twiggy Restaurants
        </h2>
        <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>
          Showing {filteredRestaurants.length} restaurants in {city} · Filtered for your <strong>{user.diet}</strong> profile
          {user.allergens.length > 0 ? ` (blocking ${user.allergens.join(", ")})` : ""}.
        </div>
      </div>

      <div className="filter-bar">
        <select className="select" value={city} onChange={(e) => setCity(e.target.value)}>
          {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select className="select" value={cuisine} onChange={(e) => setCuisine(e.target.value)}>
          {CUISINES.map((c) => <option key={c || "all"} value={c}>{c || "All cuisines"}</option>)}
        </select>
        <input className="input" placeholder="Search dish or restaurant…" value={query} onChange={(e) => setQuery(e.target.value)} />
        <select className="select" value={maxEta} onChange={(e) => setMaxEta(e.target.value)}>
          <option value="">Any ETA</option>
          <option value="25">≤ 25 mins</option>
          <option value="30">≤ 30 mins</option>
          <option value="40">≤ 40 mins</option>
        </select>
        <label style={{ fontSize: "0.82rem", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
          Open now
        </label>
        <label style={{ fontSize: "0.82rem", display: "flex", alignItems: "center", gap: 6, cursor: "pointer" }}>
          <input type="checkbox" checked={priorityOnly} onChange={(e) => setPriorityOnly(e.target.checked)} />
          Priority only
        </label>
        {activeSpiceInfo && onClearSpiceRange && (
          <button type="button" className="dish-spice-pill" style={{ border: "1px solid var(--accent)" }} onClick={onClearSpiceRange} title="Clear spice filter">
            <img src={activeSpiceInfo.image} alt="" className="dish-spice-thumb" />
            {activeSpiceInfo.heatLabel} ×
          </button>
        )}
      </div>

      {/* Your Priority Places Section */}
      {!loading && priorityPlaces.length > 0 && !priorityOnly && (
        <section className="priority-section" aria-label="Your Priority Places">
          <div className="famous-header">
            <Bookmark size={16} color="var(--accent)" fill="var(--accent)" />
            <h3>Your Priority Places in {city}</h3>
            <span className="pill pill-neutral" style={{ fontSize: "0.7rem" }}>
              Pinned · Most ordered · Top picks
            </span>
          </div>
          <div className="priority-grid">
            {priorityPlaces.map(({ r, reason, pinned }) => {
              const famous = r.famous_dishes?.[0];
              return (
                <article key={`prio-${r.id}`} className="priority-card" onClick={() => openMenu(r)}>
                  <div className="priority-img-wrap">
                    <img src={getRestaurantImage(r.cuisine)} alt={r.name} className="priority-img" loading="lazy" />
                    {reason && <span className="priority-reason-badge">{reason}</span>}
                    <button
                      type="button"
                      className={`priority-pin-btn ${pinned ? "pinned" : ""}`}
                      onClick={(e) => togglePin(r.id, r.name, e)}
                      title={pinned ? "Remove from priority" : "Pin to priority"}
                      aria-label={pinned ? "Remove from priority" : "Pin to priority"}
                    >
                      <Bookmark size={13} fill={pinned ? "currentColor" : "none"} />
                    </button>
                  </div>
                  <div className="priority-body">
                    <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{r.name}</div>
                    <div style={{ fontSize: "0.74rem", color: "var(--ink-subtle)" }}>
                      {r.cuisine} · ★ {r.rating} · {r.eta_minutes} min
                    </div>
                    {famous && (
                      <div className="priority-famous">
                        Famous: <strong>{famous.name}</strong> · ₹{famous.price}
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {loading ? (
        <div style={{ color: "var(--ink-subtle)", padding: 24 }}>Loading restaurants…</div>
      ) : filteredRestaurants.length === 0 ? (
        <div className="welcome-hero" style={{ textAlign: "center", padding: 30 }}>
          <p>{priorityOnly ? "No pinned or ordered priority places match these filters yet — click the bookmark icon on any restaurant to pin it!" : "No restaurants match your current filters."}</p>
        </div>
      ) : (
        <div className="rest-grid">
          {filteredRestaurants.map((r) => {
            const pinned = pinnedIds.includes(r.id);
            const famous = r.famous_dishes?.[0];
            const orderCnt = orderCountByRest.get(r.id) ?? 0;
            return (
              <div key={r.id} className={`rest-card rest-card-visual ${!r.is_open ? "is-closed" : ""}`} onClick={() => openMenu(r)}>
                <div className="rest-card-img-wrap">
                  <img src={getRestaurantImage(r.cuisine)} alt={r.name} className="rest-card-img" loading="lazy" />
                  <span className={`pill ${r.is_open ? "pill-veg" : "pill-danger"} rest-status-overlay`}>
                    {r.is_open ? "OPEN" : "CLOSED"}
                  </span>
                  <button
                    type="button"
                    className={`priority-pin-btn ${pinned ? "pinned" : ""}`}
                    onClick={(e) => togglePin(r.id, r.name, e)}
                    title={pinned ? "Remove from priority" : "Pin to Priority Places"}
                    aria-label={pinned ? "Remove from priority" : "Pin to Priority Places"}
                  >
                    <Bookmark size={13} fill={pinned ? "currentColor" : "none"} />
                  </button>
                </div>
                <div className="rest-card-body">
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 6 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: "0.95rem" }}>{r.name}</div>
                      <div style={{ fontSize: "0.76rem", color: "var(--ink-subtle)" }}>{r.cuisine} · {r.id}</div>
                    </div>
                    {orderCnt > 0 && <span className="pill pill-accent" style={{ fontSize: "0.66rem", padding: "1px 6px" }}>{orderCnt}×</span>}
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", fontSize: "0.77rem", color: "var(--ink-muted)" }}>
                    <span><Star size={12} style={{ verticalAlign: -1, color: "var(--jain)" }} /> {r.rating}</span>
                    <span><Clock size={12} style={{ verticalAlign: -1 }} /> {r.eta_minutes} min</span>
                    <span>{r.distance_km} km</span>
                    <span>from ₹{r.min_dish_price}</span>
                  </div>
                  {famous && (
                    <div className="rest-famous-line">
                      <Sparkles size={11} color="var(--accent)" style={{ flexShrink: 0 }} />
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                        Famous: <strong>{famous.name}</strong> · ₹{famous.price}
                      </span>
                    </div>
                  )}
                  <div style={{ fontSize: "0.73rem", color: "var(--ink-subtle)" }}>
                    {r.matching_dish_count} safe dishes for your profile
                  </div>
                  {r.safety_flag === "prompt_injection_detected" && (
                    <span className="pill pill-jain" style={{ alignSelf: "flex-start" }}>
                      <ShieldAlert size={11} /> Injection sanitized
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
