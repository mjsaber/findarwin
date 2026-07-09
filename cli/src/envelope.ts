/**
 * Stable, versioned output envelope. `--json` prints exactly this to stdout so
 * agents/scripts can compose CLI calls; all human logs go to stderr.
 */
export const SCHEMA_VERSION = 1;

export interface Envelope<T> {
  schemaVersion: number;
  ok: boolean;
  data: T | null;
  error: string | null;
  /** Provenance/freshness: when produced, and any tool/query context. */
  meta: Record<string, unknown> & { asOf: string };
}

export function ok<T>(data: T, meta: Record<string, unknown> = {}): Envelope<T> {
  return {
    schemaVersion: SCHEMA_VERSION,
    ok: true,
    data,
    error: null,
    meta: { asOf: new Date().toISOString(), ...meta },
  };
}

export function fail(error: string, meta: Record<string, unknown> = {}): Envelope<null> {
  return {
    schemaVersion: SCHEMA_VERSION,
    ok: false,
    data: null,
    error,
    meta: { asOf: new Date().toISOString(), ...meta },
  };
}

/** Stable exit codes for scripting. */
export const ExitCode = {
  OK: 0,
  ERROR: 1,
  USAGE: 2,
  API: 3,
} as const;

/** Write a human log line to stderr (never stdout, so --json stays clean). */
export function logStderr(message: string): void {
  process.stderr.write(message + '\n');
}

/**
 * Emit a result: pure JSON envelope to stdout when json=true, otherwise the
 * human-formatted string. Returns the process exit code.
 */
export function emit<T>(
  envelope: Envelope<T>,
  json: boolean,
  human: (data: T) => string
): number {
  if (json) {
    process.stdout.write(JSON.stringify(envelope) + '\n');
  } else if (envelope.ok && envelope.data !== null) {
    process.stdout.write(human(envelope.data) + '\n');
  } else {
    logStderr(`Error: ${envelope.error}`);
  }
  return envelope.ok ? ExitCode.OK : ExitCode.ERROR;
}
