import React, { useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import {
  stringsFor,
  useLanguage,
  useStrings,
  type Strings,
} from '../../../i18n';
import {
  AppText,
  Button,
  Card,
  Chip,
  MintIcon,
  Screen,
  Segmented,
  Sheet,
  fontStyle,
  formatRupees,
  radius,
  spacing,
  typography,
  useColors,
  useFont,
} from '../../../ui';
import { VoiceListeningSheet } from '../components/VoiceListeningSheet';
import { monthLabel, ruleName } from '../components/text';
import {
  useAsk,
  type Answer,
  type Chip as AskChip,
  type GoalShift,
  type Note,
  type Persona,
  type Question,
  type Speech,
} from '../hooks/useAsk';
import { usePlan } from '../hooks/usePlan';

/** A routed question in the user's language (starters and "Show more"). */
function questionText(s: Strings, q: Question, firstGoal: string): string {
  const t = s.ask.starters;
  switch (q.intent) {
    case 'afford.today':
    case 'afford.one_off':
      return t[q.intent](formatRupees(q.amount ?? 0));
    case 'goal.ready_date':
    case 'goal.remaining':
      return t[q.intent](q.goal ?? firstGoal);
    case 'limit.today':
    case 'limit.week':
    case 'review.month_to_date':
    case 'bucket.left':
    case 'bill.next_due':
    case 'cycle.payday':
      return t[q.intent];
    case 'bucket.saved_mtd':
      return t.more.saved;
    case 'bill.month_total':
      return t.more.billsTotal;
    default:
      return '';
  }
}

function dayLabel(s: Strings, day: string): string {
  const [, m, d] = day.split('-').map(Number);
  return `${d} ${s.goal.monthsLong[m - 1]}`;
}

const CATEGORY_KEYS = [
  'food',
  'travel',
  'shopping',
  'bills',
  'health',
  'other',
] as const;

/** A spend list key: a note (shop or person), or "#category". */
function itemName(s: Strings, key: string): string {
  if (!key.startsWith('#')) {
    return key;
  }
  const cat = key.slice(1);
  return (CATEGORY_KEYS as readonly string[]).includes(cat)
    ? s.home.categories[cat as (typeof CATEGORY_KEYS)[number]]
    : cat;
}

function ruleLabel(s: Strings, id: string): string {
  return id in s.plan.rules
    ? s.plan.rules[id as keyof Strings['plan']['rules']].name
    : id;
}

function shiftLines(s: Strings, shifts: GoalShift[]): string[] {
  return shifts.map(g =>
    s.ask.afford.shift(g.name, monthLabel(s, g.before), monthLabel(s, g.after)),
  );
}

/**
 * An answer in words: one template per intent family (FR-57). Buddy swaps
 * the wording of the common answers; the numbers never change (FR-56).
 */
function answerLines(
  s: Strings,
  a: Answer,
  persona: Persona,
): { head: string; lines: string[] } {
  const r = formatRupees;
  const t = s.ask;
  const b = persona === 'buddy' ? s.askBuddy : null;
  switch (a.kind) {
    case 'afford': {
      const lines: string[] = [];
      if (a.verdict === 'not_now') {
        lines.push(t.afford.overBy(r(-a.spendLeftAfter)));
      } else {
        lines.push(t.afford.daily(r(a.dailyBefore), r(a.dailyAfter)));
        lines.push(t.afford.spendLeftAfter(r(a.spendLeftAfter)));
        if (a.weekAfter !== null) {
          lines.push(t.afford.week(r(a.weekAfter.amount), a.weekAfter.days));
        }
      }
      if (a.fundedCapPaise != null) {
        lines.push(t.afford.fundedLimitNote(r(a.fundedCapPaise)));
      }
      if (a.fund !== null) {
        lines.push(t.afford.fund(r(a.fund.perMonth), a.fund.months));
        if (a.fund.shifts.length === 0) {
          lines.push(t.afford.noShift);
        }
        for (const g of a.fund.shifts) {
          lines.push(
            t.afford.shift(
              g.name,
              monthLabel(s, g.before),
              monthLabel(s, g.after),
            ),
          );
        }
      }
      return {
        head: (b?.afford ?? t.afford)[a.verdict](r(a.price)),
        lines,
      };
    }
    case 'today':
      return {
        head: (b?.today ?? t.today)(r(a.daily)),
        lines: [t.todayDetail(a.daysLeft)],
      };
    case 'week':
      return { head: (b?.week ?? t.week)(r(a.amount), a.days), lines: [] };
    case 'monthToDate':
      return {
        head: t.monthToDate(r(a.spent), r(a.plan)),
        lines: [t.monthToDatePercent(a.percent)],
      };
    case 'spendLeft':
      return {
        head: (b?.spendLeft ?? t.spendLeft)(r(a.spendLeft)),
        lines: [t.spendLeftDays(a.daysLeft)],
      };
    case 'goalDate':
      return {
        head: a.reached
          ? t.goalReached(a.name)
          : a.reachable
          ? (b?.goalDate ?? t.goalDate)(a.name, monthLabel(s, a.readyBy))
          : t.goalUnreachable(a.name),
        lines: [t.goalPerMonth(r(a.perMonth))],
      };
    case 'goalLeft':
      return {
        head: t.goalLeft(r(a.left), a.name),
        lines: a.reachable
          ? [t.goalLeftMonths(a.months, monthLabel(s, a.readyBy))]
          : [t.goalUnreachable(a.name)],
      };
    case 'noGoal':
      return { head: t.noGoal, lines: [] };
    case 'bill':
      return {
        head: t.bill(a.name, dayLabel(s, a.due)),
        lines: [t.billAmount(r(a.amount), a.days)],
      };
    case 'noBill':
      return { head: t.noBill, lines: [] };
    case 'payday':
      return {
        head: (b?.payday ?? t.payday)(dayLabel(s, a.date)),
        lines: [t.paydayDays(a.days)],
      };
    case 'refuse':
      return { head: b?.refuse ?? t.refuse, lines: [] };
    case 'unknown':
      return { head: b?.unknown ?? t.unknown, lines: [] };
    case 'failed':
      return { head: t.failed, lines: [] };
    case 'recurring':
      return {
        head: t.recurring[a.verdict](r(a.perDay), a.days, r(a.total)),
        lines:
          a.verdict === 'not_now'
            ? []
            : [t.dailyChange(r(a.dailyBefore), r(a.dailyAfter))],
      };
    case 'newEmi':
      return {
        head: t.newEmi(r(a.amount), r(a.spendBefore), r(a.spendAfter)),
        lines: [
          t.dailyMonthChange(r(a.dailyBefore), r(a.dailyAfter)),
          ...shiftLines(s, a.shifts),
          t.addCostLater,
        ],
      };
    case 'topUp':
      return {
        head: t.topUp[a.verdict](r(a.amount), a.goal),
        lines: [
          ...(a.verdict === 'not_now'
            ? []
            : [t.afford.spendLeftAfter(r(a.spendLeftAfter))]),
          ...(a.shifts.length > 0 ? shiftLines(s, a.shifts) : [t.goalsSame]),
        ],
      };
    case 'yesterday':
      return {
        head: a.total > 0 ? t.yesterday(r(a.total)) : t.yesterdayNone,
        lines: a.top.map(i => t.item(r(i.total), itemName(s, i.key))),
      };
    case 'category':
      return {
        head: t.category(r(a.total), itemName(s, `#${a.category}`)),
        lines: a.lastMonth === null ? [] : [t.categoryLast(r(a.lastMonth))],
      };
    case 'saved':
      return {
        head: t.saved(r(a.total)),
        lines: [
          t.savedParts(r(a.invest), r(a.save)),
          ...(a.taken > 0 ? [t.savedTaken(r(a.taken))] : []),
        ],
      };
    case 'noInvest':
      return { head: t.noInvest, lines: [] };
    case 'investTrack':
      return {
        head:
          a.actual === a.target
            ? t.investOnTrack(r(a.target))
            : t.investOff(r(a.actual), r(a.target), a.percent),
        lines: [],
      };
    case 'fixedDue':
      return {
        head: a.total > 0 ? t.fixedDue(r(a.total)) : t.fixedDueNone,
        lines: [
          ...(a.names.length > 0 ? [a.names.join(', ')] : []),
          t.fixedDueNote,
        ],
      };
    case 'billsTotal':
      return {
        head: t.billsTotal(r(a.total)),
        lines: a.bills.map(x => t.billLine(x.name, r(x.amount), x.day)),
      };
    case 'whatIfRate':
      return {
        head: t.whatIfRate(r(a.extra)),
        lines: [
          ...(a.shifts.length > 0 ? shiftLines(s, a.shifts) : [t.goalsSame]),
          t.spendMonthChange(r(a.spendBefore), r(a.spendAfter)),
        ],
      };
    case 'whatIfDate': {
      const month = monthLabel(s, a.target);
      if (a.outcome === 'on_track') {
        return { head: t.whatIfDate.on_track(a.goal, month), lines: [] };
      }
      const head = t.whatIfDate.needs(
        a.goal,
        month,
        r(a.neededPerMonth),
        r(a.currentPerMonth),
      );
      const line =
        a.outcome === 'standard_rule' && a.rule !== null
          ? t.whatIfDate.standard_rule(ruleName(s, a.rule))
          : a.outcome === 'custom_split' &&
            a.approxPercent !== null &&
            a.dailySpend !== null
          ? t.whatIfDate.custom_split(
              a.approxPercent.join('·'),
              r(a.dailySpend),
            )
          : t.whatIfDate.later_date(monthLabel(s, a.readyByNow));
      return { head, lines: [line, t.needsApply] };
    }
    case 'emergency':
      return {
        head: a.full
          ? t.emergencyFull(r(a.saved))
          : t.emergency(r(a.saved), r(a.target), a.percent),
        lines: [t.emergencyMonths(a.months)],
      };
    case 'daysLeft':
      return { head: t.daysLeft(a.days, dayLabel(s, a.date)), lines: [] };
    case 'lastMonth': {
      const [, m] = a.month.split('-').map(Number);
      return {
        head: t.lastMonth(
          s.goal.monthsLong[m - 1],
          r(a.spent),
          r(a.spendPlan),
          a.percent,
        ),
        lines: [
          a.unspent >= 0
            ? t.lastMonthLeft(r(a.unspent))
            : t.lastMonthOver(r(-a.unspent)),
          ...(a.top === null
            ? []
            : [t.lastMonthTop(itemName(s, `#${a.top.key}`), r(a.top.total))]),
        ],
      };
    }
    case 'noLastMonth':
      return { head: t.noLastMonth, lines: [] };
    case 'streak':
      return {
        head:
          a.current > 0
            ? t.streak(a.current, r(a.limit))
            : t.streakNone(r(a.limit)),
        lines: [t.streakBest(a.best)],
      };
    case 'subscriptions':
      return {
        head: a.items.length > 0 ? t.subscriptions : t.noSubscriptions,
        lines: a.items.map(i => t.item(r(i.amount), i.name)),
      };
    case 'whatIfRule':
      return {
        head: t.whatIfRule(
          ruleLabel(s, a.ruleId),
          r(a.spendBefore),
          r(a.spendAfter),
        ),
        lines: [
          t.dailyMonthChange(r(a.dailyBefore), r(a.dailyAfter)),
          ...shiftLines(s, a.shifts),
          t.needsApply,
        ],
      };
    case 'whatIfFixed':
      return {
        head: t.whatIfFixed(a.name, r(a.to), r(a.from)),
        lines: [
          t.spendMonthChange(r(a.spendBefore), r(a.spendAfter)),
          t.dailyMonthChange(r(a.dailyBefore), r(a.dailyAfter)),
          ...shiftLines(s, a.shifts),
          t.editCostLater,
        ],
      };
    case 'lateSalary':
      return {
        head: t.lateSalary(a.days, r(a.dailyLate), r(a.dailyNow)),
        lines: [t.lateSalaryGoals],
      };
    case 'overBudget':
      return {
        head:
          a.spendLeft < 0
            ? t.overBy(r(-a.spendLeft))
            : a.tight
            ? t.overTight(r(a.spendLeft), r(a.daily))
            : (b?.overNo ?? t.overNo)(r(a.spendLeft), r(a.daily)),
        lines: a.taken.map(x => t.overTaken(r(x.total), x.name)),
      };
    case 'zeroPlan':
      return { head: t.zeroPlan, lines: [] };
    case 'fixedTooBig':
      return { head: t.fixedTooBig, lines: [] };
    case 'noCost':
      return { head: t.noCost, lines: [] };
    case 'unknownRule':
      return { head: t.unknownRule, lines: [] };
  }
}

function noteText(s: Strings, n: Note, persona: Persona): string {
  const b = persona === 'buddy' ? s.askBuddy : null;
  switch (n.kind) {
    case 'waited':
      return b?.waited ?? s.ask.waited;
    case 'bought':
      return (b?.bought ?? s.ask.bought)(
        formatRupees(n.amount),
        formatRupees(n.spendLeft),
        formatRupees(n.daily),
      );
    case 'notSaved':
      return s.ask.notSaved;
  }
}

/**
 * Ask (FR-54–FR-58, FR-60): fixed questions answered on the phone from the
 * engine's numbers, with quick chips. No AI and no network (FR-57).
 */
export function AskScreen({
  onBack,
  onChangePlan,
  speech,
}: {
  onBack: () => void;
  /** Opens the rule list to change the plan (the Change plan chip). */
  onChangePlan: () => void;
  /** The phone's speech; a fake in tests. */
  speech?: Speech;
}): React.JSX.Element {
  const s = useStrings();
  const colors = useColors();
  const font = useFont();
  const plan = usePlan();
  const ask = useAsk(speech);
  const language = useLanguage();
  const [text, setText] = useState('');
  const [voiceFailed, setVoiceFailed] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);

  // A question asked by voice gets its reply read aloud (FR-59).
  const { speakReply, say, messages, persona } = ask;
  const spoken = useRef<number | null>(null);
  useEffect(() => {
    const m = messages.find(x => x.id === speakReply);
    if (m?.from === 'payplan' && spoken.current !== m.id) {
      spoken.current = m.id;
      const replyLang = m.replyLanguage ?? language;
      const replyStrings = stringsFor(replyLang);
      const { head, lines } = answerLines(replyStrings, m.answer, persona);
      say([head, ...lines].join(' '), replyLang);
    }
  }, [speakReply, messages, say, persona, language]);
  const firstGoal =
    plan.goals.find(g => g.savedPaise < g.targetPaise)?.name ??
    s.ask.starters['goal.any'];

  const send = async () => {
    const typed = text;
    setText('');
    await ask.ask(typed);
  };
  const onChip = (c: AskChip) =>
    c.kind === 'change' ? onChangePlan() : ask.chip(c);
  const last = ask.messages[ask.messages.length - 1];
  const offerTemplatesChip =
    last?.from === 'payplan' &&
    (last.answer.kind === 'unknown' || last.answer.kind === 'refuse');

  return (
    <KeyboardAvoidingView
      testID="ask-keyboard"
      behavior="padding"
      style={styles.fill}
    >
      <Screen
        testID="ask"
        title={s.ask.title}
        onBack={onBack}
        footer={
          <View style={styles.inputRow}>
            <Pressable
              testID="ask-templates-btn"
              accessibilityRole="button"
              accessibilityLabel={s.ask.templatesButton}
              disabled={ask.loading}
              onPress={() => setTemplatesOpen(true)}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.surfaceVariant,
                },
                ask.loading ? styles.disabledBtn : null,
                pressed ? styles.pressedBtn : null,
              ]}
            >
              <MintIcon name="templates" color={colors.primary} size={18} />
            </Pressable>
            <TextInput
              testID="ask-input"
              value={text}
              onChangeText={setText}
              placeholder=""
              onSubmitEditing={send}
              returnKeyType="send"
              multiline
              submitBehavior="submit"
              textAlignVertical="center"
              accessibilityLabel={s.ask.placeholder}
              style={[
                styles.input,
                typography.bodyLarge,
                fontStyle(font),
                {
                  color: colors.onSurface,
                  backgroundColor: colors.surface,
                  borderColor: colors.surfaceVariant,
                },
              ]}
            />
            {text.trim() === '' ? (
              <Pressable
                testID="ask-voice"
                accessibilityRole="button"
                accessibilityLabel={
                  ask.listening ? s.ask.listening : s.ask.voice
                }
                accessibilityState={{
                  disabled: ask.loading || ask.busy || ask.listening,
                }}
                onPress={() =>
                  ask.canListen ? ask.listen(language) : setVoiceFailed(true)
                }
                disabled={ask.loading || ask.busy || ask.listening}
                style={({ pressed }) => [
                  styles.micBtn,
                  { backgroundColor: colors.primary },
                  ask.loading || ask.busy || ask.listening
                    ? styles.disabledBtn
                    : null,
                  pressed ? styles.pressedBtn : null,
                ]}
              >
                <MintIcon name="mic" color={colors.onPrimary} size={20} />
              </Pressable>
            ) : (
              <Button
                testID="ask-send"
                label={s.ask.send}
                onPress={send}
                disabled={ask.loading || ask.busy}
              />
            )}
          </View>
        }
      >
        <View style={styles.style}>
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.ask.style}
          </AppText>
          <Segmented
            testID="ask-style"
            options={[
              { value: 'pro', label: s.ask.styles.pro },
              { value: 'buddy', label: s.ask.styles.buddy },
            ]}
            value={ask.persona}
            onChange={ask.setPersona}
          />
        </View>
        {voiceFailed || ask.voiceProblem ? (
          <View style={styles.answer}>
            <AppText
              testID="ask-voice-failed"
              variant="labelMedium"
              color="error"
            >
              {ask.voiceProblem
                ? s.home.voiceErrors[ask.voiceProblem]
                : s.ask.voiceFailed}
            </AppText>
            {ask.voiceProblem === 'permission_denied' ? (
              <Button
                testID="ask-voice-open-settings"
                variant="secondary"
                label={s.home.voiceOpenSettings}
                onPress={ask.openVoiceSettings}
              />
            ) : null}
          </View>
        ) : null}
        {ask.loading ? (
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {s.ask.loading}
          </AppText>
        ) : null}
        {ask.messages.map(m => {
          if (m.from === 'user' || m.from === 'user-question') {
            return (
              <View
                key={m.id}
                style={[styles.mine, { backgroundColor: colors.onBackground }]}
              >
                <AppText
                  testID={`ask-q-${m.id}`}
                  variant="bodyLarge"
                  color="background"
                >
                  {m.from === 'user'
                    ? m.text
                    : questionText(s, m.question, firstGoal)}
                </AppText>
              </View>
            );
          }
          if (m.from === 'payplan-note') {
            return (
              <Card key={m.id} testID={`ask-note-${m.id}`}>
                <AppText testID="ask-note" variant="bodyLarge">
                  {noteText(s, m.note, ask.persona)}
                </AppText>
              </Card>
            );
          }
          const replyStrings = m.replyLanguage
            ? stringsFor(m.replyLanguage)
            : s;
          const { head, lines } = answerLines(
            replyStrings,
            m.answer,
            ask.persona,
          );
          return (
            <Card key={m.id} testID={`ask-a-${m.id}`} style={styles.answer}>
              {m.answer.kind === 'afford' ? (
                <AppText
                  testID="ask-verdict"
                  variant="labelLarge"
                  color={m.answer.verdict === 'ok' ? 'primary' : 'error'}
                >
                  {replyStrings.ask.verdict[m.answer.verdict]}
                </AppText>
              ) : null}
              <AppText
                testID="ask-head"
                variant="titleMedium"
                color={m.answer.kind === 'failed' ? 'error' : 'onSurface'}
              >
                {head}
              </AppText>
              {lines.map((l, i) => (
                <AppText key={i} testID="ask-line" variant="bodyLarge">
                  {l}
                </AppText>
              ))}
              {m.chips.length > 0 ? (
                <View style={styles.chips}>
                  {m.chips.map(c => (
                    <Chip
                      key={c.kind}
                      testID={`ask-chip-${c.kind}-${m.id}`}
                      label={replyStrings.ask.chips[c.kind]}
                      selected={false}
                      onPress={() => onChip(c)}
                    />
                  ))}
                </View>
              ) : null}
            </Card>
          );
        })}
        {offerTemplatesChip && !ask.loading ? (
          <View style={styles.chips}>
            <Chip
              testID="ask-open-templates"
              label={s.ask.templatesButton}
              selected={false}
              onPress={() => setTemplatesOpen(true)}
            />
          </View>
        ) : null}
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {s.ask.note}
        </AppText>
        <Sheet
          visible={templatesOpen}
          title={s.ask.templatesTitle}
          onClose={() => setTemplatesOpen(false)}
        >
          <View style={styles.chips}>
            {ask.starters.map((q, i) => (
              <Chip
                key={i}
                testID={`ask-starter-${i}`}
                label={questionText(s, q, firstGoal)}
                selected={false}
                onPress={() => {
                  setTemplatesOpen(false);
                  ask.askQuestion(q);
                }}
              />
            ))}
          </View>
        </Sheet>
        {ask.listening ? (
          <VoiceListeningSheet
            visible
            hint={s.ask.listeningHint}
            partial={ask.partial}
            voiceLanguage={ask.voiceLanguage}
            onVoiceLanguage={ask.switchVoiceLanguage}
            onStop={ask.stopListening}
            onCancel={ask.cancelListening}
          />
        ) : null}
      </Screen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabledBtn: { opacity: 0.5 },
  pressedBtn: { opacity: 0.85 },
  input: {
    flex: 1,
    minHeight: 48,
    maxHeight: 124,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  mine: {
    alignSelf: 'flex-end',
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    maxWidth: '85%',
  },
  answer: { gap: spacing.xs },
  style: { gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
