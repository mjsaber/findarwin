import { spawn, spawnSync } from 'child_process';

/**
 * CLI-side AI provider seam. AI runs through the local Claude CLI (`claude -p`)
 * using the user's Claude subscription — no API key. Tests inject a fake so
 * `fin ask` is deterministic and never spawns a real model call.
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

let claudeAvailable: boolean | undefined;
function isClaudeAvailable(): boolean {
  if (claudeAvailable === undefined) {
    try {
      claudeAvailable = spawnSync('claude', ['--version'], { timeout: 5000 }).status === 0;
    } catch {
      claudeAvailable = false;
    }
  }
  return claudeAvailable;
}

export function getAskProvider(): AskProvider | null {
  if (providerOverride !== undefined) return providerOverride;
  return isClaudeAvailable() ? createClaudeProvider() : null;
}

const CLAUDE_TIMEOUT_MS = Number(process.env.CLAUDE_TIMEOUT_MS) || 120_000;
const MAX_OUTPUT_BYTES = 5 * 1024 * 1024;

/**
 * Run `claude -p` with the prompt on stdin (no shell). Hardened: single settle
 * path, hard timeout, and stdout/stderr byte caps.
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

function createClaudeProvider(): AskProvider {
  // Pure text generation: the prompt embeds untrusted transaction text, so the
  // spawned session must not have tools ('--tools ""') or MCP servers
  // (--strict-mcp-config with no --mcp-config) a prompt injection could drive.
  const args = ['-p', '--tools', '', '--strict-mcp-config'];
  if (process.env.CLAUDE_MODEL) args.push('--model', process.env.CLAUDE_MODEL);
  return { generateText: (prompt: string) => runClaude(prompt, args) };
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
