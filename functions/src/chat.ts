/** Streaming chat endpoint. All logic lives in logic/gateway.ts. */
import { onCall } from "firebase-functions/v2/https";
import { defineInt } from "firebase-functions/params";
import { logger } from "firebase-functions";
import { DENY_MESSAGES, type DenyReason } from "@platform/shared";
import { now } from "./lib/firebase.js";
import { parseInput, requireCaller } from "./lib/callable.js";
import { clientIp } from "./lib/request.js";
import { ChatRequest, GATEWAY_MESSAGES, handleChat, type GatewayReason } from "./logic/gateway.js";
import { firestoreChatStore } from "./chatStore.js";
import { OPENROUTER_API_KEY, currentModels, provider } from "./lib/ai.js";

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
        provider: provider(),
        models: (await currentModels()).models,
        now,
        ip: clientIp(request),
        emit: async (chunk) => response?.sendChunk(chunk),
        signal,
      },
      caller.uid,
      input,
    );
    if (result.ok && result.streamStatus !== "complete") {
      logger.warn("chat stream did not complete", { status: result.streamStatus, sessionId: result.sessionId, model: input.model });
    }
    if (!result.ok) return { ...result, messages: result.reasons.map(reasonMessage) };
    // Token counts stay on the server: input tokens grow with the hidden arm instructions,
    // so returning them would let a student work out their experiment arm.
    const { tokensIn: _in, tokensOut: _out, ...visible } = result;
    return visible;
  },
);
