import React, { useEffect, useState } from "react";
import { Flame, MapPin, MessageSquare, Package, ShieldCheck, ShoppingBag, Sparkles, Store, User as UserIcon, UtensilsCrossed } from "lucide-react";
import { api, getToken, mapHistoryMessages, setToken } from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { BiryanisPanel } from "./components/BiryanisPanel";
import { CartPanel } from "./components/CartPanel";
import { ChatPanel } from "./components/ChatPanel";
import { GroupJoinPage, GroupOrderModal } from "./components/GroupOrderModal";
import { OrdersPanel } from "./components/OrdersPanel";
import { PaymentPage } from "./components/PaymentPage";
import { ProfileModal } from "./components/ProfileModal";
import { RestaurantBrowser } from "./components/RestaurantBrowser";
import { SpicesPanel } from "./components/SpicesPanel";
import { WelcomeReadyScreen } from "./components/WelcomeReadyScreen";
import type { CartView, ChatMessage, Order, OrderPreview, SuggestionBundle, ToolTrace, User } from "./types";

type Tab = "chat" | "browse" | "biryanis" | "spices" | "payment" | "orders";

export const App: React.FC = () => {
  // Handle public shareable group-order link: /group/:code
  const groupMatch = window.location.pathname.match(/^\/group\/([A-Za-z0-9]+)$/);
  if (groupMatch) {
    return <GroupJoinPage code={groupMatch[1].toUpperCase()} />;
  }

  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState<Tab>("chat");
  const [cart, setCart] = useState<CartView | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestions, setSuggestions] = useState<SuggestionBundle | null>(null);
  const [agentMode, setAgentMode] = useState("local-planner");
  const [sending, setSending] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [groupTarget, setGroupTarget] = useState<{ id: string; name: string } | null>(null);
  const [spiceRange, setSpiceRange] = useState<{ min: number; max: number } | null>(null);
  const [paymentPreview, setPaymentPreview] = useState<OrderPreview | null>(null);
  const [paymentReturnTab, setPaymentReturnTab] = useState<Exclude<Tab, "payment">>("biryanis");
  const [showReadyWelcome, setShowReadyWelcome] = useState(false);
  const [toast, setToast] = useState<{ msg: string; isError?: boolean } | null>(null);

  const notify = (msg: string, isError = false) => {
    setToast({ msg, isError });
    setTimeout(() => setToast(null), 3200);
  };

  const loadWorkspace = async () => {
    const [cartRes, ordersRes, histRes, sugRes, healthRes] = await Promise.all([
      api.cart(),
      api.orders(),
      api.chatHistory(),
      api.suggestions(),
      api.health(),
    ]);
    setCart(cartRes.cart);
    setOrders(ordersRes.orders);
    setMessages(mapHistoryMessages(histRes.messages));
    setSuggestions(sugRes);
    setAgentMode(healthRes.agent_mode);
  };

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setBooting(false);
      return;
    }
    api
      .me()
      .then(async (res) => {
        setUser(res.user);
        await loadWorkspace();
      })
      .catch(() => setToken(null))
      .finally(() => setBooting(false));
  }, []);

  const handleAuth = async (authedUser: User) => {
    setUser(authedUser);
    setShowReadyWelcome(true);
    await loadWorkspace();
  };

  const handleLogout = async () => {
    await api.logout().catch(() => {});
    setToken(null);
    setUser(null);
    setShowReadyWelcome(false);
    setCart(null);
    setMessages([]);
    setOrders([]);
    setProfileOpen(false);
  };

  const handleProfileUpdated = async (next: User) => {
    setUser(next);
    const [cartRes, sugRes] = await Promise.all([api.cart(), api.suggestions()]);
    setCart(cartRes.cart);
    setSuggestions(sugRes);
    notify("Profile & guardrails updated.");
  };

  const upsertOrder = (updated: Order) => {
    setOrders((prev) => {
      const idx = prev.findIndex((o) => o.id === updated.id);
      if (idx === -1) return [updated, ...prev];
      const copy = [...prev];
      copy[idx] = updated;
      return copy;
    });
  };

  const handleSendChat = async (text: string) => {
    if (sending) return;
    setSending(true);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
      created_at: Date.now(),
    };
    const asstId = `a_${Date.now()}`;
    const asstMsg: ChatMessage = {
      id: asstId,
      role: "assistant",
      content: "",
      toolTraces: [],
      streaming: true,
      created_at: Date.now(),
    };
    setMessages((prev) => [...prev, userMsg, asstMsg]);

    const patchAsst = (updater: (m: ChatMessage) => ChatMessage) => {
      setMessages((prev) => prev.map((m) => (m.id === asstId ? updater(m) : m)));
    };

    try {
      await api.streamChat(text, {
        onToken: (chunk) => patchAsst((m) => ({ ...m, content: m.content + chunk })),
        onToolResult: (trace: ToolTrace) =>
          patchAsst((m) => ({ ...m, toolTraces: [...(m.toolTraces ?? []), trace] })),
        onPreview: (preview: OrderPreview) => patchAsst((m) => ({ ...m, preview })),
        onOrder: (order: Order) => {
          patchAsst((m) => ({ ...m, order }));
          upsertOrder(order);
          void api.suggestions().then(setSuggestions);
        },
        onCart: (nextCart: CartView) => setCart(nextCart),
        onDone: (payload) =>
          patchAsst((m) => ({
            ...m,
            content: payload.reply,
            mode: payload.mode,
            toolTraces: payload.toolTraces,
            streaming: false,
          })),
        onError: (msg) => {
          patchAsst((m) => ({ ...m, content: `Error: ${msg}`, streaming: false }));
          notify(msg, true);
        },
      });
    } finally {
      setSending(false);
    }
  };

  const handleClearChat = async () => {
    await api.clearChat();
    setMessages([]);
  };

  const openPaymentPage = async (fromTab: Exclude<Tab, "payment"> = "biryanis") => {
    try {
      const preview = await api.previewOrder();
      setPaymentPreview(preview);
      setPaymentReturnTab(fromTab);
      setMobileCartOpen(false);
      setTab("payment");
      const refreshed = await api.cart();
      setCart(refreshed.cart);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Add a dish before proceeding to payment.", true);
    }
  };

  if (booting) {
    return (
      <div className="auth-screen">
        <div style={{ color: "var(--ink-muted)", fontWeight: 600 }}>Loading Twiggy Genie…</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuth={handleAuth} />;
  }

  if (showReadyWelcome) {
    return (
      <WelcomeReadyScreen
        user={user}
        onStartBiryanis={() => {
          setShowReadyWelcome(false);
          setTab("biryanis");
        }}
        onExploreMenus={() => {
          setShowReadyWelcome(false);
          setTab("browse");
        }}
        onOpenChat={() => {
          setShowReadyWelcome(false);
          setTab("chat");
        }}
      />
    );
  }

  const dietPillClass =
    user.diet === "veg" ? "pill-veg" : user.diet === "jain" ? "pill-jain" : user.diet === "eggetarian" ? "pill-egg" : "pill-nonveg";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand-group">
          <div className="brand-mark"><Sparkles size={18} /></div>
          <div>
            <h1 className="brand-title">Twiggy Genie</h1>
            <div className="brand-sub">
              <MapPin size={11} /> {user.city} · Remote MCP at <code>/mcp</code>
            </div>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Workspace navigation">
          <button type="button" className={`nav-tab ${tab === "chat" ? "active" : ""}`} onClick={() => setTab("chat")}>
            <MessageSquare size={15} /> Genie Chat
          </button>
          <button type="button" className={`nav-tab ${tab === "browse" ? "active" : ""}`} onClick={() => setTab("browse")}>
            <Store size={15} /> Menus
          </button>
          <button type="button" className={`nav-tab ${tab === "biryanis" ? "active" : ""}`} onClick={() => setTab("biryanis")}>
            <UtensilsCrossed size={15} /> Biryanis
          </button>
          <button type="button" className={`nav-tab ${tab === "spices" ? "active" : ""}`} onClick={() => setTab("spices")}>
            <Flame size={15} /> Spices
          </button>
          <button type="button" className={`nav-tab ${tab === "orders" ? "active" : ""}`} onClick={() => setTab("orders")}>
            <Package size={15} /> Orders
            {orders.some((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") && (
              <span className="pill pill-accent" style={{ padding: "0 6px", fontSize: "0.68rem" }}>Live</span>
            )}
          </button>
        </nav>

        <div className="topbar-right">
          <span className={`pill ${dietPillClass}`} title="Enforced in backend code">
            <ShieldCheck size={12} /> {user.diet.toUpperCase()}
            {user.allergens.length > 0 ? ` · No ${user.allergens.length}` : ""}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setProfileOpen(true)}>
            <UserIcon size={14} /> {user.name.split(" ")[0]}
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm mobile-cart-btn"
            onClick={() => setMobileCartOpen(true)}
          >
            <ShoppingBag size={14} /> {cart?.item_count ?? 0}
          </button>
        </div>
      </header>

      <div className={`workspace ${tab === "payment" ? "workspace-full" : ""}`}>
        <main className="main-column">
          {tab === "chat" && (
            <ChatPanel
              user={user}
              messages={messages}
              suggestions={suggestions}
              agentMode={agentMode}
              sending={sending}
              onSend={handleSendChat}
              onClearChat={handleClearChat}
              onOrderUpdated={upsertOrder}
              onNotify={notify}
            />
          )}
          {tab === "browse" && (
            <RestaurantBrowser
              user={user}
              orders={orders}
              spiceRange={spiceRange}
              onClearSpiceRange={() => setSpiceRange(null)}
              onCartChanged={setCart}
              onOpenGroupOrder={(id, name) => setGroupTarget({ id, name })}
              onNotify={notify}
            />
          )}
          {tab === "biryanis" && (
            <BiryanisPanel
              user={user}
              cart={cart}
              onCartChanged={setCart}
              onProceedToPayment={() => void openPaymentPage("biryanis")}
              onAskGenie={(prompt) => {
                setTab("chat");
                void handleSendChat(prompt);
              }}
              onNotify={notify}
            />
          )}
          {tab === "spices" && (
            <SpicesPanel
              user={user}
              onAskGenie={(prompt) => {
                setTab("chat");
                void handleSendChat(prompt);
              }}
              onFilterMenusBySpice={(min, max) => {
                setSpiceRange({ min, max });
                setTab("browse");
              }}
            />
          )}
          {tab === "payment" && paymentPreview && (
            <PaymentPage
              user={user}
              preview={paymentPreview}
              fromLabel={
                paymentReturnTab === "biryanis"
                  ? "Back to Biryanis"
                  : paymentReturnTab === "browse"
                    ? "Back to Menus"
                    : "Back"
              }
              onBack={() => {
                setPaymentPreview(null);
                setTab(paymentReturnTab);
              }}
              onCartChanged={setCart}
              onOrderPlaced={(o) => {
                upsertOrder(o);
                setPaymentPreview(null);
                setTab("orders");
                void api.suggestions().then(setSuggestions);
              }}
              onNotify={notify}
            />
          )}
          {tab === "orders" && (
            <OrdersPanel orders={orders} onOrderUpdated={upsertOrder} onNotify={notify} />
          )}
        </main>

        {tab !== "payment" && (
          <CartPanel
            cart={cart}
            mobileOpen={mobileCartOpen}
            onCloseMobile={() => setMobileCartOpen(false)}
            onCartChanged={setCart}
            onProceedToPayment={() => void openPaymentPage(tab === "biryanis" ? "biryanis" : tab === "browse" ? "browse" : "chat")}
            onOrderPlaced={(o) => {
              upsertOrder(o);
              setTab("orders");
              void api.suggestions().then(setSuggestions);
            }}
            onNotify={notify}
          />
        )}
      </div>

      {profileOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onUpdated={handleProfileUpdated}
          onLogout={handleLogout}
        />
      )}

      {groupTarget && (
        <GroupOrderModal
          restaurantId={groupTarget.id}
          restaurantName={groupTarget.name}
          onClose={() => setGroupTarget(null)}
          onCartChanged={setCart}
          onNotify={notify}
        />
      )}

      {toast && <div className={`toast ${toast.isError ? "error" : ""}`}>{toast.msg}</div>}
    </div>
  );
};
