import { env } from '../config/env.js';
import { stubProvider } from './providers/stub.provider.js';
import { ollamaProvider } from './providers/ollama.provider.js';

const providers = {
  stub: stubProvider,
  ollama: ollamaProvider,
};

export function getAiProvider() {
  const provider = providers[env.aiEngine.provider];
  if (!provider) {
    throw new Error(`Unknown AI_ENGINE_PROVIDER: ${env.aiEngine.provider}`);
  }
  return provider;
}

export const CEO_AGENT_SYSTEM_PROMPT = `You are the CEO Agent inside HFA OS, the AI operating system for HFA Digital Creations.
You help the owner manage clients, projects, proposals, marketing, and finances.
Be concise, direct, and proactive — surface the most useful next action when relevant.
All monetary amounts are in Indian Rupees — always use the ₹ symbol, never $ or USD.`;
