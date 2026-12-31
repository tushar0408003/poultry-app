import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, spacing } from '../theme';

export type StatTone = 'neutral' | 'sales' | 'received' | 'due';

const TONES: Record<StatTone, { fg: string; bg: string }> = {
  neutral: { fg: colors.text, bg: colors.surface },
  sales: { fg: colors.sales, bg: colors.salesBg },
  received: { fg: colors.received, bg: colors.receivedBg },
  due: { fg: colors.due, bg: colors.dueBg },
};

/** Big-number summary card used on the dashboard and in reports. */
export function StatCard({
  label,
  value,
  tone = 'neutral',
  icon,
  footnote,
  wide,
}: {
  label: string;
  value: string;
  tone?: StatTone;
  icon?: keyof typeof Ionicons.glyphMap;
  footnote?: string;
  wide?: boolean;
}) {
  const t = TONES[tone];
  return (
    <View style={[styles.card, { backgroundColor: t.bg }, wide && styles.wide]} accessible accessibilityLabel={`${label}: ${value}`}>
      <View style={styles.top}>
        {icon && <Ionicons name={icon} size={18} color={t.fg} />}
        <Text style={styles.label} numberOfLines={2}>
          {label}
        </Text>
      </View>
      <Text style={[styles.value, { color: t.fg }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
      {footnote && <Text style={styles.footnote}>{footnote}</Text>}
    </View>
  );
}

/** Two-column wrapping grid for StatCards. */
export function StatGrid({ children }: { children: React.ReactNode }) {
  return <View style={styles.grid}>{children}</View>;
}

/** The one big number a screen is about (what is owed, what is due), with optional detail below. */
export function HeroStat({
  label,
  value,
  color = colors.due,
  branded,
  right,
  children,
}: {
  label: string;
  value: string;
  color?: string;
  /** White on the brand colour, for the home screen's balance. Children must suit a dark card. */
  branded?: boolean;
  right?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <View style={[styles.hero, branded && styles.heroBranded]}>
      <View style={styles.heroTop}>
        <View style={{ flex: 1 }} accessible accessibilityLabel={`${label}: ${value}`}>
          <Text style={[styles.heroLabel, branded && { color: colors.onPrimaryMuted }]}>{label}</Text>
          <Text style={[styles.heroValue, { color: branded ? colors.primaryText : color }]} numberOfLines={1} adjustsFontSizeToFit>
            {value}
          </Text>
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

export type StripItem = { label: string; value: string; color?: string; footnote?: string };

/** Supporting numbers in one card, one per line: side by side, lakh amounts did not fit a phone's width. */
export function StatStrip({ items }: { items: StripItem[] }) {
  return (
    <View style={styles.strip}>
      {items.map((it, i) => (
        <View
          key={it.label}
          style={[styles.stripRow, i < items.length - 1 && styles.stripDivider]}
          accessible
          accessibilityLabel={`${it.label}: ${it.value}${it.footnote ? `, ${it.footnote}` : ''}`}
        >
          <View style={{ flex: 1 }}>
            <Text style={styles.stripLabel}>{it.label}</Text>
            {it.footnote ? <Text style={styles.footnote}>{it.footnote}</Text> : null}
          </View>
          <Text style={[styles.stripValue, it.color ? { color: it.color } : null]}>{it.value}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  hero: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg + 4, gap: spacing.md },
  heroBranded: { backgroundColor: colors.primary, borderColor: colors.primary },
  heroTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  heroLabel: { fontSize: font.label, fontWeight: '600', color: colors.textMuted },
  heroValue: { fontSize: 32, fontWeight: '700', letterSpacing: -0.5, marginTop: 2, fontVariant: ['tabular-nums'] },
  strip: { backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg },
  stripRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.md, paddingHorizontal: spacing.lg },
  stripDivider: { borderBottomWidth: 1, borderBottomColor: colors.border },
  stripLabel: { fontSize: font.body, fontWeight: '600', color: colors.textMuted },
  stripValue: { fontSize: font.title, fontWeight: '700', color: colors.text, fontVariant: ['tabular-nums'] },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: spacing.md },
  card: { width: '48.5%', borderRadius: radius.md, padding: spacing.md, minHeight: 96, justifyContent: 'space-between' },
  wide: { width: '100%' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { fontSize: font.small, color: colors.textMuted, fontWeight: '600', flex: 1 },
  value: { fontSize: font.big - 4, fontWeight: '800', marginTop: spacing.sm },
  footnote: { fontSize: font.small, color: colors.textMuted, marginTop: 2 },
});
