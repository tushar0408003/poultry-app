import { zodResolver } from '@hookform/resolvers/zod';
import { ReactNode, useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Pressable, StyleSheet, Text, TextInputInstance, View } from 'react-native';
import { useCustomer } from '../api/hooks';
import { CustomerPicker } from '../components/CustomerPicker';
import { DateField } from '../components/DateField';
import { Screen } from '../components/Screen';
import { Button, Field, Input, Segmented } from '../components/ui';
import { colors, font, spacing } from '../theme';
import { paiseToINR, toGrams } from '../utils/money';
import { useMoveDateToToday } from '../utils/useToday';
import { calculateSale, SaleFormValues, saleFormSchema } from './saleSchema';

/**
 * Sale entry form used by both "Add Sale" and "Edit Sale".
 * Totals recalculate on every keystroke; `onSubmit` returning true resets the form.
 */
export function SaleForm({
  defaultValues,
  onSubmit,
  submitLabel,
  isEdit = false,
  resetAfterSubmit,
  header,
}: {
  defaultValues: SaleFormValues;
  onSubmit: (values: SaleFormValues) => Promise<boolean>;
  submitLabel: string;
  isEdit?: boolean;
  /** Values to keep after a successful create (e.g. date and today's rate). */
  resetAfterSubmit?: (submitted: SaleFormValues) => SaleFormValues;
  /** Shown above the fields, e.g. a saved / error banner. */
  header?: ReactNode;
}) {
  const {
    control,
    handleSubmit,
    reset,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<SaleFormValues>({
    resolver: zodResolver(saleFormSchema),
    defaultValues,
    mode: 'onTouched',
  });

  useMoveDateToToday(!isEdit, () => getValues('saleDate'), (d) => setValue('saleDate', d));
  const values = useWatch({ control }) as SaleFormValues;
  const calc = calculateSale(values);

  const [payMode, setPayMode] = useState<PayMode>(() => payModeOf(defaultValues));
  const [showNotes, setShowNotes] = useState(!!defaultValues.notes);
  const balance = balanceLine(calc.remainingPaise);
  // New sale: the customer's whole balance, old due + this sale - paid.
  const customer = useCustomer(isEdit ? '' : (values.customer?.id ?? ''));
  const oldDuePaise = customer.data ? Math.round(customer.data.stats.outstandingBalance * 100) : null;
  const grams = toGrams(values.weight ?? '') ?? 0;
  const perKg = grams > 0 && calc.totalPaise > 0 ? paiseToINR(Math.round((calc.totalPaise * 1000) / grams)) : null;

  const weightRef = useRef<TextInputInstance>(null);
  const totalRef = useRef<TextInputInstance>(null);
  const cashRef = useRef<TextInputInstance>(null);
  const onlineRef = useRef<TextInputInstance>(null);

  const submit = handleSubmit(async (v) => {
    const ok = await onSubmit(v);
    if (ok && resetAfterSubmit) {
      const next = resetAfterSubmit(v);
      reset(next);
      setPayMode(payModeOf(next));
      setShowNotes(!!next.notes);
    }
  });

  const choosePayMode = (mode: PayMode) => {
    if (mode === 'cash') fillFull('cashReceived', mode !== payMode);
    else if (mode === 'online') fillFull('onlineReceived', mode !== payMode);
    setPayMode(mode);
    // Go straight to typing: the box is drawn first, then focus scrolls it above the keyboard.
    setTimeout(() => (mode === 'online' ? onlineRef : cashRef).current?.focus(), 100);
  };

  /** One way of paying: the other amount is cleared, and this one starts at the full amount unless it is already typed. */
  const fillFull = (field: 'cashReceived' | 'onlineReceived', changed: boolean) => {
    if (!changed && values[field]) return;
    const due = calc.totalPaise - values.laterPaymentsPaise;
    setValue(field === 'cashReceived' ? 'onlineReceived' : 'cashReceived', '', { shouldValidate: true });
    if (due > 0) setValue(field, (due / 100).toString(), { shouldValidate: true });
  };

  return (
    <Screen
      footer={
        <>
          {oldDuePaise !== null ? (
            <CustomerBalance oldDuePaise={oldDuePaise} salePaise={calc.totalPaise} paidPaise={calc.paidPaise} />
          ) : calc.totalPaise > 0 && (
            <View style={styles.summary} accessibilityLiveRegion="polite">
              <Text style={styles.summaryText}>
                Received {paiseToINR(calc.paidPaise)} of {paiseToINR(calc.totalPaise)}
                {values.laterPaymentsPaise > 0 ? ` (incl. ${paiseToINR(values.laterPaymentsPaise)} paid later)` : ''}
              </Text>
              <Text style={[styles.summaryDue, { color: balance.color }]}>{balance.text}</Text>
            </View>
          )}
          <Button title={submitLabel} onPress={submit} loading={isSubmitting} icon="checkmark" />
        </>
      }
    >
      {header}
      <Field label="Customer" error={errors.customer?.message}>
        <Controller
          control={control}
          name="customer"
          render={({ field }) => (
            <CustomerPicker
              value={field.value}
              onChange={(c) => {
                field.onChange(c);
                // Wait for the picker to close before focusing, or Android drops the keyboard.
                if (c) setTimeout(() => weightRef.current?.focus(), 350);
              }}
              error={!!errors.customer}
            />
          )}
        />
      </Field>

      <Field label="Sale date">
        <Controller
          control={control}
          name="saleDate"
          render={({ field }) => <DateField value={field.value} onChange={field.onChange} />}
        />
      </Field>

      <View style={styles.twoCol}>
        <View style={styles.col}>
          <Field label="Weight" error={errors.weight?.message}>
            <Controller
              control={control}
              name="weight"
              render={({ field }) => (
                <Input
                  ref={weightRef}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  suffix="kg"
                  returnKeyType="next"
                  onSubmitEditing={() => totalRef.current?.focus()}
                  error={!!errors.weight}
                  accessibilityLabel="Weight in kg"
                />
              )}
            />
          </Field>
        </View>
        <View style={styles.col}>
          <Field label="Total price" error={errors.totalAmount?.message}>
            <Controller
              control={control}
              name="totalAmount"
              render={({ field }) => (
                <Input
                  ref={totalRef}
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  keyboardType="decimal-pad"
                  placeholder="0"
                  prefix="₹"
                  returnKeyType="next"
                  onSubmitEditing={() => (cashRef.current ?? onlineRef.current)?.focus()}
                  error={!!errors.totalAmount}
                  accessibilityLabel="Total price in rupees"
                />
              )}
            />
          </Field>
        </View>
      </View>

      {perKg && <Text style={styles.rate}>≈ {perKg} per kg</Text>}

      <Field label={isEdit ? 'Paid at the time of sale' : 'How was it paid?'}>
        <Segmented value={payMode} onChange={choosePayMode} options={PAY_MODES} />
      </Field>

      <View style={styles.twoCol}>
        {payMode !== 'online' && (
          <View style={styles.col}>
            <Field label="Cash received" error={errors.cashReceived?.message}>
              <Controller
                control={control}
                name="cashReceived"
                render={({ field }) => (
                  <Input
                    ref={cashRef}
                    selectTextOnFocus
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    prefix="₹"
                    returnKeyType="next"
                    onSubmitEditing={() => onlineRef.current?.focus()}
                    error={!!errors.cashReceived}
                    accessibilityLabel="Cash received in rupees"
                  />
                )}
              />
            </Field>
          </View>
        )}
        {payMode !== 'cash' && (
          <View style={styles.col}>
            <Field label="Online received" error={errors.onlineReceived?.message}>
              <Controller
                control={control}
                name="onlineReceived"
                render={({ field }) => (
                  <Input
                    ref={onlineRef}
                    selectTextOnFocus
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    prefix="₹"
                    error={!!errors.onlineReceived}
                    accessibilityLabel="Online payment received in rupees"
                  />
                )}
              />
            </Field>
          </View>
        )}
      </View>

      {(payMode === 'online' || payMode === 'split') && toNumber(values.onlineReceived) > 0 && (
        <Field label="Online reference (optional)">
          <Controller
            control={control}
            name="onlineReference"
            render={({ field }) => (
              <Input value={field.value} onChangeText={field.onChange} placeholder="UPI / transaction ID" autoCapitalize="characters" />
            )}
          />
        </Field>
      )}

      {showNotes ? (
        <Field label="Notes (optional)" error={errors.notes?.message}>
          <Controller
            control={control}
            name="notes"
            render={({ field }) => (
              <Input value={field.value} onChangeText={field.onChange} placeholder="Anything to remember" multiline autoFocus={!field.value} />
            )}
          />
        </Field>
      ) : (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={() => setShowNotes(true)} style={styles.addNote}>
          <Text style={styles.addNoteText}>+ Add a note</Text>
        </Pressable>
      )}
    </Screen>
  );
}

const toNumber = (s?: string) => Number(s) || 0;

type PayMode = 'cash' | 'online' | 'split';
const PAY_MODES: { value: PayMode; label: string }[] = [
  { value: 'cash', label: 'Cash' },
  { value: 'online', label: 'Online' },
  { value: 'split', label: 'Split' },
];

/** Which payment choice matches values already in the form. An unpaid sale is Cash with an empty box. */
export function payModeOf(v: Pick<SaleFormValues, 'cashReceived' | 'onlineReceived'>): PayMode {
  const cash = toNumber(v.cashReceived) > 0;
  const online = toNumber(v.onlineReceived) > 0;
  return cash && online ? 'split' : online ? 'online' : 'cash';
}

/** The one line under the form: what is still due, or what is extra. */
export function balanceLine(remainingPaise: number): { text: string; color: string } {
  if (remainingPaise > 0) return { text: `${paiseToINR(remainingPaise)} due`, color: colors.due };
  if (remainingPaise === 0) return { text: 'Fully paid', color: colors.received };
  return { text: `${paiseToINR(-remainingPaise)} extra`, color: colors.received };
}

/** Old due + sale - paid = new balance, the one sum the shopkeeper keeps in their head. */
function CustomerBalance({ oldDuePaise, salePaise, paidPaise }: { oldDuePaise: number; salePaise: number; paidPaise: number }) {
  const after = oldDuePaise + salePaise - paidPaise;
  const color = after > 0 ? colors.due : after === 0 ? colors.received : colors.danger;
  return (
    <View accessibilityLiveRegion="polite">
      <Text style={styles.summaryText}>
        Old due {paiseToINR(oldDuePaise)} + Sale {paiseToINR(salePaise)} − Paid {paiseToINR(paidPaise)}
      </Text>
      <View style={styles.summary}>
        <Text style={styles.balanceLabel}>New balance</Text>
        <Text style={[styles.summaryDue, { color }]}>
          {after < 0 ? `${paiseToINR(-after)} more than owed` : after === 0 ? 'Fully paid' : paiseToINR(after)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  twoCol: { flexDirection: 'row', gap: spacing.md },
  addNote: { alignSelf: 'flex-start', minHeight: 44, justifyContent: 'center', marginBottom: spacing.md },
  addNoteText: { fontSize: font.label, fontWeight: '600', color: colors.primary },
  col: { flex: 1 },
  rate: { fontSize: font.small, color: colors.textMuted, marginTop: -spacing.sm, marginBottom: spacing.lg },
  summary: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: spacing.sm },
  balanceLabel: { flex: 1, fontSize: font.label, fontWeight: '600', color: colors.text },
  summaryText: { flex: 1, fontSize: font.small + 1, color: colors.textMuted },
  summaryDue: { fontSize: font.body + 1, fontWeight: '800', textAlign: 'right' },
});
