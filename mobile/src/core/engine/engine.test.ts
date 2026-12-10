/// <reference types="node" />
import * as fs from 'fs';
import * as path from 'path';
import {
  decodeEnvelope,
  EngineContractMismatch,
  EngineTransport,
  Json,
  PayPlanEngine,
} from './engine';

/**
 * Replays the engine's golden contract files (engine/mobile/testdata/golden)
 * through the JavaScript side of the bridge: the request must serialise to the
 * same JSON, and the recorded response must decode without loss. The real
 * native engine is replayed on a device in phase 2 (ADR-0007).
 */
const GOLDEN_DIR = path.join(
  __dirname,
  '../../../../engine/mobile/testdata/golden',
);

type Golden = {
  method: string;
  request: Json;
  response: { result?: Json; error?: Record<string, Json> };
};

const goldens: [string, Golden][] = fs
  .readdirSync(GOLDEN_DIR)
  .filter(f => f.endsWith('.json'))
  .sort()
  .map(f => [f, JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, f), 'utf8'))]);

/** Answers with the golden response when called with the golden method and request. */
function replaying(g: Golden): EngineTransport {
  return {
    contractVersion: () => 1,
    call: async (method, request) => {
      expect(method).toBe(g.method);
      expect(JSON.parse(request)).toEqual(g.request);
      return JSON.stringify(g.response);
    },
  };
}

test('golden files are present', () => {
  expect(goldens.length).toBeGreaterThanOrEqual(17);
});

describe.each(goldens)('golden %s', (_name, g) => {
  test('decodes exactly', async () => {
    const got = await new PayPlanEngine(replaying(g)).call(g.method, g.request);
    if (g.response.result !== undefined) {
      expect(got).toEqual({ ok: true, result: g.response.result });
    } else {
      const e = g.response.error!;
      expect(got).toEqual({
        ok: false,
        code: e.code,
        message: e.message,
        ...(e.shortfall !== undefined ? { shortfall: e.shortfall } : {}),
        ...(e.left !== undefined ? { left: e.left } : {}),
      });
    }
  });
});

describe('decodeEnvelope', () => {
  test('rejects non-JSON', () => {
    expect(decodeEnvelope('nope')).toMatchObject({
      ok: false,
      code: 'internal',
    });
  });
  test('rejects an envelope with neither result nor error', () => {
    expect(decodeEnvelope('{}')).toMatchObject({ ok: false, code: 'internal' });
  });
  test('rejects a non-object envelope', () => {
    expect(decodeEnvelope('[1]')).toMatchObject({
      ok: false,
      code: 'internal',
    });
  });
  test('rejects money beyond the safe integer range', () => {
    expect(
      decodeEnvelope('{"result":{"amount":9007199254740993}}'),
    ).toMatchObject({
      ok: false,
      code: 'internal',
    });
  });
  test('rejects fractional numbers', () => {
    expect(decodeEnvelope('{"result":{"amount":1.5}}')).toMatchObject({
      ok: false,
    });
  });
});

describe('PayPlanEngine', () => {
  test('checkContract accepts the expected version', () => {
    const t: EngineTransport = {
      contractVersion: () => 1,
      call: async () => '{}',
    };
    expect(() => new PayPlanEngine(t).checkContract()).not.toThrow();
  });
  test('checkContract fails fast on a mismatch', () => {
    const t: EngineTransport = {
      contractVersion: () => 2,
      call: async () => '{}',
    };
    expect(() => new PayPlanEngine(t).checkContract()).toThrow(
      EngineContractMismatch,
    );
  });
  test('a failing native call becomes an internal error', async () => {
    const t: EngineTransport = {
      contractVersion: () => 1,
      call: async () => {
        throw new Error('boom');
      },
    };
    expect(await new PayPlanEngine(t).call('split', {})).toMatchObject({
      ok: false,
      code: 'internal',
    });
  });
});
