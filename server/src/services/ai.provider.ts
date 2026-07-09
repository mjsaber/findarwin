import { spawn, spawnSync } from 'child_process';

/**
 * Injectable seam for the LLM backend.
 *
 * AI runs through the local **Claude CLI** (`claude -p`) using the user's Claude
 * subscription — no API key. Resolution is lazy and cached; tests swap in a fake
 * so no real model call happens.
 */
export interface AiProvider {
  /** Send a prompt, return the model's raw text response. */
  generateText(prompt: string): Promise<string>;
}

let claudeAvailable: boolean | undefined;

/** Whether the `claude` CLI is installed and runnable. Cached. */
function isClaudeAvailable(): boolean {
  if (claudeAvailable === undefined) {
    try {
      const r = spawnSync('claude', ['--version'], { timeout: 5000 });
      claudeAvailable = r.status === 0;
    } catch {
      claudeAvailable = false;
    }
  }
  return claudeAvailable;
}

function createClaudeProvider(): AiProvider {
  // Optional model override; otherwise the CLI's configured default is used.
  const args = ['-p'];
  if (process.env.CLAUDE_MODEL) args.push('--model', process.env.CLAUDE_MODEL);

  return {
    generateText(prompt: string): Promise<string> {
      return new Promise((resolve, reject) => {
        const child = spawn('claude', args, { stdio: ['pipe', 'pipe', 'pipe'] });
        let out = '';
        let err = '';
        child.stdout.on('data', (d) => (out += d.toString()));
        child.stderr.on('data', (d) => (err += d.toString()));
        child.on('error', (e) => reject(new Error(`Failed to run claude CLI: ${e.message}`)));
        child.on('close', (code) => {
          if (code === 0) resolve(out.trim());
          else reject(new Error(`claude -p exited with ${code}: ${err.trim().slice(0, 300)}`));
        });
        // Pass the whole prompt on stdin (avoids arg-length limits on big lists).
        child.stdin.write(prompt);
        child.stdin.end();
      });
    },
  };
}

// undefined = not yet resolved; null = resolved to "no AI available".
let cachedProvider: AiProvider | null | undefined;

/**
 * Get the active AI provider, or null when the Claude CLI isn't available.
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
      cachedProvider = isClaudeAvailable() ? createClaudeProvider() : null;
    }
  }
  return cachedProvider;
}

/** Test-only: inject a fake provider, or null to simulate "no AI". */
export function __setAiProviderForTests(provider: AiProvider | null): void {
  cachedProvider = provider;
}

/** Test-only: clear the override so the next call re-resolves. */
export function __resetAiProviderForTests(): void {
  cachedProvider = undefined;
}
