/**
 * Money alerts on the phone (FR-42, FR-43, FR-44, FR-84, FR-85): which
 * alerts to show now and which to schedule, from the plan the app already
 * worked out. Every amount comes from the engine or is a stored value; this
 * file only compares dates and percentages and never does money math.
 * No alert goes through a server.
 */
import type { Cycle, FixedCost, Spend } from '../core/store';
import { addDays, daysFrom, isoDay, payDateOfMonth } from './cycle';
import type { PlanMath } from './plan';

/** What the user chose in Settings (FR-44). Times are minutes after midnight. */
export interface AlertSettings {
  /** Spend 80% and 100% used (FR-42). */
  limits: boolean;
  /** Pay day with no salary seen by 8 PM (FR-43, FR-84). */
  salary: boolean;
  /** A fixed cost due tomorrow (FR-43). */
  bills: boolean;
  /** Sunday evening summary of the week (FR-43). */
  weekly: boolean;
  quiet: boolean;
  quietFrom: number;
  quietTo: number;
}

export const DEFAULT_ALERT_SETTINGS: AlertSettings = {
  limits: true,
  salary: true,
  bills: true,
  weekly: true,
  quiet: true,
  quietFrom: 22 * 60,
  quietTo: 7 * 60,
};

/**
 * What the app remembers between runs. Holds no money: alert ids are dates,
 * levels and stored row ids.
 */
export interface AlertMemory {
  /** Limit alerts already shown or scheduled, so each fires once a month. */
  sent: string[];
  /** A limit alert held back by quiet hours: shown when they end. */
  deferred: { id: string; level: LimitLevel; fireAt: number } | null;
  /** Android's notification prompt was shown once (Android 13+). */
  asked: boolean;
}

export const EMPTY_MEMORY: AlertMemory = {
  sent: [],
  deferred: null,
  asked: false,
};

export type AlertKind =
  | 'limit'
  | 'salary'
  | 'bill'
  | 'weekly'
  | 'sms_unsorted'
  | 'low_funded';
export type LimitLevel = 80 | 100;

/** One notification, ready for the phone to show at `fireAt` (epoch ms). */
export interface PlannedAlert {
  id: string;
  kind: AlertKind;
  fireAt: number;
  title: string;
  body: string;
  /**
   * Salary reminder only (FR-84): skip it if a bank SMS credit arrived at or
   * after this time (epoch ms).
   */
  creditSince?: number;
}

/** The words of each alert; amounts are paise, formatted by the caller. */
export interface AlertWords {
  limit(level: LimitLevel, left: number, daily: number): [string, string];
  salary(): [string, string];
  bill(name: string, amount: number, due: string): [string, string];
  weekly(spent: number, left: number, daily: number): [string, string];
  /** Weekly reminder when unsorted or pending bank SMS wait for review (FR-33). */
  smsUnsorted?(): [string, string];
  /** Alert when user-reported funds do not cover all protected bills/savings (ADR-0011). */
  lowFunded?(unpaid: number): [string, string];
}

/** Where the month stands, as Home worked it out (FR-41). */
export interface MonthState {
  cycle: Cycle;
  /** This month's Spend, in paise. */
  spendMonth: number;
  spent: number;
  spendLeft: number;
  daily: number;
  /** The month's spends; only Spend ones count here. */
  spends: Spend[];
  /** The day after the month's last day. */
  nextPayDay: string;
  /** Protected obligations that reported funds currently fail to cover (paise). */
  fundedShortfall?: number;
}

/** Bill reminders go out the day before, at 9 AM. */
export const BILL_AT = 9 * 60;
/** FR-84: the quieter reminder at 20:00 on the pay day. */
export const SALARY_AT = 20 * 60;
/** Sunday, 7 PM. */
export const WEEKLY_AT = 19 * 60;
/** FR-38: a salary up to 5 days early also counts. */
export const EARLY_CREDIT_DAYS = 5;
/** How far ahead bills are scheduled; the app plans again each time it opens. */
export const BILL_HORIZON_DAYS = 35;

/** The local time `minutes` after midnight on `day` ("YYYY-MM-DD"). */
export function timeOn(day: string, minutes: number): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, Math.floor(minutes / 60), minutes % 60);
}

