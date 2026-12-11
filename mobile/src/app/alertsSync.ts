import { useCallback, useEffect, useRef } from 'react';
import { alertDevice, type AlertDevice } from '../core/alerts';
import { store as appStore, type PayPlanStore } from '../core/store';
import {
  alertStateJson,
  planAlerts,
  readAlertState,
  type AlertWords,
} from '../domain/alerts';
import type { PlanMath } from '../domain/plan';
import type { HomeState } from '../features/plan/hooks/useHome';
import { useStrings, type Strings } from '../i18n';
import { formatRupees } from '../ui';

/** The words of each alert in the app's language; amounts from the engine. */
export function alertWords(s: Strings): AlertWords {
  const day = (iso: string) => {
    const [, m, d] = iso.split('-').map(Number);
    return `${d} ${s.goal.monthsLong[m - 1]}`;
  };
  return {
    limit: (level, left, daily) =>
      level === 100
        ? [s.alerts.limit100Title, s.alerts.limit100Body]
        : [
            s.alerts.limit80Title,
            s.alerts.limit80Body(formatRupees(left), formatRupees(daily)),
          ],
    salary: () => [s.alerts.salaryTitle, s.alerts.salaryBody],
    bill: (name, amount, due) => [
      s.alerts.billTitle(name),
      s.alerts.billBody(formatRupees(amount), day(due)),
    ],
    weekly: (spent, left, daily) => [
      s.alerts.weeklyTitle,
      s.alerts.weeklyBody(
        formatRupees(spent),
        formatRupees(left),
        formatRupees(daily),
      ),
    ],
  };
}

/** Plans again with the last figures, after the alert settings change. */
let replan: (() => void) | null = null;
export function replanAlerts(): void {
  replan?.();
}

export interface AlertsSyncDeps {
  device: AlertDevice;
  store: Pick<PayPlanStore, 'fixedCosts'>;
  now: () => Date;
}

const defaults: AlertsSyncDeps = {
  device: alertDevice,
  store: appStore,
  now: () => new Date(),
};

/**
 * Keeps the phone's alerts in step with Home (FR-42 to FR-44): each time
 * Home's figures change, the alerts due now are shown and the schedule is
 * replaced. Runs one plan at a time; a failure leaves the last schedule.
 */
export function useAlertsSync(
  math: PlanMath,
  deps: AlertsSyncDeps = defaults,
): (home: HomeState) => void {
  const s = useStrings();
  const last = useRef<HomeState | null>(null);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const { device, store, now } = deps;

  const run = useCallback(
    (home: HomeState) => {
      const { cycle, nextPayDay } = home;
      if (
        home.loading ||
        home.failed ||
        cycle === null ||
        nextPayDay === null
      ) {
        return;
      }
      last.current = home;
      queue.current = queue.current.then(async () => {
        try {
          const saved = readAlertState(await device.read());
          const plan = await planAlerts({
            now: now(),
            settings: saved.settings,
            memory: saved.memory,
            month: {
              cycle,
              nextPayDay,
              spendMonth: home.spendMonth,
              spent: home.spent,
              spendLeft: home.spendLeft,
              daily: home.daily,
              spends: home.spends,
            },
            fixedCosts: await store.fixedCosts(),
            math,
            words: alertWords(s),
          });
          if (plan === null) {
            return;
          }
          const memory = { ...plan.memory };
          if (!memory.asked && !device.allowed()) {
            // Once, when the first plan is ready (Android 13+ asks).
            memory.asked = true;
            await device.write(alertStateJson({ ...saved, memory }));
            await device.ask().catch(() => false);
          }
          await device.write(alertStateJson({ ...saved, memory }));
          await device.show(plan.now);
          await device.schedule(plan.scheduled);
        } catch {
          // Alerts are worked out again the next time Home changes.
        }
      });
    },
    [device, store, now, math, s],
  );

  useEffect(() => {
    replan = () => last.current && run(last.current);
    // A new language rewrites the alerts already scheduled.
    replan();
    return () => {
      replan = null;
    };
  }, [run]);

  return run;
}
