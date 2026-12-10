import React, { useMemo, useRef } from 'react';
import {
  PanResponder,
  StyleSheet,
  View,
  type AccessibilityActionEvent,
} from 'react-native';
import { useColors } from '../theme';

export interface SliderProps {
  /** Whole steps from 0 to `max`. */
  value: number;
  max: number;
  /** Called with the new whole value while dragging or tapping the track. */
  onChange: (value: number) => void;
  color: string;
  accessibilityLabel: string;
  /** What a screen reader says for the value, such as "50%, ₹13,500". */
  accessibilityText: string;
  testID?: string;
}

const THUMB = 22;

/** A horizontal slider: drag or tap anywhere on the track; one step per screen-reader swipe. */
export function Slider({
  value,
  max,
  onChange,
  color,
  accessibilityLabel,
  accessibilityText,
  testID,
}: SliderProps): React.JSX.Element {
  const colors = useColors();
  const width = useRef(0);
  const originX = useRef(0);
  const latest = useRef({ onChange, max, value });
  latest.current = { onChange, max, value };

  const pan = useMemo(() => {
    const setAt = (x: number) => {
      const w = width.current;
      if (w <= 0) {
        return;
      }
      const { max: m, value: v, onChange: change } = latest.current;
      const next = Math.round((Math.min(w, Math.max(0, x)) / w) * m);
      if (next !== v) {
        change(next);
      }
    };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: e => {
        originX.current = e.nativeEvent.pageX - e.nativeEvent.locationX;
        setAt(e.nativeEvent.locationX);
      },
      onPanResponderMove: (_, g) => setAt(g.moveX - originX.current),
    });
  }, []);

  const step = (e: AccessibilityActionEvent) => {
    const delta = e.nativeEvent.actionName === 'increment' ? 1 : -1;
    onChange(Math.min(max, Math.max(0, value + delta)));
  };

  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const at = `${ratio * 100}%` as const;

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max, now: value, text: accessibilityText }}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={step}
      onLayout={e => {
        width.current = e.nativeEvent.layout.width;
      }}
      style={styles.touch}
      {...pan.panHandlers}
    >
      <View
        pointerEvents="none"
        style={[styles.track, { backgroundColor: colors.surfaceVariant }]}
      >
        <View style={[styles.fill, { width: at, backgroundColor: color }]} />
      </View>
      <View
        pointerEvents="none"
        style={[
          styles.thumb,
          { left: at, borderColor: color, backgroundColor: colors.surface },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  touch: { height: 36, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4 },
  thumb: {
    position: 'absolute',
    width: THUMB,
    height: THUMB,
    borderRadius: THUMB / 2,
    borderWidth: 3,
    marginLeft: -THUMB / 2,
    top: (36 - THUMB) / 2,
  },
});
