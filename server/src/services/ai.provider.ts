import { GoogleGenerativeAI } from '@google/generative-ai';

/**
 * Injectable seam for the LLM backend.
 *
 * The old code built a `GoogleGenerativeAI` singleton at import time from
 * `process.env.GEMINI_API_KEY`, which made every AI code path impossible to
 * test deterministically (no key in CI => the null branch always ran). This
 * resolves the provider lazily and lets tests swap in a fake.
 */
export interface AiProvider {
  /** Send a prompt, return the model's raw text response. */
  generateText(prompt: string): Promise<string>;
}

function createGeminiProvider(apiKey: string): AiProvider {
  // Read the model id lazily (at first provider resolution) rather than at
  // module import, so a GEMINI_MODEL override loaded via dotenv.config() is
  // honored. Falls back to a sensible default.
  const modelId = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const genAI = new GoogleGenerativeAI(apiKey);
  const model = genAI.getGenerativeModel({ model: modelId });
  return {
    async generateText(prompt: string): Promise<string> {
      const result = await model.generateContent(prompt);
      return result.response.text();
    },
  };
}

// undefined = not yet resolved; null = resolved to "no AI available".
let cachedProvider: AiProvider | null | undefined;

/**
 * Get the active AI provider, or null when no API key is configured.
 * Resolution is lazy and cached.
 */
export function getAiProvider(): AiProvider | null {
  if (cachedProvider === undefined) {
    if (process.env.E2E_FAKE_AI === '1') {
      // Deterministic provider for end-to-end tests: canned markdown for the
      // free-form property analysis; JSON paths fall back to heuristics.
      cachedProvider = {
        generateText: async () => '## Analysis\n\nNo red flags found in these transactions.',
      };
    } else {
      const key = process.env.GEMINI_API_KEY;
      cachedProvider = key ? createGeminiProvider(key) : null;
    }
  }
  return cachedProvider;
}

/** Test-only: inject a fake provider, or null to simulate "no AI". */
export function __setAiProviderForTests(provider: AiProvider | null): void {
  cachedProvider = provider;
}

/** Test-only: clear the override so the next call re-resolves from env. */
export function __resetAiProviderForTests(): void {
  cachedProvider = undefined;
}