function minutesOf(at: Date): number {
  return at.getHours() * 60 + at.getMinutes();
}

/**
 * The first moment at or after `at` outside quiet hours (FR-44). Quiet hours
 * may run past midnight (22:00–07:00); equal start and end means none.
 */
export function afterQuiet(at: Date, s: AlertSettings): Date {
  if (!s.quiet || s.quietFrom === s.quietTo) {
    return at;
  }
  const m = minutesOf(at);
  const day = isoDay(at);
  if (s.quietFrom < s.quietTo) {
    return m >= s.quietFrom && m < s.quietTo ? timeOn(day, s.quietTo) : at;
  }
  if (m >= s.quietFrom) {
    return timeOn(addDays(day, 1), s.quietTo);
  }
  return m < s.quietTo ? timeOn(day, s.quietTo) : at;
}

export function inQuiet(at: Date, s: AlertSettings): boolean {
  return afterQuiet(at, s).getTime() !== at.getTime();
}

/** The alert a share of Spend used calls for (FR-42). */
export function limitLevel(percent: number): LimitLevel | null {
  return percent >= 100 ? 100 : percent >= 80 ? 80 : null;
}

/**
 * Due dates of fixed costs from `from` to `to` (inclusive). A due day past
 * a short month's end falls on its last day, as pay days do (FR-7). Monthly
 * costs fall in every month; costs repeating every 2/3/6/12 months step
 * forward from their saved `nextDueYearMonth` anchor (FR-43).
 */
export function billDueDays(
  costs: FixedCost[],
  from: string,
  to: string,
): { cost: FixedCost; due: string }[] {
  const out: { cost: FixedCost; due: string }[] = [];
  for (const cost of costs) {
    const anchor = cost.nextDueYearMonth ?? null;
    if (cost.repeatMonths !== 1 && !isValidYearMonth(anchor)) {
      continue;
    }
    const ends =
      cost.endsOnEpochDay === null
        ? null
        : addDays('1970-01-01', cost.endsOnEpochDay);
    for (let month = from; month <= to; month = firstOfNextMonth(month)) {
      if (cost.repeatMonths !== 1 && anchor !== null) {
        const delta = monthIndex(month) - yearMonthIndex(anchor);
        if (delta < 0 || delta % cost.repeatMonths !== 0) {
          continue;
        }
      }
      const due = payDateOfMonth(month, cost.dueDay);
      if (due >= from && due <= to && (ends === null || due <= ends)) {
        out.push({ cost, due });
      }
    }
  }
  return out.sort((a, b) =>
    a.due === b.due ? a.cost.id - b.cost.id : a.due < b.due ? -1 : 1,
  );
}

function isValidYearMonth(ym: number | null): ym is number {
  return (
    ym !== null &&
    Number.isInteger(ym) &&
    ym >= 200001 &&
    ym <= 210012 &&
    ym % 100 >= 1 &&
    ym % 100 <= 12
  );
}

function yearMonthIndex(ym: number): number {
  return Math.floor(ym / 100) * 12 + ((ym % 100) - 1);
}

function monthIndex(day: string): number {
  const [y, m] = day.split('-').map(Number);
  return y * 12 + (m - 1);
}

function firstOfNextMonth(day: string): string {
  const [y, m] = day.split('-').map(Number);
  return m === 12
    ? `${y + 1}-01-01`
    : `${y}-${String(m + 1).padStart(2, '0')}-01`;
}

/** Sundays from `from` to `to` (inclusive). */
export function sundays(from: string, to: string): string[] {
  const out: string[] = [];
  const [y, m, d] = from.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  for (
    let day = addDays(from, (7 - weekday) % 7);
    day <= to;
    day = addDays(day, 7)
  ) {
    out.push(day);
  }
  return out;
}

export interface AlertPlan {
  /** Show these right away. */
  now: PlannedAlert[];
  /** Replace every scheduled alert on the phone with these. */
  scheduled: PlannedAlert[];
  memory: AlertMemory;
}

