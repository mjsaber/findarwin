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

function createClaudeProvider(): AskProvider {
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
        child.stdin.write(prompt);
        child.stdin.end();
      });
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
