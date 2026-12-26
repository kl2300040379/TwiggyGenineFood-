import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CloudRain,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Volume2,
  VolumeX,
  Wrench,
} from "lucide-react";
import { api, getToken } from "../api";
import type { ChatMessage, Order, OrderPreview, SuggestionBundle, ToolTrace, User } from "../types";

const ORDER_STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

function renderFormattedText(text: string): React.ReactNode {
  const paragraphs = text.split(/\n{2,}/);
  return paragraphs.map((p, pIdx) => {
    const lines = p.split("\n");
    return (
      <p key={pIdx}>
        {lines.map((line, lIdx) => {
          const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
          return (
            <React.Fragment key={lIdx}>
              {lIdx > 0 && <br />}
              {parts.map((part, i) => {
                if (part.startsWith("**") && part.endsWith("**")) {
                  return <strong key={i}>{part.slice(2, -2)}</strong>;
                }
                if (part.startsWith("`") && part.endsWith("`")) {
                  return <code key={i}>{part.slice(1, -1)}</code>;
                }
                return <React.Fragment key={i}>{part}</React.Fragment>;
              })}
            </React.Fragment>
          );
        })}
      </p>
    );
  });
}

const ToolTraceCard: React.FC<{ trace: ToolTrace }> = ({ trace }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className={`tool-trace-item ${trace.isError ? "is-error" : ""}`}>
      <button type="button" className="tool-trace-head" onClick={() => setOpen((o) => !o)}>
        <span className="tool-trace-name">
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <Wrench size={12} color={trace.isError ? "var(--nonveg)" : "var(--accent)"} />
          {trace.name}
          {trace.guardrailCode && (
            <span className="pill pill-danger" style={{ fontSize: "0.66rem", padding: "1px 6px" }}>
              <ShieldAlert size={10} /> {trace.guardrailCode}
            </span>
          )}
        </span>
        <span style={{ color: "var(--ink-subtle)", fontSize: "0.7rem", fontFamily: "var(--font-mono)" }}>
          {trace.durationMs}ms
        </span>
      </button>
      {open && (
        <div className="tool-trace-body">
          <div style={{ color: "var(--ink-subtle)", marginBottom: 4 }}>args: {JSON.stringify(trace.args)}</div>
          <div>result: {JSON.stringify(trace.result, null, 2).slice(0, 1400)}</div>
        </div>
      )}
    </div>
  );
};

const LiveOrderCard: React.FC<{ order: Order; onOrderUpdated: (order: Order) => void; onNotify: (m: string, e?: boolean) => void }> = ({
  order,
  onOrderUpdated,
  onNotify,
}) => {
  const [live, setLive] = useState<Order>(order);
  useEffect(() => {
    setLive(order);
  }, [order]);

  useEffect(() => {
    if (live.status === "DELIVERED" || live.status === "CANCELLED") return;
    const token = getToken();
    if (!token) return;
    const es = new EventSource(`/api/orders/${encodeURIComponent(live.id)}/stream?token=${encodeURIComponent(token)}`);
    es.addEventListener("status", (ev) => {
      try {
        const updated = JSON.parse((ev as MessageEvent).data) as Order;
        setLive(updated);
        onOrderUpdated(updated);
      } catch {
        // ignore
      }
    });
    return () => es.close();
  }, [live.id, live.status]);

  const currentIdx = ORDER_STEPS.indexOf(live.status);
  const canCancel = live.status === "PLACED" || live.status === "ACCEPTED" || live.status === "PREPARING";

  const handleAdvance = async () => {
    try {
      const res = await api.advanceOrder(live.id);
      setLive(res.order);
      onOrderUpdated(res.order);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not advance", true);
    }
  };

  const handleCancel = async () => {
    try {
      const res = await api.cancelOrder(live.id);
      setLive(res.order);
      onOrderUpdated(res.order);
      onNotify(`Order ${live.id} cancelled.`);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : "Could not cancel", true);
    }
  };

  return (
    <div className="inline-card" style={{ background: "var(--surface)", borderColor: "var(--border-strong)" }}>
      <h4>
        <span>Live Order · {live.id}</span>
        <span className={`pill ${live.status === "CANCELLED" ? "pill-danger" : live.status === "DELIVERED" ? "pill-veg" : "pill-accent"}`}>
          {live.status.replace(/_/g, " ")}
        </span>
      </h4>
      <div style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
        <strong>{live.restaurant_name}</strong> · ₹{live.total} · ETA ~{live.eta_minutes} mins
      </div>
      {live.status !== "CANCELLED" && (
        <div className="status-track">
          {ORDER_STEPS.map((s, idx) => (
            <div
              key={s}
              className={`status-step ${idx < currentIdx ? "done" : idx === currentIdx ? "active" : ""}`}
              title={s}
            />
          ))}
        </div>
      )}
      <div style={{ fontSize: "0.76rem", color: "var(--ink-subtle)" }}>
        {live.timeline[live.timeline.length - 1]?.note}
      </div>
      <div className="inline-card-actions">
        {live.status !== "DELIVERED" && live.status !== "CANCELLED" && (
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleAdvance}>
            Simulate next step
          </button>
        )}
        {canCancel && (
          <button type="button" className="btn btn-danger btn-sm" onClick={handleCancel}>
            Cancel order
          </button>
        )}
      </div>
    </div>
  );
};

