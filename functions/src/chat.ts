/** Streaming chat endpoint. All logic lives in logic/gateway.ts. */
import { onCall } from "firebase-functions/v2/https";
import { defineSecret, defineString, defineInt } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { DENY_MESSAGES, type DenyReason } from "@platform/shared";
import { now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { clientIp } from "./lib/request.js";
import { ChatRequest, GATEWAY_MESSAGES, handleChat, type GatewayReason } from "./logic/gateway.js";
import { parseModelMap, DEFAULT_MODEL_MAP } from "./logic/models.js";
import { openRouterProvider } from "./logic/openrouter.js";
import { firestoreChatStore } from "./chatStore.js";

const OPENROUTER_API_KEY = defineSecret("OPENROUTER_API_KEY");
// A non-empty default: the CLI treats an empty default as "no default" and stops to ask for a value.
const MODEL_MAP = defineString("MODEL_MAP", {
  default: JSON.stringify(DEFAULT_MODEL_MAP),
  description: 'JSON {"claude": "...", "gpt": "...", "gemini": "..."} of OpenRouter model ids.',
});
const OPENROUTER_BASE_URL = defineString("OPENROUTER_BASE_URL", { default: "https://openrouter.ai/api/v1" });
const CHAT_MIN_INSTANCES = defineInt("CHAT_MIN_INSTANCES", { default: 0 });

export function reasonMessage(r: GatewayReason): string {
  return (DENY_MESSAGES as Record<string, string>)[r] ?? GATEWAY_MESSAGES[r as Exclude<GatewayReason, DenyReason>];
}

export const chat = onCall(
  { secrets: [OPENROUTER_API_KEY], timeoutSeconds: 300, memory: "512MiB", minInstances: CHAT_MIN_INSTANCES, concurrency: 40 },
  async (request, response) => {
    const caller = requireCaller(request);
    const input = parseInput(ChatRequest, request.data);
    const signal = response?.signal ?? new AbortController().signal;
    const result = await handleChat(
      {
        store: firestoreChatStore,
        provider: openRouterProvider({ apiKey: OPENROUTER_API_KEY.value(), baseUrl: OPENROUTER_BASE_URL.value() }),
        models: parseModelMap(MODEL_MAP.value()),
        now,
        ip: clientIp(request),
        emit: async (chunk) => response?.sendChunk(chunk),
        signal,
      },
      caller.uid,
      input,
    );
    if (result.ok && result.streamStatus !== "complete") {
      logger.warn("chat stream did not complete", { status: result.streamStatus, sessionId: result.sessionId });
    }
    if (!result.ok) return { ...result, messages: result.reasons.map(reasonMessage) };
    return result;
  },
);
