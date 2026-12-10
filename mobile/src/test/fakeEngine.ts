/**
 * Replays engine calls recorded from the real Go engine (arjunEngine.json,
 * Arjun's must-pass numbers from CLAUDE.md), so screen tests show engine
 * output without the native module. An unrecorded call fails loudly.
 */
import { PayPlanEngine, type EngineTransport } from '../core/engine/engine';
import recorded from './arjunEngine.json';

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonical);
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as object)
        .sort()
        .map(k => [k, canonical((value as Record<string, unknown>)[k])]),
    );
  }
  return value;
}

const key = (method: string, request: unknown) =>
  `${method} ${JSON.stringify(canonical(request))}`;

const table = new Map(
  (recorded as { method: string; request: unknown; response: unknown }[]).map(
    c => [key(c.method, c.request), JSON.stringify(c.response)],
  ),
);

export const recordedEngineTransport: EngineTransport = {
  contractVersion: () => 1,
  call: async (method, request) =>
    table.get(key(method, JSON.parse(request))) ??
    JSON.stringify({
      error: { code: 'unrecorded', message: `${method} ${request}` },
    }),
};

export function recordedEngine(): PayPlanEngine {
  return new PayPlanEngine(recordedEngineTransport);
}
