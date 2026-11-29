import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { CallFailed, claudeArgs, createAsk, findClaude, readResult, RunStopped, type Transport } from '../pipeline/claude.ts';

const schema = z.strictObject({ n: z.number() });
const limits = { parallel: 2, retries: 2, callsPerRun: 5, timeoutMs: 1000 };
let cache = '';
beforeEach(() => (cache = mkdtempSync(join(tmpdir(), 'bid-room-test-'))));
afterEach(() => rmSync(cache, { recursive: true, force: true }));

const request = (input = 'x') => ({ name: 'stage', model: 'm', system: 's', input, schema });

function fake(...answers: unknown[]): { transport: Transport; count: () => number } {
  let count = 0;
  return {
    count: () => count,
    transport: async () => {
      const answer = answers[Math.min(count++, answers.length - 1)];
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

describe('createAsk', () => {
  it('returns valid output and caches it', async () => {
    const f = fake({ n: 1 });
    await createAsk(f.transport, cache, limits)(request());
    expect(await createAsk(f.transport, cache, limits)(request())).toEqual({ n: 1 });
    expect(f.count()).toBe(1);
  });
  it('sends a schema without a meta-schema key', async () => {
    let sent = '';
    const ask = createAsk(async (call) => ((sent = call.jsonSchema), { n: 1 }), cache, limits);
    await ask(request());
    expect(JSON.parse(sent)).toMatchObject({ type: 'object', additionalProperties: false });
    expect(sent).not.toContain('$schema');
  });
  it('retries invalid output and failed calls', async () => {
    const f = fake({ wrong: true }, new CallFailed('timeout'), { n: 2 });
    expect(await createAsk(f.transport, cache, limits)(request())).toEqual({ n: 2 });
  });
  it('gives up after two retries and caches nothing', async () => {
    const f = fake({ wrong: true });
    await expect(createAsk(f.transport, cache, limits)(request())).rejects.toBeInstanceOf(CallFailed);
    expect(f.count()).toBe(3);
    expect(readdirSync(cache)).toEqual([]);
  });
  it('does not retry when the run must stop', async () => {
    const f = fake(new RunStopped('login'));
    await expect(createAsk(f.transport, cache, limits)(request())).rejects.toBeInstanceOf(RunStopped);
    expect(f.count()).toBe(1);
  });
  it('stops at the call limit, counting retries', async () => {
    const f = fake({ wrong: true });
    const ask = createAsk(f.transport, cache, limits);
    await expect(ask(request('a'))).rejects.toBeInstanceOf(CallFailed);
    await expect(ask(request('b'))).rejects.toBeInstanceOf(RunStopped);
    expect(f.count()).toBe(5);
  });
  it('never runs more than two calls at once', async () => {
    let active = 0;
    let most = 0;
    const ask = createAsk(
      async () => {
        most = Math.max(most, ++active);
        await new Promise((done) => setTimeout(done, 5));
        active--;
        return { n: 1 };
      },
      cache,
      limits,
    );
    await Promise.all(['a', 'b', 'c', 'd', 'e'].map((input) => ask(request(input))));
    expect(most).toBe(2);
  });
});

describe('Claude Code output', () => {
  it('reads structured output from either output shape', () => {
    expect(readResult(JSON.stringify({ is_error: false, structured_output: { n: 1 } }))).toEqual({ n: 1 });
    expect(readResult(JSON.stringify([{}, { is_error: false, structured_output: { n: 1 } }]))).toEqual({ n: 1 });
  });
  it('separates login and limit problems from failed calls', () => {
    const error = (result: string) => () => readResult(JSON.stringify({ is_error: true, result }));
    expect(error('Not logged in')).toThrow(RunStopped);
    expect(error('Claude usage limit reached')).toThrow(RunStopped);
    expect(error('overloaded')).toThrow(CallFailed);
    expect(() => readResult(JSON.stringify({ is_error: false }))).toThrow(CallFailed);
  });
  it('falls back to the plain command name', () => {
    expect(findClaude('', 'win32')).toBe('claude');
    expect(findClaude('/usr/bin', 'linux')).toBe('claude');
  });
  it('gives the model no tools', () => {
    const args = claudeArgs({ model: 'm', system: 's', jsonSchema: '{}' });
    expect(args[args.indexOf('--tools') + 1]).toBe('');
    expect(args).toContain('--safe-mode');
    expect(args).not.toContain('--bare');
  });
});
