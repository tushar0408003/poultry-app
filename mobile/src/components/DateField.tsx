import { Ionicons } from '@expo/vector-icons';
import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text } from 'react-native';
import { colors, font, radius, spacing, touch } from '../theme';
import { formatDate, formatDateShort, fromDateString, toDateString, todayString } from '../utils/dates';
import { CalendarDialog } from './CalendarDialog';
import { Chip } from './ui';

/** Tappable date box that opens the date picker. Value is "YYYY-MM-DD". */
export function DateField({
  value,
  onChange,
  allowFuture = false,
  minimumDate,
  compact,
  pill,
  chip,
  placeholder = 'Any date',
  label,
}: {
  value: string;
  onChange: (date: string) => void;
  allowFuture?: boolean;
  minimumDate?: string;
  /** Half-width box: the date alone, as "Today, …" would wrap. */
  compact?: boolean;
  /** Small rounded button with a short date, for a header. */
  pill?: boolean;
  /** Filter chip: an empty value shows "Any date", and an x clears it (calls onChange('')). */
  chip?: boolean;
  /** Chip label while no date is picked. */
  placeholder?: string;
  /** Text for the box when the date stands for a longer period, e.g. "Dec 2026". */
  label?: string;
}) {
  const [iosOpen, setIosOpen] = useState(false);
  // An empty value (chip filter with no date) opens the picker on today.
  const current = value || todayString();
  const maximum = allowFuture ? undefined : todayString();

  const open = () => {
    // A keyboard left open from a previous field would cover the picker.
    Keyboard.dismiss();
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: fromDateString(current),
        mode: 'date',
        maximumDate: maximum ? fromDateString(maximum) : undefined,
        minimumDate: minimumDate ? fromDateString(minimumDate) : undefined,
        onValueChange: (_, date) => onChange(toDateString(date)),
      });
    } else {
      setIosOpen(true);
    }
  };

  return (
    <>
      {chip ? (
        <Chip
          label={value ? formatDateShort(value) : placeholder}
          icon="calendar-outline"
          active={!!value}
          dropdown
          onPress={open}
          onClear={() => onChange('')}
        />
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Date: ${label ?? formatDate(value)}. Tap to change`}
          onPress={open}
          style={[styles.box, compact && styles.compact, pill && styles.pill]}
        >
          <Ionicons name="calendar-outline" size={20} color={colors.primary} />
          <Text style={[styles.text, pill && styles.pillText]}>
            {label ? label : pill ? formatDateShort(value) : value === todayString() && !compact ? `Today, ${formatDate(value)}` : formatDate(value)}
          </Text>
          <Ionicons name="chevron-down" size={pill ? 16 : 18} color={colors.textMuted} />
        </Pressable>
      )}

      {iosOpen && (
        <CalendarDialog
          value={current}
          min={minimumDate}
          max={maximum}
          onCancel={() => setIosOpen(false)}
          onPick={(d) => {
            onChange(d);
            setIosOpen(false);
          }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touch.minHeight,
    borderWidth: 1,
    borderColor: colors.inputBorder,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.background,
  },
  compact: { minHeight: 44 },
  pill: { minHeight: 44, borderRadius: radius.pill, paddingHorizontal: spacing.md },
  pillText: { flex: 0, fontSize: font.label, marginHorizontal: 6 },
  text: { flex: 1, fontSize: font.body + 1, color: colors.text, marginLeft: spacing.sm, fontWeight: '600' },
});