/**
 * Works out the alerts for the month as it stands. Called each time Home's
 * figures change and when Settings change; the phone's schedule is replaced
 * every time, so a spend, a new month or a turned-off alert never leaves a
 * stale notification behind. Null when the engine refused a figure.
 */
export async function planAlerts(input: {
  now: Date;
  settings: AlertSettings;
  memory: AlertMemory;
  month: MonthState;
  fixedCosts: FixedCost[];
  math: PlanMath;
  words: AlertWords;
  /** True when bank SMS tracking is enabled so Sunday unsorted reminders are armed (FR-33). */
  smsEnabled?: boolean;
}): Promise<AlertPlan | null> {
  const { now, settings, month, math, words } = input;
  const nowMs = now.getTime();
  const today = isoDay(now);
  const memory: AlertMemory = {
    ...input.memory,
    sent: input.memory.sent.filter(
      id =>
        id.startsWith(limitPrefix(month.cycle)) ||
        id === `low_funded:${month.cycle.start}`,
    ),
  };
  const shown: PlannedAlert[] = [];
  const scheduled: PlannedAlert[] = [];
  const later = (alert: Omit<PlannedAlert, 'fireAt'>, at: Date) => {
    const fireAt = afterQuiet(at, settings).getTime();
    if (fireAt > nowMs) {
      scheduled.push({ ...alert, fireAt });
    }
  };

  // FR-42: Spend 80% and 100% used, once each a month.
  if (memory.deferred !== null && memory.deferred.fireAt <= nowMs) {
    memory.deferred = null;
  }
  if (
    memory.deferred !== null &&
    !memory.deferred.id.startsWith(limitPrefix(month.cycle))
  ) {
    memory.deferred = null;
  }
  if (settings.limits) {
    const percent = await math.percentOf(month.spent, month.spendMonth);
    if (percent === null) {
      return null;
    }
    const level = limitLevel(percent);
    if (level !== null) {
      const id = `${limitPrefix(month.cycle)}${level}`;
      if (!memory.sent.includes(id)) {
        memory.sent = [
          ...memory.sent,
          ...(level === 100 ? [`${limitPrefix(month.cycle)}80`] : []),
          id,
        ].filter((v, i, all) => all.indexOf(v) === i);
        const at = afterQuiet(now, settings);
        if (at.getTime() === nowMs) {
          memory.deferred = null;
          const [title, body] = words.limit(
            level,
            month.spendLeft,
            month.daily,
          );
          shown.push({ id, kind: 'limit', fireAt: nowMs, title, body });
        } else {
          memory.deferred = { id, level, fireAt: at.getTime() };
        }
      }
    }
    if (memory.deferred !== null) {
      const d = memory.deferred;
      const [title, body] = words.limit(d.level, month.spendLeft, month.daily);
      scheduled.push({
        id: d.id,
        kind: 'limit',
        fireAt: d.fireAt,
        title,
        body,
      });
    }
  } else {
    memory.deferred = null;
  }

  // FR-43, FR-84: 8 PM on the pay day, unless a salary credit came in.
  if (settings.salary && today <= month.nextPayDay) {
    const [title, body] = words.salary();
    later(
      {
        id: `salary:${month.nextPayDay}`,
        kind: 'salary',
        title,
        body,
        creditSince: timeOn(
          addDays(month.nextPayDay, -EARLY_CREDIT_DAYS),
          0,
        ).getTime(),
      },
      timeOn(month.nextPayDay, SALARY_AT),
    );
  }

  // FR-43: a fixed cost due tomorrow, at 9 AM the day before.
  if (settings.bills) {
    const due = billDueDays(
      input.fixedCosts,
      addDays(today, 1),
      addDays(today, BILL_HORIZON_DAYS),
    );
    for (const { cost, due: day } of due) {
      const [title, body] = words.bill(cost.name, cost.amountPaise, day);
      later(
        { id: `bill:${cost.id}:${day}`, kind: 'bill', title, body },
        timeOn(addDays(day, -1), BILL_AT),
      );
    }
  }

  // FR-43: each Sunday this month. Spends only enter through the app, so
  // the figures hold until it opens again, when they are worked out anew.
  if (settings.weekly) {
    const spendSpends = month.spends.filter(sp => sp.bucketKind === 'spend');
    for (const sunday of sundays(today, month.cycle.end)) {
      const from = addDays(sunday, -6);
      const week = spendSpends
        .filter(sp => sp.spentOn >= from && sp.spentOn <= sunday)
        .map(sp => sp.amountPaise);
      const spent = await math.sum(week);
      const daily = await math.dailySafe(
        month.spendLeft,
        daysFrom(sunday, month.cycle.end) + 1,
      );
      if (spent === null || daily === null) {
        return null;
      }
      const [title, body] = words.weekly(spent, month.spendLeft, daily);
      later(
        { id: `weekly:${sunday}`, kind: 'weekly', title, body },
        timeOn(sunday, WEEKLY_AT),
      );
    }
  }

  // FR-33: weekly reminder on Sundays if bank SMS tracking is enabled; native
  // AlertReceiver checks live at fire time and stays quiet when nothing waits.
  if (input.smsEnabled && words.smsUnsorted) {
    const [title, body] = words.smsUnsorted();
    for (const sunday of sundays(today, month.cycle.end)) {
      later(
        { id: `sms_unsorted:${sunday}`, kind: 'sms_unsorted', title, body },
        timeOn(sunday, WEEKLY_AT),
      );
    }
  }

  // ADR-0011: warn once per cycle when reported available funds cannot cover protected obligations.
  if (
    settings.limits &&
    month.fundedShortfall &&
    month.fundedShortfall > 0 &&
    words.lowFunded
  ) {
    const id = `low_funded:${month.cycle.start}`;
    if (!memory.sent.includes(id)) {
      memory.sent = [...memory.sent, id];
      const [title, body] = words.lowFunded(month.fundedShortfall);
      const at = afterQuiet(now, settings);
      if (at.getTime() === nowMs) {
        shown.push({ id, kind: 'low_funded', fireAt: nowMs, title, body });
      } else {
        scheduled.push({
          id,
          kind: 'low_funded',
          fireAt: at.getTime(),
          title,
          body,
        });
      }
    }
  }

  scheduled.sort((a, b) => a.fireAt - b.fireAt || (a.id < b.id ? -1 : 1));
  return { now: shown, scheduled, memory };
}

