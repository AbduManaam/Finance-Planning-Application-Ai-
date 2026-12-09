/**
 * Typed access to the Go money engine (ADR-0004, ADR-0007).
 *
 * Money in requests and results is integer paise. JavaScript numbers hold
 * integers exactly up to Number.MAX_SAFE_INTEGER (about ₹90 lakh crore), so
 * paise are carried as numbers, but this module never does arithmetic on them
 * and rejects any engine number that is not a safe integer. Every money number
 * shown in the app comes from the engine.
 */

/** A JSON value as decoded from the engine. */
export type Json =
  | null
  | boolean
  | number
  | string
  | Json[]
  | { [key: string]: Json };

export type EngineResult =
  | { ok: true; result: Json }
  | {
      ok: false;
      code: string;
      message: string;
      /** Set for income below fixed costs (FR-40), in paise. */
      shortfall?: number;
      /** Set for an unfinished zero-based plan (FR-23), in paise. */
      left?: number;
    };

/** The engine's single entry point; the native module in the app, a fake in tests. */
export interface EngineTransport {
  call(method: string, request: string): Promise<string>;
  contractVersion(): number;
}

/** Must equal `ContractVersion` in engine/mobile/mobile.go. */
export const EXPECTED_CONTRACT_VERSION = 1;

export class EngineContractMismatch extends Error {
  constructor(expected: number, actual: number) {
    super(`engine contract ${actual}, app expects ${expected}`);
    this.name = 'EngineContractMismatch';
  }
}

export class PayPlanEngine {
  constructor(private readonly transport: EngineTransport) {}

  /** Fails fast at startup if the bundled engine speaks another contract. */
  checkContract(): void {
    const actual = this.transport.contractVersion();
    if (actual !== EXPECTED_CONTRACT_VERSION) {
      throw new EngineContractMismatch(EXPECTED_CONTRACT_VERSION, actual);
    }
  }

  /** Calls `method` with `request` and decodes the envelope. Never throws. */
  async call(method: string, request: Json): Promise<EngineResult> {
    let raw: string;
    try {
      raw = await this.transport.call(method, JSON.stringify(request));
    } catch (e) {
      return internal(`native call failed: ${String(e)}`);
    }
    return decodeEnvelope(raw);
  }
}

/** Decodes `{"result": …}` or `{"error": {…}}`; anything else is an internal error. */
export function decodeEnvelope(raw: string): EngineResult {
  let envelope: unknown;
  try {
    envelope = JSON.parse(raw);
  } catch {
    return internal('envelope is not JSON');
  }
  if (!isObject(envelope)) {
    return internal('envelope is not a JSON object');
  }
  if ('result' in envelope) {
    const result = envelope.result as Json;
    return allSafeIntegers(result)
      ? { ok: true, result }
      : internal('number outside the safe integer range');
  }
  const error = envelope.error;
  if (isObject(error)) {
    const decoded: EngineResult = {
      ok: false,
      code: typeof error.code === 'string' ? error.code : 'internal',
      message: typeof error.message === 'string' ? error.message : '',
    };
    const shortfall = paise(error.shortfall);
    const left = paise(error.left);
    if (shortfall !== undefined) {
      decoded.shortfall = shortfall;
    }
    if (left !== undefined) {
      decoded.left = left;
    }
    return decoded;
  }
  return internal('envelope has neither result nor error');
}

function internal(why: string): EngineResult {
  return {
    ok: false,
    code: 'internal',
    message: `malformed engine response: ${why}`,
  };
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function paise(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isSafeInteger(v) ? v : undefined;
}

/** True when every number in `v` is an exact integer (engine output has no fractions). */
function allSafeIntegers(v: Json): boolean {
  if (typeof v === 'number') {
    return Number.isSafeInteger(v);
  }
  if (Array.isArray(v)) {
    return v.every(allSafeIntegers);
  }
  if (v !== null && typeof v === 'object') {
    return Object.values(v).every(allSafeIntegers);
  }
  return true;
}
