import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';

export const LIMITS = { parallel: 2, retries: 2, callsPerRun: 120, timeoutMs: 10 * 60_000 };
export const MODELS = { work: 'claude-opus-5-5', judge: 'claude-sonnet-5-5' };

export class RunStopped extends Error {}
export class CallFailed extends Error {}

export type RawCall = { model: string; system: string; input: string; jsonSchema: string };
export type Transport = (call: RawCall) => Promise<unknown>;

export function claudeArgs({ model, system, jsonSchema }: Omit<RawCall, 'input'>): string[] {
  return [
    '-p', '--model', model, '--system-prompt', system, '--json-schema', jsonSchema, '--output-format', 'json',
    '--tools', '', '--safe-mode', '--strict-mcp-config', '--no-session-persistence',
  ];
}

// On Windows an npm install puts only a .cmd launcher on PATH, which spawn cannot start without a shell.
export function findClaude(pathVariable = process.env.PATH ?? '', platform = process.platform): string {
  if (platform !== 'win32') return 'claude';
  const candidates = pathVariable
    .split(';')
    .filter(Boolean)
    .flatMap((d) => [join(d, 'claude.exe'), join(d, 'node_modules/@anthropic-ai/claude-code/bin/claude.exe')]);
  return candidates.find((path) => existsSync(path)) ?? 'claude';
}

type Spawn = (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;

function removeFolder(path: string) {
  try {
    rmSync(path, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    // A leftover empty temp folder is not worth losing a finished answer.
  }
}

export const createTransport = (start: Spawn = spawn, timeoutMs = LIMITS.timeoutMs): Transport => (call) =>
  new Promise((resolve, reject) => {
    const cwd = mkdtempSync(join(tmpdir(), 'bid-room-'));
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    const child = start(findClaude(), claudeArgs(call), { cwd, env, stdio: ['pipe', 'pipe', 'pipe'], timeout: timeoutMs, windowsHide: true });
    let out = '';
    let err = '';
    child.stdout!.setEncoding('utf8').on('data', (chunk: string) => (out += chunk));
    child.stderr!.setEncoding('utf8').on('data', (chunk: string) => (err += chunk));
    child.on('error', (error) => reject(new RunStopped(`Claude Code could not start: ${error.message}`)));
    child.on('close', (code) => {
      removeFolder(cwd);
      try {
        resolve(readResult(out));
      } catch (error) {
        if (error instanceof RunStopped) reject(error);
        else reject(new CallFailed(`Claude call failed (exit ${code}): ${String(error)} ${err.slice(0, 300)}`));
      }
    });
    child.stdin!.on('error', () => undefined);
    child.stdin!.end(call.input);
  });

export const claudeTransport: Transport = createTransport();

export function readResult(out: string): unknown {
  const parsed: unknown = JSON.parse(out);
  const last = z
    .looseObject({ is_error: z.boolean(), result: z.string().optional(), structured_output: z.unknown().optional() })
    .parse(Array.isArray(parsed) ? parsed.at(-1) : parsed);
  if (last.is_error) {
    const message = last.result ?? 'unknown error';
    if (/log ?in|logged in|authenticat|api key/i.test(message)) throw new RunStopped('Claude Code is not logged in. Run `claude` and log in first.');
    if (/usage limit|limit reached|hit your .*limit/i.test(message)) throw new RunStopped(`Usage limit: ${message}`);
    throw new CallFailed(message);
  }
  if (last.structured_output === undefined) throw new CallFailed('No structured output.');
  return last.structured_output;
}

export type Ask = <T>(request: {
  name: string;
  model: string;
  system: string;
  input: string;
  schema: z.ZodType<T>;
  // Checks beyond the shape. A failing answer is retried and never cached.
  validate?: (value: T) => void;
}) => Promise<T>;

export function createAsk(transport: Transport, cacheDirectory: string, limits = LIMITS): Ask {
  let calls = 0;
  let active = 0;
  const waiting: (() => void)[] = [];

  async function limited<T>(work: () => Promise<T>): Promise<T> {
    while (active >= limits.parallel) await new Promise<void>((resume) => waiting.push(resume));
    active++;
    try {
      return await work();
    } finally {
      active--;
      waiting.shift()?.();
    }
  }

  return async ({ name, model, system, input, schema, validate }) => {
    const accept = (raw: unknown) => {
      const value = schema.parse(raw);
      validate?.(value);
      return value;
    };
    // Claude Code rejects a schema that names its own meta-schema.
    const jsonSchema = JSON.stringify({ ...z.toJSONSchema(schema), $schema: undefined });
    const hash = createHash('sha256').update(JSON.stringify([model, system, input, jsonSchema])).digest('hex');
    const path = join(cacheDirectory, `${name}-${hash.slice(0, 24)}.json`);
    if (existsSync(path)) {
      try {
        return accept(JSON.parse(readFileSync(path, 'utf8')));
      } catch {
        rmSync(path, { force: true });
      }
    }

    return limited(async () => {
      let lastError = '';
      for (let attempt = 0; attempt <= limits.retries; attempt++) {
        if (++calls > limits.callsPerRun) throw new RunStopped(`Call limit of ${limits.callsPerRun} reached.`);
        try {
          const value = accept(await transport({ model, system, input, jsonSchema }));
          mkdirSync(cacheDirectory, { recursive: true });
          writeFileSync(`${path}.tmp`, JSON.stringify(value));
          renameSync(`${path}.tmp`, path);
          return value;
        } catch (error) {
          if (error instanceof RunStopped) throw error;
          lastError = String(error);
        }
      }
      throw new CallFailed(`${name}: ${lastError}`);
    });
  };
}
