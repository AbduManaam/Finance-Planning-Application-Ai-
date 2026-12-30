import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import {
  I18nProvider,
  en,
  hi,
  ml,
  stringsFor,
  useLanguage,
  useStrings,
} from './index';
import { AppText } from '../ui';

function flatten(
  obj: Record<string, unknown>,
  prefix = '',
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    const key = prefix ? `${prefix}.${k}` : k;
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      Object.assign(out, flatten(v as Record<string, unknown>, key));
    } else {
      out[key] = v;
    }
  }
  return out;
}

describe('i18n translation parity (en / ml / hi)', () => {
  const flatEn = flatten(en as unknown as Record<string, unknown>);
  const flatMl = flatten(ml as unknown as Record<string, unknown>);
  const flatHi = flatten(hi as unknown as Record<string, unknown>);
  const enKeys = Object.keys(flatEn).sort();

  test('en, ml, and hi share the exact same key set, types, and function arities', () => {
    expect(Object.keys(flatMl).sort()).toEqual(enKeys);
    expect(Object.keys(flatHi).sort()).toEqual(enKeys);

    for (const key of enKeys) {
      const eVal = flatEn[key];
      const mVal = flatMl[key];
      const hVal = flatHi[key];
      expect(typeof mVal).toBe(typeof eVal);
      expect(typeof hVal).toBe(typeof eVal);
      if (typeof eVal === 'function') {
        expect((mVal as (...a: unknown[]) => unknown).length).toBe(eVal.length);
        expect((hVal as (...a: unknown[]) => unknown).length).toBe(eVal.length);
      }
      if (typeof eVal === 'string') {
        expect((mVal as string).trim().length).toBeGreaterThan(0);
        expect((hVal as string).trim().length).toBeGreaterThan(0);
      }
    }
  });

  test('function formatters preserve interpolated numbers across en, ml, and hi', () => {
    expect(en.auth.errors.rate_limited(30)).toContain('30');
    expect(ml.auth.errors.rate_limited(30)).toContain('30');
    expect(hi.auth.errors.rate_limited(30)).toContain('30');
    expect(hi.auth.errors.rate_limited()).not.toContain('undefined');

    expect(en.account.errors.rate_limited(45)).toContain('45');
    expect(ml.account.errors.rate_limited(45)).toContain('45');
    expect(hi.account.errors.rate_limited(45)).toContain('45');
    expect(hi.account.errors.rate_limited()).not.toContain('undefined');

    expect(en.mint.deleteScreen.errors.rate_limited(15)).toContain('15');
    expect(ml.mint.deleteScreen.errors.rate_limited(15)).toContain('15');
    expect(hi.mint.deleteScreen.errors.rate_limited(15)).toContain('15');

    expect(hi.auth.resendIn(10)).toContain('10');
  });

  test('obsolete phone authentication and SMS OTP keys are removed while legitimate bank SMS strings remain', () => {
    const obsoleteKeys = [
      'auth.phoneLabel',
      'auth.phonePlaceholder',
      'auth.getCode',
      'auth.otpTitle',
      'auth.otpSentTo',
      'auth.otpLabel',
      'auth.changeNumber',
      'auth.resend',
      'auth.verify',
      'auth.verified',
      'auth.devHint',
      'auth.errors.invalid_phone',
      'auth.errors.wrong_code',
      'auth.errors.code_expired',
      'auth.errors.too_many_attempts',
    ];
    for (const k of obsoleteKeys) {
      expect(k in flatEn).toBe(false);
      expect(k in flatMl).toBe(false);
      expect(k in flatHi).toBe(false);
    }

    // No mobile-number sign-in guidance leaks in Google auth error fallback.
    for (const table of [en, ml, hi]) {
      expect(table.auth.errors.no_google_account).not.toMatch(/mobile|मोबाइल/i);
      expect(table.auth.errors.google_failed).not.toMatch(/mobile|मोबाइल/i);
    }

    // Legitimate bank SMS tracking strings remain intact in all three languages.
    for (const table of [en, ml, hi]) {
      expect(table.sms.importTitle.length).toBeGreaterThan(0);
      expect(table.sms.scanMessages.length).toBeGreaterThan(0);
    }
  });

  test('I18nProvider and stringsFor switch between en, ml, and hi cleanly', async () => {
    expect(stringsFor('en')).toBe(en);
    expect(stringsFor('ml')).toBe(ml);
    expect(stringsFor('hi')).toBe(hi);

    function Probe() {
      const lang = useLanguage();
      const s = useStrings();
      return React.createElement(
        AppText,
        { testID: 'probe' },
        `${lang}:${s.home.dashboard}`,
      );
    }

    let tree: ReactTestRenderer.ReactTestRenderer;
    await act(async () => {
      tree = ReactTestRenderer.create(
        React.createElement(I18nProvider, {
          language: 'hi',
          children: React.createElement(Probe),
        }),
      );
    });
    const text = tree!.root.findByProps({ testID: 'probe' }).props.children;
    expect(text).toBe(`hi:${hi.home.dashboard}`);
  });
});
