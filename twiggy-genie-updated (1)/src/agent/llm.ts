import { ToolSpec } from "./tools.js";

export interface LlmConfig {
  provider: "gemini" | "groq" | "openrouter" | "openai";
  model: string;
  baseUrl: string;
  apiKey: string;
  inputCostPer1M: number;
  outputCostPer1M: number;
}

export interface LlmMessage {
  role: "system" | "user" | "assistant" | "tool";
  content: string | null;
  tool_call_id?: string;
  tool_calls?: Array<{
    id: string;
    type: "function";
    function: { name: string; arguments: string };
  }>;
}

export interface LlmResponse {
  message: LlmMessage;
  usage: {
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
  };
}

export function detectLlmConfig(): LlmConfig | null {
  if (process.env.GEMINI_API_KEY) {
    return {
      provider: "gemini",
      model: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      apiKey: process.env.GEMINI_API_KEY,
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    };
  }
  if (process.env.GROQ_API_KEY) {
    return {
      provider: "groq",
      model: process.env.GROQ_MODEL ?? "llama-3.3-70b-versatile",
      baseUrl: "https://api.groq.com/openai/v1",
      apiKey: process.env.GROQ_API_KEY,
      inputCostPer1M: 0.59,
      outputCostPer1M: 0.79,
    };
  }
  if (process.env.OPENROUTER_API_KEY) {
    return {
      provider: "openrouter",
      model: process.env.OPENROUTER_MODEL ?? "google/gemini-2.5-flash",
      baseUrl: "https://openrouter.ai/api/v1",
      apiKey: process.env.OPENROUTER_API_KEY,
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    };
  }
  if (process.env.OPENAI_API_KEY) {
    return {
      provider: "openai",
      model: process.env.OPENAI_MODEL ?? "gpt-4o-mini",
      baseUrl: "https://api.openai.com/v1",
      apiKey: process.env.OPENAI_API_KEY,
      inputCostPer1M: 0.15,
      outputCostPer1M: 0.6,
    };
  }
  return null;
}

export async function callLlmWithTools(
  cfg: LlmConfig,
  messages: LlmMessage[],
  tools: ToolSpec[]
): Promise<LlmResponse> {
  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify({
      model: cfg.model,
      temperature: 0.1,
      messages,
      tools: tools.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      })),
      tool_choice: "auto",
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LLM API (${cfg.provider}) failed with ${res.status}: ${body.slice(0, 300)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message: LlmMessage }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
  };

  const msg = data.choices?.[0]?.message;
  if (!msg) {
    throw new Error(`LLM API (${cfg.provider}) returned empty choices.`);
  }
  const promptTokens = data.usage?.prompt_tokens ?? 0;
  const completionTokens = data.usage?.completion_tokens ?? 0;
  const estimatedCostUsd =
    (promptTokens / 1_000_000) * cfg.inputCostPer1M +
    (completionTokens / 1_000_000) * cfg.outputCostPer1M;

  return {
    message: msg,
    usage: {
      promptTokens,
      completionTokens,
      estimatedCostUsd,
    },
  };
}
