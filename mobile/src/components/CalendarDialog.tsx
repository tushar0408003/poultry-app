import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, spacing } from '../theme';
import { addMonthsString, formatDate, formatDateShort, formatMonth, monthGrid } from '../utils/dates';

/** iPhone copy of Android's date dialog, so both phones look the same. Dates are "YYYY-MM-DD". Mount it to open it. */
export function CalendarDialog({
  value,
  min,
  max,
  onCancel,
  onPick,
}: {
  value: string;
  min?: string;
  max?: string;
  onCancel: () => void;
  onPick: (date: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [month, setMonth] = useState(value);
  // Same-format date strings compare in calendar order.
  const canGo = (dir: -1 | 1) => {
    const next = addMonthsString(month, dir).slice(0, 7);
    return dir < 0 ? !min || next >= min.slice(0, 7) : !max || next <= max.slice(0, 7);
  };

  const arrow = (dir: -1 | 1) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={dir < 0 ? 'Previous month' : 'Next month'}
      disabled={!canGo(dir)}
      onPress={() => setMonth(addMonthsString(month, dir))}
      style={[styles.arrow, !canGo(dir) && { opacity: 0 }]}
    >
      <Ionicons name={dir < 0 ? 'chevron-back' : 'chevron-forward'} size={20} color={colors.text} />
    </Pressable>
  );

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.overlay}>
        {/* Tapping outside the calendar cancels. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onCancel} accessibilityLabel="Close date picker" />
        <View style={styles.dialog} accessibilityViewIsModal>
          <View style={styles.header}>
            <Text style={styles.year}>{draft.slice(0, 4)}</Text>
            <Text style={styles.date} numberOfLines={1} adjustsFontSizeToFit>
              {formatDateShort(draft)}
            </Text>
          </View>

          <View style={styles.monthRow}>
            {arrow(-1)}
            <Text style={styles.month}>{formatMonth(month)}</Text>
            {arrow(1)}
          </View>

          <View style={styles.grid}>
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => (
              <View key={i} style={styles.cell}>
                <Text style={styles.weekday} maxFontSizeMultiplier={1.3}>
                  {d}
                </Text>
              </View>
            ))}
            {monthGrid(month).map((day, i) => {
              if (!day) return <View key={i} style={styles.cell} />;
              const selected = day === draft;
              const disabled = (!!min && day < min) || (!!max && day > max);
              return (
                <Pressable
                  key={i}
                  accessibilityRole="button"
                  accessibilityLabel={formatDate(day)}
                  accessibilityState={{ selected, disabled }}
                  disabled={disabled}
                  onPress={() => setDraft(day)}
                  style={styles.cell}
                >
                  {/* A new key remounts the circle: recolouring it in place drew a square. */}
                  <View key={selected ? 'on' : 'off'} style={[styles.day, selected && styles.daySelected]}>
                    <Text
                      maxFontSizeMultiplier={1.3}
                      style={[styles.dayText, disabled && { color: colors.inputBorder }, selected && { color: colors.primaryText }]}
                    >
                      {Number(day.slice(8))}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.actions}>
            <Pressable accessibilityRole="button" onPress={onCancel} style={styles.action}>
              <Text style={styles.actionText}>CANCEL</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => onPick(draft)} style={styles.action}>
              <Text style={styles.actionText}>OK</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: colors.overlay, alignItems: 'center', justifyContent: 'center' },
  dialog: { width: 300, backgroundColor: colors.background, borderRadius: radius.lg, overflow: 'hidden' },
  header: { backgroundColor: colors.primary, paddingHorizontal: 24, paddingVertical: spacing.lg },
  year: { fontSize: font.body + 2, fontWeight: '500', color: 'rgba(255, 255, 255, 0.75)' },
  date: { fontSize: 32, fontWeight: '500', color: colors.primaryText },
  monthRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, marginTop: spacing.sm },
  arrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  month: { flex: 1, textAlign: 'center', fontSize: font.body + 1, fontWeight: '600', color: colors.text },
  // Always six weeks tall, so the buttons don't jump when the month changes.
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start', height: 7 * 40, marginHorizontal: 10 },
  cell: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  weekday: { fontSize: font.small, color: colors.textMuted },
  day: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  daySelected: { backgroundColor: colors.primary },
  dayText: { fontSize: font.label, color: colors.text },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', padding: spacing.sm },
  action: { minWidth: 64, minHeight: 44, paddingHorizontal: spacing.md, alignItems: 'center', justifyContent: 'center' },
  actionText: { fontSize: font.body, fontWeight: '600', letterSpacing: 1, color: colors.primary },
});
