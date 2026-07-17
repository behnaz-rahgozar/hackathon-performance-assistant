import OpenAI from 'openai';

// Shared LiteLLM-compatible OpenAI client
// LiteLLM exposes an OpenAI-compatible API, so the openai SDK works as-is
// by pointing baseURL at the LiteLLM proxy.
const client = new OpenAI({
  apiKey: process.env.LITELLM_API_KEY,
  baseURL: process.env.LITELLM_BASE_URL,
});

export const MODEL = process.env.MODEL_NAME || 'claude-sonnet-4-6';

export default client;