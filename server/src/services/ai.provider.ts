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

const CLAUDE_TIMEOUT_MS = Number(process.env.CLAUDE_TIMEOUT_MS) || 120_000;
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024; // 5MB cap on model output

/**
 * Run `claude -p` with the prompt on stdin (no shell, avoids arg-length limits).
 * Hardened: single settle path, hard timeout, and stdout/stderr byte caps so a
 * hung or runaway CLI can't hang the request or exhaust memory.
 */
function runClaude(prompt: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn('claude', args, { stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    let outBytes = 0;
    let settled = false;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        child.kill('SIGKILL');
      } catch {
        /* already gone */
      }
      fn();
    };

    const timer = setTimeout(
      () => settle(() => reject(new Error(`claude -p timed out after ${CLAUDE_TIMEOUT_MS}ms`))),
      CLAUDE_TIMEOUT_MS
    );

    // setEncoding uses a StringDecoder, so multi-byte UTF-8 characters split
    // across chunk boundaries decode correctly.
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d: string) => {
      outBytes += Buffer.byteLength(d);
      if (outBytes > MAX_OUTPUT_BYTES) {
        return settle(() => reject(new Error('claude -p output exceeded size cap')));
      }
      out += d;
    });
    child.stderr.on('data', (d: Buffer) => {
      if (err.length < 4096) err += d.toString().slice(0, 4096 - err.length);
    });
    child.on('error', (e) => settle(() => reject(new Error(`Failed to run claude CLI: ${e.message}`))));
    child.stdin.on('error', (e: NodeJS.ErrnoException) => {
      // EPIPE just means claude exited early — the close/error handler settles.
      if (e.code !== 'EPIPE') settle(() => reject(new Error(`claude stdin error: ${e.message}`)));
    });
    child.on('close', (code) =>
      settle(() => {
        if (code === 0) resolve(out.trim());
        else reject(new Error(`claude -p exited with ${code}: ${err.trim().slice(0, 300)}`));
      })
    );

    try {
      child.stdin.write(prompt);
      child.stdin.end();
    } catch (e) {
      settle(() => reject(new Error(`Failed to write to claude CLI: ${(e as Error).message}`)));
    }
  });
}

function createClaudeProvider(): AiProvider {
  // Pure text generation: prompts embed untrusted transaction text, so the
  // spawned session must not have tools ('--tools ""') or MCP servers
  // (--strict-mcp-config with no --mcp-config) a prompt injection could drive.
  // Optional model override; otherwise the CLI's configured default is used.
  const args = ['-p', '--tools', '', '--strict-mcp-config'];
  if (process.env.CLAUDE_MODEL) args.push('--model', process.env.CLAUDE_MODEL);
  return { generateText: (prompt: string) => runClaude(prompt, args) };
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
