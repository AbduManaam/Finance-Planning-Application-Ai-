import React from 'react';
import {
  Pressable,
  StyleSheet,
  Switch,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { radius, sizes, spacing, useColors, type ColorName } from '../theme';
import { AppMark } from './AppMark';
import { AppText } from './AppText';
import { Card } from './Card';

export type MintIconName =
  | 'home'
  | 'plan'
  | 'ask'
  | 'goal'
  | 'more'
  | 'bell'
  | 'back'
  | 'plus'
  | 'list'
  | 'calendar'
  | 'chart'
  | 'shield'
  | 'mic'
  | 'wallet'
  | 'arrow'
  | 'check'
  | 'lock'
  | 'pack'
  | 'qr'
  | 'down'
  | 'settings'
  | 'search'
  | 'user'
  | 'templates';

export function MintIcon({
  name,
  color,
  size = 18,
}: {
  name: MintIconName;
  color: string;
  size?: number;
}): React.JSX.Element {
  const stroke = { borderColor: color };
  const fill = { backgroundColor: color };
  return (
    <View
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={[styles.iconBox, { width: size, height: size }]}
    >
      {name === 'back' ? (
        <View style={[styles.chevronLeft, stroke]} />
      ) : name === 'arrow' ? (
        <View style={[styles.chevronRight, stroke]} />
      ) : name === 'plus' ? (
        <View style={styles.plusBox}>
          <View style={[styles.hLine, fill]} />
          <View style={[styles.vLine, fill]} />
        </View>
      ) : name === 'check' ? (
        <View style={[styles.checkMark, stroke]} />
      ) : name === 'more' ? (
        <View style={styles.dotsRow}>
          <View style={[styles.dotSmall, fill]} />
          <View style={[styles.dotSmall, fill]} />
          <View style={[styles.dotSmall, fill]} />
        </View>
      ) : name === 'bell' ? (
        <View style={styles.bellBox}>
          <View style={[styles.bellNub, fill]} />
          <View style={[styles.bellBody, stroke]} />
          <View style={[styles.bellBrim, fill]} />
          <View style={[styles.bellClapper, fill]} />
        </View>
      ) : name === 'home' ? (
        <View style={styles.homeBox}>
          <View style={[styles.roof, stroke]} />
          <View style={[styles.houseBox, stroke]}>
            <View style={[styles.houseDoor, stroke]} />
          </View>
        </View>
      ) : name === 'plan' ? (
        <View style={[styles.pageBox, stroke]}>
          <View style={[styles.miniBar, fill]} />
          <View style={[styles.miniBarShort, fill]} />
          <View style={[styles.miniBar, fill]} />
        </View>
      ) : name === 'ask' ? (
        <View style={[styles.chatBox, stroke]}>
          <View style={[styles.miniBar, fill]} />
        </View>
      ) : name === 'goal' ? (
        <View style={[styles.targetOuter, stroke]}>
          <View style={[styles.targetInner, fill]} />
        </View>
      ) : name === 'calendar' ? (
        <View style={styles.calWrap}>
          <View style={styles.calRingsRow}>
            <View style={[styles.calRing, fill]} />
            <View style={[styles.calRing, fill]} />
          </View>
          <View style={[styles.calBox, stroke]}>
            <View style={[styles.calTop, fill]} />
            <View style={styles.calDotsRow}>
              <View style={[styles.calDot, fill]} />
              <View style={[styles.calDot, fill]} />
            </View>
          </View>
        </View>
      ) : name === 'chart' ? (
        <View style={styles.barsRow}>
          <View style={[styles.barShort, fill]} />
          <View style={[styles.barTall, fill]} />
          <View style={[styles.barMid, fill]} />
        </View>
      ) : name === 'shield' ? (
        <View style={[styles.shieldBox, stroke]}>
          <View style={[styles.checkMini, stroke]} />
        </View>
      ) : name === 'mic' ? (
        <View style={styles.micBox}>
          <View style={[styles.micCap, fill]} />
          <View style={[styles.micCradle, stroke]} />
          <View style={[styles.micStem, fill]} />
          <View style={[styles.micBase, fill]} />
        </View>
      ) : name === 'wallet' ? (
        <View style={[styles.walletBox, stroke]}>
          <View style={[styles.walletClasp, fill]} />
        </View>
      ) : name === 'lock' ? (
        <View style={styles.lockBox}>
          <View style={[styles.lockArc, stroke]} />
          <View style={[styles.lockBody, stroke]} />
        </View>
      ) : name === 'pack' ? (
        <View style={[styles.packBox, stroke]}>
          <View style={[styles.packRibbon, fill]} />
        </View>
      ) : name === 'qr' ? (
        <View style={styles.qrGrid}>
          <View style={styles.qrRow}>
            <View style={[styles.qrSquare, stroke]} />
            <View style={[styles.qrSquare, stroke]} />
          </View>
          <View style={styles.qrRow}>
            <View style={[styles.qrSquare, stroke]} />
            <View style={[styles.qrDot, fill]} />
          </View>
        </View>
      ) : name === 'down' ? (
        <View style={styles.downBox}>
          <View style={[styles.downStem, fill]} />
          <View style={[styles.downTray, stroke]} />
        </View>
      ) : name === 'settings' ? (
        <View style={styles.gearBox}>
          <View style={styles.gearCross}>
            <View style={[styles.gearTooth, fill]} />
            <View style={[styles.gearTooth, fill]} />
          </View>
          <View style={styles.gearCrossH}>
            <View style={[styles.gearToothH, fill]} />
            <View style={[styles.gearToothH, fill]} />
          </View>
          <View style={styles.gearDiagA}>
            <View style={[styles.gearTooth, fill]} />
            <View style={[styles.gearTooth, fill]} />
          </View>
          <View style={styles.gearDiagB}>
            <View style={[styles.gearTooth, fill]} />
            <View style={[styles.gearTooth, fill]} />
          </View>
          <View style={[styles.gearOuter, stroke]}>
            <View style={[styles.gearInnerRing, stroke]} />
          </View>
        </View>
      ) : name === 'search' ? (
        <View style={styles.searchBox}>
          <View style={[styles.searchLens, stroke]} />
          <View style={[styles.searchHandle, fill]} />
        </View>
      ) : name === 'user' ? (
        <View style={styles.userBox}>
          <View style={[styles.userHead, stroke]} />
          <View style={[styles.userShoulders, stroke]} />
        </View>
      ) : name === 'templates' ? (
        <View style={styles.tplBox}>
          <View style={styles.tplRow}>
            <View style={[styles.tplDot, fill]} />
            <View style={[styles.tplLine, fill]} />
          </View>
          <View style={styles.tplRow}>
            <View style={[styles.tplDot, fill]} />
            <View style={[styles.tplLineShort, fill]} />
          </View>
          <View style={styles.tplRow}>
            <View style={[styles.tplDot, fill]} />
            <View style={[styles.tplLine, fill]} />
          </View>
        </View>
      ) : (
        <View style={styles.listLines}>
          <View style={[styles.miniBar, fill]} />
          <View style={[styles.miniBar, fill]} />
          <View style={[styles.miniBar, fill]} />
        </View>
      )}
    </View>
  );
}

/** Mint top app header matching `.apphead`. */
export function MintHeader({
  brand = false,
  title = 'PayPlan',
  onBack,
  onNotifications,
  onSettings,
  onProfile,
  onMore,
  backLabel = 'Back',
  notificationsLabel = 'Notifications',
  settingsLabel = 'Settings',
  profileLabel = 'Profile',
  moreLabel = 'More tools',
}: {
  brand?: boolean;
  title?: string;
  onBack?: () => void;
  onNotifications?: () => void;
  onSettings?: () => void;
  onProfile?: () => void;
  onMore?: () => void;
  backLabel?: string;
  notificationsLabel?: string;
  settingsLabel?: string;
  profileLabel?: string;
  moreLabel?: string;
}): React.JSX.Element {
  const c = useColors();
  const hasActions = Boolean(
    onNotifications || onSettings || onProfile || onMore,
  );
  return (
    <View style={styles.appHead}>
      <View style={styles.headLeft}>
        {brand || !onBack ? (
          <>
            <AppMark size={28} />
            <AppText variant="titleMedium" style={styles.brandWord}>
              {title}
            </AppText>
          </>
        ) : (
          <>
            <Pressable
              testID="mint-back"
              accessibilityRole="button"
              accessibilityLabel={backLabel}
              onPress={onBack}
              hitSlop={4}
              style={[
                styles.circleBtn,
                { backgroundColor: c.surface, borderColor: c.surfaceVariant },
              ]}
            >
              <MintIcon name="back" color={c.onSurface} size={16} />
            </Pressable>
            <AppText variant="labelLarge" style={styles.subBrand}>
              {title}
            </AppText>
          </>
        )}
      </View>
      {hasActions ? (
        <View style={styles.headBtns}>
          {onNotifications ? (
            <Pressable
              testID="header-notifications"
              accessibilityRole="button"
              accessibilityLabel={notificationsLabel}
              onPress={onNotifications}
              hitSlop={4}
              style={[
                styles.circleBtn,
                { backgroundColor: c.surface, borderColor: c.surfaceVariant },
              ]}
            >
              <MintIcon name="bell" color={c.onSurface} size={18} />
            </Pressable>
          ) : null}
          {onSettings ? (
            <Pressable
              testID="open-settings"
              accessibilityRole="button"
              accessibilityLabel={settingsLabel}
              onPress={onSettings}
              hitSlop={4}
              style={[
                styles.circleBtn,
                { backgroundColor: c.surface, borderColor: c.surfaceVariant },
              ]}
            >
              <MintIcon name="settings" color={c.onSurface} size={18} />
            </Pressable>
          ) : null}
          {onProfile ? (
            <Pressable
              testID="open-profile"
              accessibilityRole="button"
              accessibilityLabel={profileLabel}
              onPress={onProfile}
              hitSlop={4}
              style={[
                styles.circleBtn,
                { backgroundColor: c.surface, borderColor: c.surfaceVariant },
              ]}
            >
              <MintIcon name="user" color={c.onSurface} size={18} />
            </Pressable>
          ) : null}
          {onMore ? (
            <Pressable
              testID="header-more"
              accessibilityRole="button"
              accessibilityLabel={moreLabel}
              onPress={onMore}
              hitSlop={4}
              style={[
                styles.circleBtn,
                { backgroundColor: c.surface, borderColor: c.surfaceVariant },
              ]}
            >
              <MintIcon name="more" color={c.onSurface} size={18} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export type MintPillTone = 'default' | 'warn' | 'danger' | 'rule' | 'hero';

export function MintPill({
  label,
  tone = 'default',
  testID,
}: {
  label: string;
  tone?: MintPillTone;
  testID?: string;
}): React.JSX.Element {
  const c = useColors();
  const palette: Record<
    MintPillTone,
    { bg: string; fg: string; border?: string }
  > = {
    default: { bg: c.primaryContainer, fg: c.primary },
    warn: { bg: c.surface, fg: c.warning, border: c.surfaceVariant },
    danger: { bg: c.primaryContainer, fg: c.error },
    rule: { bg: c.onSurface, fg: c.onPrimary },
    hero: {
      bg: c.onPrimary + '26',
      fg: c.onPrimary,
      border: c.onPrimary + '38',
    },
  };
  const p = palette[tone];
  return (
    <View
      testID={testID}
      style={[
        styles.pill,
        {
          backgroundColor: p.bg,
          borderColor: p.border ?? 'transparent',
        },
        p.border ? styles.borderThin : styles.borderNone,
      ]}
    >
      <AppText
        variant="labelMedium"
        style={[styles.pillText, { color: p.fg }]}
        numberOfLines={1}
      >
        {label}
      </AppText>
    </View>
  );
}

export function MintHero({
  eyebrow,
  amount,
  subtitle,
  pill,
  amountTestID,
  subtitleTestID,
  children,
}: {
  eyebrow?: string;
  amount: string;
  subtitle?: string;
  pill?: string;
  amountTestID?: string;
  subtitleTestID?: string;
  children?: React.ReactNode;
}): React.JSX.Element {
  const c = useColors();
  return (
    <View style={[styles.hero, { backgroundColor: c.primary }]}>
      <View
        pointerEvents="none"
        style={[styles.heroRing, { borderColor: c.onPrimary }]}
      />
      {pill && !eyebrow ? (
        <View style={styles.heroPillTop}>
          <MintPill label={pill} tone="hero" />
        </View>
      ) : null}
      {eyebrow ? (
        <AppText variant="labelMedium" color="onPrimary" style={styles.heroEye}>
          {eyebrow}
        </AppText>
      ) : null}
      <AppText
        testID={amountTestID}
        variant="displaySmall"
        color="onPrimary"
        style={styles.heroAmount}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {amount}
      </AppText>
      {subtitle || (pill && eyebrow) ? (
        <View style={styles.heroFooter}>
          {subtitle ? (
            <AppText
              testID={subtitleTestID}
              variant="labelMedium"
              color="onPrimary"
              style={styles.heroSub}
            >
              {subtitle}
            </AppText>
          ) : null}
          {pill && eyebrow ? <MintPill label={pill} tone="hero" /> : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

export function MintSection({
  title,
  actionLabel,
  onAction,
  actionTestID,
}: {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
  actionTestID?: string;
}): React.JSX.Element {
  const c = useColors();
  return (
    <View style={styles.section}>
      <AppText variant="titleMedium" accessibilityRole="header">
        {title}
      </AppText>
      {actionLabel && onAction ? (
        <Pressable
          testID={actionTestID}
          accessibilityRole="button"
          onPress={onAction}
          hitSlop={8}
        >
          <AppText
            variant="labelMedium"
            style={[styles.sectionLink, { color: c.primary }]}
          >
            {actionLabel} ›
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}

export function MintRow({
  label,
  detail,
  amount,
  pill,
  pillTone = 'default',
  icon,
  onPress,
  divider = true,
  testID,
}: {
  label: string;
  detail?: string;
  amount?: string;
  pill?: string;
  pillTone?: MintPillTone;
  icon?: MintIconName;
  onPress?: () => void;
  divider?: boolean;
  testID?: string;
}): React.JSX.Element {
  const c = useColors();
  const content = (
    <View
      style={[
        styles.row,
        divider && styles.rowDivider,
        divider && { borderBottomColor: c.surfaceVariant },
      ]}
    >
      <View style={styles.rowLeft}>
        {icon ? (
          <View
            style={[styles.tileIcon, { backgroundColor: c.primaryContainer }]}
          >
            <MintIcon name={icon} color={c.primary} size={17} />
          </View>
        ) : null}
        <View style={styles.rowText}>
          <AppText variant="labelLarge" style={styles.rowLabel}>
            {label}
          </AppText>
          {detail ? (
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {detail}
            </AppText>
          ) : null}
        </View>
      </View>
      <View style={styles.rowRight}>
        {pill ? <MintPill label={pill} tone={pillTone} /> : null}
        {amount ? (
          <AppText variant="labelLarge" style={styles.rowAmt}>
            {amount}
          </AppText>
        ) : onPress && !pill ? (
          <AppText variant="titleMedium" color="onSurfaceVariant">
            ›
          </AppText>
        ) : null}
      </View>
    </View>
  );
  if (!onPress) {
    return (
      <View testID={testID} style={styles.rowWrap}>
        {content}
      </View>
    );
  }
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.rowWrap,
        pressed && { backgroundColor: c.primaryContainer },
      ]}
    >
      {content}
    </Pressable>
  );
}

export function MintMetric({
  label,
  value,
  note,
  testID,
  style,
}: {
  label: string;
  value: string;
  note?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}): React.JSX.Element {
  return (
    <Card style={[styles.metricCard, style]}>
      <AppText variant="labelMedium" color="onSurfaceVariant">
        {label}
      </AppText>
      <AppText
        testID={testID}
        variant="titleLarge"
        style={styles.metricValue}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </AppText>
      {note ? (
        <AppText variant="labelMedium" color="onSurfaceVariant">
          {note}
        </AppText>
      ) : null}
    </Card>
  );
}

export function MintGrid2({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return <View style={styles.grid2}>{children}</View>;
}

export function MintCompare({
  subtitle,
  before,
  after,
  beforeLabel = 'Current',
  afterLabel = 'Proposed',
  beforeTestID,
  afterTestID,
}: {
  subtitle: string;
  before: string;
  after: string;
  beforeLabel?: string;
  afterLabel?: string;
  beforeTestID?: string;
  afterTestID?: string;
}): React.JSX.Element {
  return (
    <View style={styles.compareRow}>
      <MintMetric
        label={beforeLabel}
        value={before}
        note={subtitle}
        testID={beforeTestID}
        style={styles.compareCard}
      />
      <AppText variant="titleMedium" color="onSurfaceVariant">
        →
      </AppText>
      <MintMetric
        label={afterLabel}
        value={after}
        note={subtitle}
        testID={afterTestID}
        style={styles.compareCard}
      />
    </View>
  );
}

export function MintProgressBar({
  percent,
  color,
}: {
  percent: number;
  color?: ColorName;
}): React.JSX.Element {
  const c = useColors();
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  return (
    <View style={[styles.progressTrack, { backgroundColor: c.surfaceVariant }]}>
      <View
        style={[
          styles.progressFill,
          {
            width: `${clamped}%`,
            backgroundColor: c[color ?? 'primary'],
          },
        ]}
      />
    </View>
  );
}

export interface SplitSegment {
  label: string;
  percent: number;
  color: ColorName;
}

export function MintSplitBar({
  segments,
}: {
  segments: SplitSegment[];
}): React.JSX.Element {
  const c = useColors();
  return (
    <View style={styles.splitWrap}>
      <View style={styles.splitTrack}>
        {segments.map((seg, i) => (
          <View
            key={`${seg.label}-${i}`}
            style={{
              flex: Math.max(1, seg.percent),
              backgroundColor: c[seg.color],
            }}
          />
        ))}
      </View>
      <View style={styles.legendRow}>
        {segments.map((seg, i) => (
          <View key={`${seg.label}-leg-${i}`} style={styles.legendItem}>
            <View
              style={[styles.legendDot, { backgroundColor: c[seg.color] }]}
            />
            <AppText variant="labelMedium" color="onSurfaceVariant">
              {seg.label} {seg.percent}%
            </AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

export function MintCallout({
  children,
  tone = 'accent',
  testID,
}: {
  children: React.ReactNode;
  tone?: 'accent' | 'warning';
  testID?: string;
}): React.JSX.Element {
  const c = useColors();
  const border = tone === 'warning' ? c.warning : c.primary;
  return (
    <View
      testID={testID}
      style={[
        styles.callout,
        {
          backgroundColor: c.primaryContainer,
          borderLeftColor: border,
        },
      ]}
    >
      {typeof children === 'string' ? (
        <AppText
          variant="bodyMedium"
          color={tone === 'warning' ? 'warning' : 'onPrimaryContainer'}
        >
          {children}
        </AppText>
      ) : (
        children
      )}
    </View>
  );
}

export function MintToggle({
  label,
  detail,
  value,
  onValueChange,
  disabled,
  testID,
  divider = true,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
  disabled?: boolean;
  testID?: string;
  divider?: boolean;
}): React.JSX.Element {
  const c = useColors();
  return (
    <View
      style={[
        styles.row,
        divider && styles.rowDivider,
        divider && { borderBottomColor: c.surfaceVariant },
      ]}
    >
      <View style={styles.rowText}>
        <AppText variant="labelLarge" style={styles.rowLabel}>
          {label}
        </AppText>
        {detail ? (
          <AppText variant="labelMedium" color="onSurfaceVariant">
            {detail}
          </AppText>
        ) : null}
      </View>
      <Switch
        testID={testID}
        accessibilityLabel={label}
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: c.surfaceVariant, true: c.primary }}
        thumbColor={c.surface}
      />
    </View>
  );
}

export function MintBarChart({
  bars,
}: {
  bars: { label: string; value: number }[];
}): React.JSX.Element {
  const c = useColors();
  const max = Math.max(1, ...bars.map(b => Math.abs(b.value)));
  return (
    <View style={styles.chart}>
      {bars.map((b, i) => {
        const pct = Math.max(8, Math.round((Math.abs(b.value) / max) * 100));
        return (
          <View key={`${b.label}-${i}`} style={styles.chartCol}>
            <View style={styles.chartTrack}>
              <View
                style={[
                  styles.chartBar,
                  { height: `${pct}%`, backgroundColor: c.primary },
                ]}
              />
            </View>
            <AppText
              variant="labelMedium"
              color="onSurfaceVariant"
              style={styles.chartLabel}
              numberOfLines={1}
            >
              {b.label}
            </AppText>
          </View>
        );
      })}
    </View>
  );
}

export type FeatureStatus =
  | 'implemented'
  | 'plus'
  | 'm10'
  | 'm11'
  | 'v2'
  | 'dropped';

const STATUS_META: Record<
  FeatureStatus,
  { badge: string; tone: MintPillTone; note: string }
> = {
  implemented: {
    badge: 'Live on phone',
    tone: 'default',
    note: 'Backed by your encrypted on-device ledger and Go engine.',
  },
  plus: {
    badge: 'PayPlan Plus · Trial',
    tone: 'default',
    note: 'Included in your 30-day Plus trial until Play Billing (M12) is active.',
  },
  m10: {
    badge: 'M10 · Server planned',
    tone: 'warn',
    note: 'Cloud sync, OTP verify, and server account delete are planned for M10 (hosting on hold).',
  },
  m11: {
    badge: 'M11 · Preview',
    tone: 'warn',
    note: 'Event Plan Packs are planned for M11 with illustrative preview data here.',
  },
  v2: {
    badge: 'V2 · Future',
    tone: 'warn',
    note: 'Planned for a future release after v1 launch; no money action runs here.',
  },
  dropped: {
    badge: 'Not in v1',
    tone: 'danger',
    note: 'Deferred out of v1 scope per PayPlan SRS v2.3.',
  },
};

export function MintStatusBanner({
  status,
  message,
  testID,
}: {
  status: FeatureStatus;
  message?: string;
  testID?: string;
}): React.JSX.Element {
  const meta = STATUS_META[status];
  return (
    <Card testID={testID} style={styles.statusCard}>
      <View style={styles.statusHead}>
        <MintPill label={meta.badge} tone={meta.tone} />
      </View>
      <AppText variant="bodyMedium" color="onSurfaceVariant">
        {message ?? meta.note}
      </AppText>
    </Card>
  );
}

export type MintTab = 'home' | 'plan' | 'ask' | 'goals';

export function MintBottomNav({
  active,
  onHome,
  onPlan,
  onScanPay,
  onAsk,
  onGoals,
  labels,
  scanPayLabel = 'Scan & Pay',
  testIDs,
}: {
  active: MintTab;
  onHome?: () => void;
  onPlan?: () => void;
  onScanPay?: () => void;
  onAsk?: () => void;
  onGoals?: () => void;
  labels: { home: string; plan: string; ask: string; goals: string };
  scanPayLabel?: string;
  testIDs?: Partial<Record<MintTab, string>>;
}): React.JSX.Element {
  const c = useColors();
  const leftTabs: {
    key: MintTab;
    icon: MintIconName;
    label: string;
    onPress?: () => void;
  }[] = [
    { key: 'home', icon: 'home', label: labels.home, onPress: onHome },
    { key: 'plan', icon: 'plan', label: labels.plan, onPress: onPlan },
  ];
  const rightTabs: {
    key: MintTab;
    icon: MintIconName;
    label: string;
    onPress?: () => void;
  }[] = [
    { key: 'ask', icon: 'ask', label: labels.ask, onPress: onAsk },
    { key: 'goals', icon: 'goal', label: labels.goals, onPress: onGoals },
  ];
  const renderTab = (t: {
    key: MintTab;
    icon: MintIconName;
    label: string;
    onPress?: () => void;
  }) => {
    const isActive = t.key === active;
    const ink: ColorName = isActive ? 'primary' : 'onSurfaceVariant';
    return (
      <Pressable
        key={t.key}
        testID={testIDs?.[t.key] ?? `nav-${t.key}`}
        accessibilityRole="tab"
        accessibilityLabel={t.label}
        accessibilityState={{ selected: isActive }}
        onPress={t.onPress}
        disabled={!t.onPress}
        style={[
          styles.navTab,
          isActive && { backgroundColor: c.primaryContainer },
        ]}
      >
        <MintIcon name={t.icon} color={c[ink]} size={18} />
        <AppText
          variant="labelMedium"
          color={ink}
          style={isActive ? styles.navBold : undefined}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.75}
        >
          {t.label}
        </AppText>
      </Pressable>
    );
  };
  return (
    <View
      style={[
        styles.navBar,
        { backgroundColor: c.surface, borderTopColor: c.surfaceVariant },
      ]}
    >
      {leftTabs.map(renderTab)}
      {onScanPay ? (
        <View style={styles.navQrSlot}>
          <Pressable
            testID="open-scan-pay"
            accessibilityRole="button"
            accessibilityLabel={scanPayLabel}
            onPress={onScanPay}
            style={({ pressed }) => [
              styles.navQrBtn,
              {
                backgroundColor: c.primary,
                borderColor: c.surface,
              },
              pressed && styles.navQrPressed,
            ]}
          >
            <MintIcon name="qr" color={c.onPrimary} size={22} />
          </Pressable>
        </View>
      ) : null}
      {rightTabs.map(renderTab)}
    </View>
  );
}

const styles = StyleSheet.create({
  appHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  headLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  brandWord: { fontWeight: '800', letterSpacing: -0.4 },
  subBrand: { fontWeight: '700' },
  headBtns: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    alignSelf: 'flex-start',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  pillText: { fontSize: 11, fontWeight: '700' },
  hero: {
    borderRadius: radius.lg,
    padding: spacing.lg + 2,
    overflow: 'hidden',
    position: 'relative',
    gap: spacing.xs,
  },
  heroRing: {
    position: 'absolute',
    right: -36,
    top: -42,
    width: 150,
    height: 150,
    borderRadius: 75,
    borderWidth: 1,
    opacity: 0.14,
  },
  heroPillTop: { marginBottom: spacing.xs },
  heroEye: { opacity: 0.85, fontWeight: '700' },
  heroAmount: { fontSize: 40, lineHeight: 46, fontWeight: '800' },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginTop: spacing.xs,
  },
  heroSub: { flex: 1, opacity: 0.88 },
  section: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.sm,
  },
  sectionLink: { fontWeight: '700' },
  rowWrap: { borderRadius: radius.sm },
  row: {
    minHeight: sizes.minTouchTarget,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  rowLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  tileIcon: {
    width: 35,
    height: 35,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontWeight: '700' },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowAmt: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  grid2: { flexDirection: 'row', gap: spacing.sm },
  metricCard: { flex: 1, padding: spacing.md, gap: spacing.xs },
  metricValue: { fontWeight: '800', fontVariant: ['tabular-nums'] },
  compareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  compareCard: { flex: 1 },
  progressTrack: {
    height: 7,
    borderRadius: radius.pill,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: radius.pill },
  splitWrap: { gap: spacing.sm },
  splitTrack: {
    height: 12,
    borderRadius: radius.pill,
    flexDirection: 'row',
    overflow: 'hidden',
  },
  legendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  callout: {
    borderLeftWidth: 3,
    borderRadius: radius.sm,
    padding: spacing.md,
  },
  chart: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: spacing.sm,
    height: 120,
    paddingTop: spacing.sm,
  },
  chartCol: { flex: 1, alignItems: 'center', height: '100%', gap: 4 },
  chartTrack: {
    flex: 1,
    width: '75%',
    justifyContent: 'flex-end',
  },
  chartBar: {
    width: '100%',
    borderTopLeftRadius: 6,
    borderTopRightRadius: 6,
  },
  chartLabel: { fontSize: 10 },
  statusCard: { padding: spacing.md, gap: spacing.xs },
  statusHead: { flexDirection: 'row', alignItems: 'center' },
  navBar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    borderTopWidth: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
  },
  navTab: {
    flex: 1,
    minWidth: 52,
    minHeight: sizes.minTouchTarget,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingHorizontal: 4,
  },
  navQrSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  navQrBtn: {
    width: 50,
    height: 50,
    borderRadius: 25,
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -12,
    elevation: 4,
  },
  navQrPressed: { opacity: 0.88 },
  navBold: { fontWeight: '800' },
  iconBox: { alignItems: 'center', justifyContent: 'center' },
  plusBox: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chevronLeft: {
    width: 8,
    height: 8,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '45deg' }, { translateX: 1 }],
  },
  chevronRight: {
    width: 8,
    height: 8,
    borderRightWidth: 2,
    borderTopWidth: 2,
    transform: [{ rotate: '45deg' }, { translateX: -1 }],
  },
  hLine: { position: 'absolute', width: 12, height: 2, borderRadius: 1 },
  vLine: { position: 'absolute', width: 2, height: 12, borderRadius: 1 },
  checkMark: {
    width: 10,
    height: 5.5,
    borderLeftWidth: 2,
    borderBottomWidth: 2,
    transform: [{ rotate: '-45deg' }, { translateY: -1 }],
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 2.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotSmall: { width: 3, height: 3, borderRadius: 1.5 },
  bellBox: { alignItems: 'center', justifyContent: 'center' },
  bellNub: { width: 2.5, height: 2, borderRadius: 1 },
  bellBody: {
    width: 10.5,
    height: 9,
    borderTopLeftRadius: 5.25,
    borderTopRightRadius: 5.25,
    borderWidth: 1.7,
    borderBottomWidth: 0,
  },
  bellBrim: { width: 14, height: 1.8, borderRadius: 1 },
  bellClapper: {
    width: 4,
    height: 2,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
    marginTop: 1,
  },
  homeBox: { alignItems: 'center', justifyContent: 'center' },
  roof: {
    width: 10.5,
    height: 10.5,
    borderLeftWidth: 1.8,
    borderTopWidth: 1.8,
    borderTopLeftRadius: 2,
    transform: [{ rotate: '45deg' }, { translateY: 2.5 }],
  },
  houseBox: {
    width: 11.5,
    height: 8.5,
    marginTop: -2,
    borderWidth: 1.8,
    borderTopWidth: 0,
    borderBottomLeftRadius: 3,
    borderBottomRightRadius: 3,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  houseDoor: {
    width: 4.5,
    height: 4.8,
    borderWidth: 1.4,
    borderBottomWidth: 0,
    borderTopLeftRadius: 2.5,
    borderTopRightRadius: 2.5,
  },
  pageBox: {
    width: 13.5,
    height: 14.5,
    borderWidth: 1.7,
    borderRadius: 2.5,
    paddingHorizontal: 2,
    paddingVertical: 2.5,
    justifyContent: 'space-between',
  },
  calWrap: { alignItems: 'center', justifyContent: 'center' },
  calRingsRow: {
    flexDirection: 'row',
    width: 9,
    justifyContent: 'space-between',
    marginBottom: -1,
  },
  calRing: { width: 1.8, height: 2.5, borderRadius: 1 },
  calBox: {
    width: 13.5,
    height: 12,
    borderWidth: 1.7,
    borderRadius: 2.5,
    overflow: 'hidden',
    justifyContent: 'space-between',
    paddingBottom: 2.5,
  },
  calTop: { width: '100%', height: 3 },
  calDotsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 2.5,
  },
  calDot: { width: 2.2, height: 2.2, borderRadius: 1.1 },
  miniBar: { width: '100%', height: 1.8, borderRadius: 1 },
  miniBarShort: { width: '65%', height: 1.8, borderRadius: 1 },
  chatBox: {
    width: 14.5,
    height: 12,
    borderWidth: 1.7,
    borderRadius: 4,
    borderBottomLeftRadius: 1,
    padding: 3,
    justifyContent: 'center',
  },
  targetOuter: {
    width: 14.5,
    height: 14.5,
    borderRadius: 7.25,
    borderWidth: 1.8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  targetInner: { width: 5, height: 5, borderRadius: 2.5 },
  barsRow: {
    width: 14,
    height: 13,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 2,
  },
  barShort: { width: 2.8, height: 5, borderRadius: 1 },
  barTall: { width: 2.8, height: 12, borderRadius: 1 },
  barMid: { width: 2.8, height: 8, borderRadius: 1 },
  shieldBox: {
    width: 13,
    height: 14.5,
    borderWidth: 1.8,
    borderRadius: 3,
    borderBottomLeftRadius: 7,
    borderBottomRightRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkMini: {
    width: 6,
    height: 4,
    borderLeftWidth: 1.6,
    borderBottomWidth: 1.6,
    transform: [{ rotate: '-45deg' }, { translateY: -0.5 }],
  },
  micBox: { alignItems: 'center', justifyContent: 'center' },
  micCap: { width: 5.5, height: 8.5, borderRadius: 3 },
  micCradle: {
    width: 10.5,
    height: 5.5,
    borderWidth: 1.6,
    borderTopWidth: 0,
    borderBottomLeftRadius: 5.5,
    borderBottomRightRadius: 5.5,
    marginTop: -3.5,
  },
  micStem: { width: 1.8, height: 2.2 },
  micBase: { width: 6, height: 1.6, borderRadius: 1 },
  walletBox: {
    width: 14.5,
    height: 11.5,
    borderWidth: 1.8,
    borderRadius: 3,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 2,
  },
  walletClasp: { width: 4, height: 3, borderRadius: 1 },
  lockBox: { alignItems: 'center', justifyContent: 'center' },
  lockArc: {
    width: 8,
    height: 5.5,
    borderWidth: 1.8,
    borderBottomWidth: 0,
    borderTopLeftRadius: 4,
    borderTopRightRadius: 4,
  },
  lockBody: { width: 12, height: 8.5, borderWidth: 1.8, borderRadius: 2 },
  packBox: {
    width: 14,
    height: 12,
    borderWidth: 1.8,
    borderRadius: 2.5,
    alignItems: 'center',
  },
  packRibbon: { width: 2, height: '100%' },
  qrGrid: {
    width: 14,
    height: 14,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 2,
  },
  qrRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  qrSquare: { width: 5.5, height: 5.5, borderWidth: 1.5, borderRadius: 1 },
  qrDot: { width: 5, height: 5, borderRadius: 1, marginHorizontal: 0.25 },
  downBox: { alignItems: 'center', justifyContent: 'center' },
  downStem: { width: 2, height: 8, borderRadius: 1, marginBottom: -1 },
  downTray: {
    width: 13,
    height: 5.5,
    borderWidth: 1.8,
    borderTopWidth: 0,
    borderBottomLeftRadius: 2,
    borderBottomRightRadius: 2,
  },
  gearBox: {
    width: 16,
    height: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gearCross: {
    position: 'absolute',
    width: 2.6,
    height: 16,
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gearCrossH: {
    position: 'absolute',
    width: 16,
    height: 2.6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  gearDiagA: {
    position: 'absolute',
    width: 2.6,
    height: 16,
    justifyContent: 'space-between',
    alignItems: 'center',
    transform: [{ rotate: '45deg' }],
  },
  gearDiagB: {
    position: 'absolute',
    width: 2.6,
    height: 16,
    justifyContent: 'space-between',
    alignItems: 'center',
    transform: [{ rotate: '-45deg' }],
  },
  gearTooth: {
    width: 2.6,
    height: 2.8,
    borderRadius: 0.9,
  },
  gearToothH: {
    width: 2.8,
    height: 2.6,
    borderRadius: 0.9,
  },
  gearOuter: {
    width: 11,
    height: 11,
    borderRadius: 5.5,
    borderWidth: 1.9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gearInnerRing: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.25,
    borderWidth: 1.5,
  },
  searchBox: {
    width: 15,
    height: 15,
  },
  searchLens: {
    position: 'absolute',
    top: 0.5,
    left: 0.5,
    width: 10.5,
    height: 10.5,
    borderRadius: 5.25,
    borderWidth: 1.8,
  },
  searchHandle: {
    position: 'absolute',
    right: 1.5,
    bottom: 0.5,
    width: 2,
    height: 5.5,
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
  },
  userBox: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1.5,
  },
  userHead: { width: 5.5, height: 5.5, borderRadius: 2.75, borderWidth: 1.7 },
  userShoulders: {
    width: 11.5,
    height: 5,
    borderWidth: 1.7,
    borderBottomWidth: 0,
    borderTopLeftRadius: 5.5,
    borderTopRightRadius: 5.5,
  },
  tplBox: {
    width: 14,
    height: 12,
    justifyContent: 'space-between',
  },
  tplRow: { flexDirection: 'row', alignItems: 'center', gap: 2.5 },
  tplDot: { width: 2.2, height: 2.2, borderRadius: 1.1 },
  tplLine: { flex: 1, height: 1.8, borderRadius: 1 },
  tplLineShort: { width: 7, height: 1.8, borderRadius: 1 },
  listLines: {
    width: 13.5,
    height: 11,
    justifyContent: 'space-between',
  },
  borderThin: { borderWidth: 1 },
  borderNone: { borderWidth: 0 },
  rowDivider: { borderBottomWidth: 1 },
});
