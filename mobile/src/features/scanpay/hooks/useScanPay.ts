import { useCallback, useEffect, useRef, useState } from 'react';
import { entitlement, type EntitlementSource } from '../../../core/entitlement';
import {
  CameraPermissionDenied,
  NoQrInImage,
  scanPayDevice,
  ScannerUnavailable,
  type ScanPayDevice,
  type UpiOutcome,
} from '../../../core/scanpay';
import {
  onStoreChanged,
  store as appStore,
  StoreError,
  type BucketKind,
  type PayPlanStore,
  type ScanPayment,
  type StoreArea,
} from '../../../core/store';
import { includes } from '../../../domain/entitlement';
import type { Afford } from '../../../domain/plan';
import {
  parseUpiQr,
  upiPayeeAddress,
  upiPayLink,
  type UpiQr,
} from '../../../domain/scanpay/upi';

export type { ScanPayment } from '../../../core/store';
export type { Afford } from '../../../domain/plan';
export type { UpiOutcome } from '../../../core/scanpay';

/** What Scan & Pay needs from outside; real modules in the app, fakes in tests. */
export interface ScanPayDeps {
  store: Pick<
    PayPlanStore,
    'scanStart' | 'scanConfirm' | 'scanPayments' | 'smsSettings'
  >;
  device: ScanPayDevice;
  entitlement: EntitlementSource;
  subscribe: (listener: (area: StoreArea) => void) => () => void;
}

const defaults: ScanPayDeps = {
  store: appStore,
  device: scanPayDevice,
  entitlement,
  subscribe: onStoreChanged,
};

/** A bucket a payment can come from, as the plan names it. */
export interface PayBucket {
  name: string;
  kind: BucketKind;
}

export type ScanProblem =
  /** The QR is not a UPI payment code. */
  | 'not_upi'
  /** The chosen gallery image contained no readable QR code. */
  | 'no_qr'
  /** The user declined Android camera access. */
  | 'camera_denied'
  /** The camera scanner could not open on this phone. */
  | 'no_scanner'
  | 'no_upi_app'
  | 'amount'
  /** The store refused or failed: shown, never hidden. */
  | 'not_saved';

export type ScanStep =
  | { kind: 'loading' }
  /** Free plan: an upgrade prompt instead of the feature (FR-68, FR-92). */
  | { kind: 'upgrade' }
  | { kind: 'start' }
  | { kind: 'details'; qr: UpiQr; payeeAddress: string | null }
  /** The UPI app is open. */
  | { kind: 'paying' }
  /** Back from the UPI app: only the user says whether they paid. */
  | {
      kind: 'ask';
      id: number;
      amountPaise: number;
      payeeName: string | null;
      payeeAddress: string | null;
      outcome: UpiOutcome;
    }
  | { kind: 'done'; payment: ScanPayment };

export interface ScanPayState {
  step: ScanStep;
  problem: ScanProblem | null;
  /** Latest hand-offs, newest first. */
  recent: ScanPayment[];
  /** Bank SMS tracking is on, so payments are confirmed by SMS (FR-70). */
  smsOn: boolean;
}

/**
 * Scan & Pay (FR-68 to FR-70): scan a UPI QR, choose the amount and bucket,
 * see the budget check, then pay in the user's own UPI app. PayPlan never
 * pays (FR-101); the spend is added only when the user says they paid, and a
 * bank SMS confirms it later.
 */
