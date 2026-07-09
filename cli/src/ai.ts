/**
 * CLI-side AI provider seam (mirrors the server's). Lazily builds a Gemini
 * provider from config; tests inject a fake so `fin ask` is deterministic and
 * never hits the network.
 */
export interface AskProvider {
  generateText(prompt: string): Promise<string>;
}

let providerOverride: AskProvider | null | undefined;

/** Test-only: inject a fake provider, or null to simulate "no AI". */
export function __setAskProviderForTests(p: AskProvider | null): void {
  providerOverride = p;
}
export function __resetAskProviderForTests(): void {
  providerOverride = undefined;
}

export function getAskProvider(geminiApiKey?: string): AskProvider | null {
  if (providerOverride !== undefined) return providerOverride;
  if (!geminiApiKey) return null;
  return createGeminiProvider(geminiApiKey);
}

function createGeminiProvider(apiKey: string): AskProvider {
  // Lazy require so the SDK isn't loaded in tests (which inject a fake).
  const { GoogleGenerativeAI } = require('@google/generative-ai');
  const modelId = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const model = new GoogleGenerativeAI(apiKey).getGenerativeModel({ model: modelId });
  return {
    async generateText(prompt: string): Promise<string> {
      const result = await model.generateContent(prompt);
      return result.response.text();
    },
  };
}

/**
 * Recover a JSON object from an LLM response: strip code fences, fall back to
 * the first {...} span. Returns null if none found.
 */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  const tryParse = (s: string): Record<string, unknown> | null => {
    try {
      const v = JSON.parse(s);
      return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
    } catch {
      return null;
    }
  };
  const direct = tryParse(cleaned);
  if (direct) return direct;
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) return tryParse(cleaned.slice(start, end + 1));
  return null;
}
