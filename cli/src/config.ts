import { homedir } from 'os';
import { join } from 'path';
import { readFileSync, existsSync, statSync } from 'fs';

/**
 * CLI configuration, resolved from (highest precedence first):
 *   env vars → ~/.findarwin/config.json → defaults.
 * The config file should be mode 0600 (it may hold a token / API key).
 */
export interface CliConfig {
  baseUrl: string;
  token?: string;
  geminiApiKey?: string;
}

export const CONFIG_PATH = join(homedir(), '.findarwin', 'config.json');

export function loadConfig(env: NodeJS.ProcessEnv = process.env): CliConfig {
  let fileCfg: Partial<CliConfig> = {};
  if (existsSync(CONFIG_PATH)) {
    try {
      fileCfg = JSON.parse(readFileSync(CONFIG_PATH, 'utf-8'));
      // Warn (to stderr, so --json stays clean) if the file holds secrets but
      // is group/world-readable.
      const mode = statSync(CONFIG_PATH).mode & 0o077;
      if (mode !== 0 && (fileCfg.token || fileCfg.geminiApiKey)) {
        process.stderr.write(
          `Warning: ${CONFIG_PATH} is group/world-accessible; run: chmod 600 ${CONFIG_PATH}\n`
        );
      }
    } catch {
      // Malformed config is non-fatal; fall back to env/defaults.
    }
  }
  return {
    baseUrl: env.FINDARWIN_URL || fileCfg.baseUrl || 'http://localhost:3001',
    token: env.FINDARWIN_TOKEN || fileCfg.token,
    geminiApiKey: env.GEMINI_API_KEY || fileCfg.geminiApiKey,
  };
}