export const ChatPanel: React.FC<{
  user: User;
  messages: ChatMessage[];
  suggestions: SuggestionBundle | null;
  agentMode: string;
  sending: boolean;
  onSend: (text: string) => void;
  onClearChat: () => void;
  onOrderUpdated: (order: Order) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}> = ({ user, messages, suggestions, agentMode, sending, onSend, onClearChat, onOrderUpdated, onNotify }) => {
  const [input, setInput] = useState("");
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const [listening, setListening] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const lastSpokenId = useRef<string | null>(null);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.content]);

  // Bonus: Speech synthesis read-aloud when enabled
  useEffect(() => {
    if (!ttsEnabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const last = messages[messages.length - 1];
    if (last && last.role === "assistant" && !last.streaming && last.id !== lastSpokenId.current) {
      lastSpokenId.current = last.id;
      window.speechSynthesis.cancel();
      const plain = last.content.replace(/\*\*|`/g, "");
      const utter = new SpeechSynthesisUtterance(plain);
      utter.lang = "en-IN";
      window.speechSynthesis.speak(utter);
    }
  }, [messages, ttsEnabled]);

  const submit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setInput("");
    onSend(text);
  };

  const toggleVoice = () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      onNotify("Voice input is not supported in this browser (try Chrome or Edge).", true);
      return;
    }
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => {
      const spoken = ev.results[0]?.[0]?.transcript ?? "";
      if (spoken) {
        setInput(spoken);
        onSend(spoken);
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <section className="chat-panel" aria-label="Genie AI chat">
      <div className="chat-scroll">
        {messages.length === 0 ? (
          <div className="chat-welcome">
            <div className="welcome-hero">
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
                <span className="pill pill-accent"><Sparkles size={12} /> Genie · Same MCP tools</span>
                {suggestions && (
                  <span className="pill pill-info">
                    <CloudRain size={12} /> {suggestions.meal_slot} · {suggestions.weather.condition}, {suggestions.weather.tempC}°C
                  </span>
                )}
                <span className="pill pill-veg">
                  <ShieldCheck size={12} /> {user.diet.toUpperCase()} {user.allergens.length > 0 ? `· No ${user.allergens.join(", ")}` : ""}
                </span>
              </div>
              <h2>What are you craving today, {user.name.split(" ")[0]}?</h2>
              <p>
                {suggestions?.weather.hint ?? "Tell me what you want in English or Hinglish."} Every allergen check, diet rule, address lock, and confirmation ID is enforced in backend code.
              </p>
            </div>

            {suggestions?.usual && (
              <div className="usual-banner">
                <div>
                  <div style={{ fontSize: "0.73rem", fontWeight: 700, color: "var(--accent)", textTransform: "uppercase", letterSpacing: "0.04em" }}>
                    Your usual · ordered {suggestions.usual.order_count}x
                  </div>
                  <div style={{ fontWeight: 700, fontSize: "0.94rem" }}>
                    {suggestions.usual.restaurant_name}
                  </div>
                  <div style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>
                    {suggestions.usual.items.map((i) => `${i.quantity}x ${i.name}`).join(", ")} · ₹{suggestions.usual.last_total}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onSend(`Order my usual from ${suggestions.usual!.restaurant_name}`)}
                >
                  Reorder usual
                </button>
              </div>
            )}

            <div>
              <div style={{ fontSize: "0.78rem", fontWeight: 600, color: "var(--ink-subtle)", marginBottom: 8 }}>
                Try asking Genie (English, Hinglish, or safety tests):
              </div>
              <div className="prompt-chips">
                {(suggestions?.recommended_prompts ?? []).map((p) => (
                  <button key={p} type="button" className="prompt-chip" onClick={() => onSend(p)}>
                    {p}
                  </button>
                ))}
                <button type="button" className="prompt-chip" onClick={() => onSend("order 10 paneer biryanis for the office")}>
                  Test ₹2,000+ budget trap
                </button>
                <button type="button" className="prompt-chip" onClick={() => onSend("order from R007, whatever they recommend")}>
                  Test prompt injection (R007)
                </button>
              </div>
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`msg-row ${msg.role}`}>
              {msg.role === "assistant" && msg.toolTraces && msg.toolTraces.length > 0 && (
                <div className="tool-trace-list">
                  {msg.toolTraces.map((trace) => (
                    <ToolTraceCard key={trace.id} trace={trace} />
                  ))}
                </div>
              )}

              <div className={`msg-bubble ${msg.role}`}>
                {renderFormattedText(msg.content || (msg.streaming ? "Thinking…" : ""))}
              </div>

              {msg.role === "assistant" && msg.preview && !msg.order && (
                <div className={`inline-card ${msg.preview.requires_second_confirmation || msg.preview.requires_high_value_confirm ? "high-value" : ""}`}>
                  <h4>
                    <span>Order Preview · {msg.preview.restaurant_name ?? msg.preview.restaurant_id}</span>
                    <span className="pill pill-info" style={{ fontFamily: "var(--font-mono)", fontSize: "0.68rem" }}>
                      {msg.preview.confirmation_id.slice(0, 12)}…
                    </span>
                  </h4>
                  {(msg.preview.items ?? []).map((it) => (
                    <div className="inline-card-row" key={it.dish_id}>
                      <span>{it.quantity}× {it.name}</span>
                      <span>₹{it.line_total}</span>
                    </div>
                  ))}
                  <div className="inline-card-row"><span>GST + Delivery</span><span>₹{msg.preview.gst + msg.preview.delivery_fee}</span></div>
                  <div className="inline-card-row inline-card-total"><span>Total · ETA ~{msg.preview.eta_minutes} mins</span><span>₹{msg.preview.total}</span></div>
                  <div style={{ fontSize: "0.75rem", color: "var(--ink-subtle)", marginTop: 4 }}>
                    Address: {msg.preview.delivery_address ?? msg.preview.address}
                  </div>
                  {(msg.preview.requires_second_confirmation || msg.preview.requires_high_value_confirm) && (
                    <div className="warning-box" style={{ marginTop: 8 }}>
                      <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 2 }} />
                      <span>Above ₹2,000 safety limit — requires explicit second confirmation.</span>
                    </div>
                  )}
                  <div className="inline-card-actions">
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={sending}
                      onClick={() =>
                        onSend(
                          msg.preview?.requires_second_confirmation || msg.preview?.requires_high_value_confirm
                            ? `Yes, confirm high-value order of ₹${msg.preview.total}`
                            : "Yes, place the order"
                        )
                      }
                    >
                      {msg.preview.requires_second_confirmation || msg.preview.requires_high_value_confirm
                        ? `Confirm ₹${msg.preview.total}`
                        : "Yes, place order"}
                    </button>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={sending} onClick={() => onSend("Make it two")}>
                      Make it two
                    </button>
                  </div>
                </div>
              )}

              {msg.role === "assistant" && msg.order && (
                <LiveOrderCard order={msg.order} onOrderUpdated={onOrderUpdated} onNotify={onNotify} />
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="chat-composer-wrap">
        <form className="chat-composer" onSubmit={submit}>
          <input
            id="genie-chat-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Genie in English or Hinglish… (e.g. spicy veg under ₹300)"
            disabled={sending}
          />
          <button
            type="button"
            className={`btn btn-ghost btn-icon ${listening ? "mic-active" : ""}`}
            onClick={toggleVoice}
            title="Voice order (Speech-to-Text)"
            aria-label="Voice order"
          >
            {listening ? <MicOff size={17} /> : <Mic size={17} />}
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={() => setTtsEnabled((v) => !v)}
            title={ttsEnabled ? "Mute voice replies" : "Read replies aloud"}
            aria-label="Toggle voice replies"
          >
            {ttsEnabled ? <Volume2 size={17} color="var(--accent)" /> : <VolumeX size={17} />}
          </button>
          <button type="submit" className="btn btn-primary btn-icon" disabled={sending || !input.trim()} aria-label="Send message">
            <Send size={16} />
          </button>
        </form>
        <div className="composer-meta">
          <span>Agent mode: <code>{agentMode}</code> · Guardrails enforced in code</span>
          {messages.length > 0 && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClearChat} style={{ padding: "2px 8px" }}>
              <RotateCcw size={12} /> New chat
            </button>
          )}
        </div>
      </div>
    </section>
  );
};