function limitPrefix(cycle: Cycle): string {
  return `limit:${cycle.start}:`;
}

/** Settings and memory as the phone saves them. */
export interface AlertState {
  settings: AlertSettings;
  memory: AlertMemory;
}

/** Reads the saved state, filling anything missing or malformed with defaults. */
export function readAlertState(json: string | null): AlertState {
  const raw = parse(json);
  return {
    settings: readSettings(asRecord(raw.settings)),
    memory: readMemory(asRecord(raw.memory)),
  };
}

export function alertStateJson(state: AlertState): string {
  return JSON.stringify(state);
}

function readSettings(raw: Record<string, unknown>): AlertSettings {
  const s = { ...DEFAULT_ALERT_SETTINGS };
  for (const key of ['limits', 'salary', 'bills', 'weekly', 'quiet'] as const) {
    const v = raw[key];
    if (typeof v === 'boolean') {
      s[key] = v;
    }
  }
  for (const key of ['quietFrom', 'quietTo'] as const) {
    const v = raw[key];
    if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v < 24 * 60) {
      s[key] = v;
    }
  }
  return s;
}

function readMemory(raw: Record<string, unknown>): AlertMemory {
  const sent = Array.isArray(raw.sent)
    ? raw.sent.filter((v): v is string => typeof v === 'string')
    : [];
  const d = asRecord(raw.deferred);
  const deferred =
    typeof d.id === 'string' &&
    (d.level === 80 || d.level === 100) &&
    typeof d.fireAt === 'number'
      ? { id: d.id, level: d.level as LimitLevel, fireAt: d.fireAt }
      : null;
  return { sent, deferred, asked: raw.asked === true };
}

function asRecord(v: unknown): Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
    ? (v as Record<string, unknown>)
    : {};
}

function parse(json: string | null): Record<string, unknown> {
  if (json === null) {
    return {};
  }
  try {
    return asRecord(JSON.parse(json));
  } catch {
    return {};
  }
}