export function useScanPay(deps: ScanPayDeps = defaults) {
  const { store, device, subscribe } = deps;
  const source = deps.entitlement;
  const payInFlight = useRef(false);
  const confirmingIds = useRef(new Set<number>());
  const [state, setState] = useState<ScanPayState>({
    step: { kind: 'loading' },
    problem: null,
    recent: [],
    smsOn: false,
  });

  const load = useCallback(async () => {
    try {
      const [recent, sms] = await Promise.all([
        store.scanPayments(),
        store.smsSettings(),
      ]);
      setState(s => ({ ...s, recent, smsOn: sms.enabled }));
    } catch (e) {
      if (!(e instanceof StoreError)) {
        throw e;
      }
      setState(s => ({ ...s, problem: 'not_saved' }));
    }
  }, [store]);

  useEffect(() => {
    let live = true;
    source.tier().then(tier => {
      if (live) {
        const allowed = includes(tier, 'scan_pay');
        setState(s => ({
          ...s,
          step: { kind: allowed ? 'start' : 'upgrade' },
        }));
        if (allowed) {
          load();
        }
      }
    });
    // A bank SMS can confirm a payment while this screen is open.
    const unsubscribe = subscribe(area => {
      if (area === 'ledger' || area === 'sms') {
        load();
      }
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [source, subscribe, load]);

  const fail = (problem: ScanProblem) => setState(s => ({ ...s, problem }));

  const readQr = useCallback(async (reader: () => Promise<string>) => {
    let text: string;
    try {
      text = await reader();
    } catch (e) {
      if (e instanceof CameraPermissionDenied) {
        return fail('camera_denied');
      }
      if (e instanceof NoQrInImage) {
        return fail('no_qr');
      }
      if (!(e instanceof ScannerUnavailable)) {
        throw e;
      }
      return fail('no_scanner');
    }
    if (text === '') {
      return; // The user closed the scanner or picker.
    }
    const qr = parseUpiQr(text);
    setState(s =>
      qr === null
        ? { ...s, problem: 'not_upi' }
        : {
            ...s,
            problem: null,
            step: {
              kind: 'details',
              qr,
              payeeAddress: upiPayeeAddress(qr.raw),
            },
          },
    );
  }, []);

  const scan = useCallback(
    () => readQr(() => device.scanQr()),
    [readQr, device],
  );
  const scanFromGallery = useCallback(
    () => readQr(() => device.scanQrFromGallery()),
    [readQr, device],
  );

  /**
   * Records the hand-off, then opens the UPI app. `chooserTitle` is the
   * phone's "Pay with" list title, in the user's language.
   */
  const pay = useCallback(
    async (
      qr: UpiQr,
      amountPaise: number,
      bucket: PayBucket,
      chooserTitle: string,
    ) => {
      if (payInFlight.current) {
        return;
      }
      const link = upiPayLink(qr, amountPaise);
      const handoff = link === null ? null : parseUpiQr(link);
      const payeeAddress = link === null ? null : upiPayeeAddress(link);
      if (
        link === null ||
        handoff === null ||
        handoff.amountPaise !== amountPaise ||
        payeeAddress === null
      ) {
        return fail(
          qr.amountPaise !== null && qr.amountPaise !== amountPaise
            ? 'amount'
            : Number.isSafeInteger(amountPaise) && amountPaise > 0
            ? 'not_upi'
            : 'amount',
        );
      }
      payInFlight.current = true;
      try {
        if (!(await device.hasUpiApp())) {
          return fail('no_upi_app');
        }
        let id: number;
        try {
          const saved = await store.scanStart({
            payeeName: handoff.payeeName,
            amountPaise: handoff.amountPaise,
            bucketName: bucket.name,
            bucketKind: bucket.kind,
            category: null,
          });
          if ('problems' in saved) {
            return fail(
              saved.problems.includes('AmountNotPositive') ||
                saved.problems.includes('AmountTooLarge')
                ? 'amount'
                : 'not_saved',
            );
          }
          id = saved.id;
        } catch (e) {
          if (!(e instanceof StoreError)) {
            throw e;
          }
          return fail('not_saved');
        }
        setState(s => ({ ...s, problem: null, step: { kind: 'paying' } }));
        // Preserve uncertain outcomes on rejected promises; never mark unknown payment failures unpaid.
        const outcome = await device
          .pay(link, chooserTitle)
          .catch((): UpiOutcome => 'unknown');
        if (outcome === 'no_app') {
          // Only when launch definitively failed with no compatible UPI app: close as not paid.
          await store.scanConfirm(id, false).catch(() => null);
          setState(s => ({
            ...s,
            problem: 'no_upi_app',
            step: { kind: 'start' },
          }));
          load();
          return;
        }
        setState(s => ({
          ...s,
          step: {
            kind: 'ask',
            id,
            amountPaise: handoff.amountPaise!,
            payeeName: handoff.payeeName,
            payeeAddress,
            outcome,
          },
        }));
      } finally {
        payInFlight.current = false;
      }
    },
    [device, store, load],
  );

  /** The user's answer: "I paid" adds the spend; "not paid" adds nothing. */
  const answer = useCallback(
    async (id: number, paid: boolean) => {
      if (confirmingIds.current.has(id)) {
        return;
      }
      confirmingIds.current.add(id);
      try {
        const payment = await store.scanConfirm(id, paid);
        setState(s => ({
          ...s,
          problem: null,
          step: paid ? { kind: 'done', payment } : { kind: 'start' },
        }));
      } catch (e) {
        if (!(e instanceof StoreError)) {
          throw e;
        }
        // `rejected`: answered already (another screen); show the list as it is.
        setState(s => ({
          ...s,
          problem: e.code === 'rejected' ? null : 'not_saved',
          step: { kind: 'start' },
        }));
      } finally {
        confirmingIds.current.delete(id);
      }
      load();
    },
    [store, load],
  );

  const restart = useCallback(
    () => setState(s => ({ ...s, problem: null, step: { kind: 'start' } })),
    [],
  );

  const openSettings = useCallback(() => {
    device.openSettings().catch(() => {});
  }, [device]);

  const copyUpiId = useCallback(
    (upiId: string) => {
      device.copyText?.(upiId);
    },
    [device],
  );

  return {
    ...state,
    scan,
    scanFromGallery,
    pay,
    answer,
    restart,
    openSettings,
    copyUpiId,
  };
}

/**
 * The budget check before paying (FR-68): what the payment does to Spend
 * left and today's safe-to-spend, from the engine. Only a payment from a
 * Spend bucket changes those, as on Home.
 */
export function useBudgetCheck(
  amountPaise: number | null,
  bucket: PayBucket | undefined,
  check: (price: number) => Promise<Afford | null>,
): Afford | null {
  const [preview, setPreview] = useState<Afford | null>(null);
  const fromSpend = bucket?.kind === 'spend';
  useEffect(() => {
    let live = true;
    if (amountPaise === null || amountPaise <= 0 || !fromSpend) {
      setPreview(null);
      return;
    }
    check(amountPaise).then(r => live && setPreview(r));
    return () => {
      live = false;
    };
  }, [amountPaise, fromSpend, check]);
  return preview;
}
