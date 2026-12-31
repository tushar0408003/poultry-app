import { zodResolver } from '@hookform/resolvers/zod';
import { useRef } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { StyleSheet, Text, TextInputInstance, View } from 'react-native';
import { z } from 'zod';
import type { PaymentInput } from '../api/types';
import { DateField } from '../components/DateField';
import { Banner, Button, Chip, Field, Input, Segmented } from '../components/ui';
import { colors, font, spacing } from '../theme';
import { todayString } from '../utils/dates';
import { paiseToINR, splitOnlinePaise, toPaise } from '../utils/money';
import { useMoveDateToToday } from '../utils/useToday';

function makeSchema(maxPaise: number, limitLabel: string) {
  return z
    .object({
      amount: z
        .string()
        .trim()
        .min(1, 'Enter the amount')
        .refine((v) => (toPaise(v) ?? 0) > 0, 'Enter a valid amount (up to 2 decimals)')
        .refine((v) => (toPaise(v) ?? 0) <= maxPaise, `Amount cannot be more than the ${limitLabel.toLowerCase()} (${paiseToINR(maxPaise)})`),
      paymentMode: z.enum(['CASH', 'ONLINE', 'SPLIT', 'DEDUCTION']),
      cashAmount: z.string().trim(), // the cash part of a split; the rest is online
      paymentDate: z.string(),
      transactionReference: z.string().trim().max(100, 'Use at most 100 letters'),
    })
    .refine((v) => v.paymentMode !== 'SPLIT' || splitOnlinePaise(v.amount, v.cashAmount) !== null, {
      path: ['cashAmount'],
      message: 'Must be more than 0 and less than the total',
    });
}
type PaymentFormValues = z.infer<ReturnType<typeof makeSchema>>;

/** Amount + cash/online + date form, used for a single sale and for lump-sum customer payments. */
export function PaymentForm({
  duePaise,
  minimumDate,
  onSubmit,
  submitError,
  submitLabel = 'Save payment',
  dueLabel = 'Balance due',
  amountLabel = 'Amount received',
  maxPaise = duePaise,
  maxLabel,
  initial,
  allowSplit,
  deduction,
}: {
  duePaise: number;
  minimumDate?: string;
  onSubmit: (input: PaymentInput) => Promise<void>;
  submitError?: string;
  submitLabel?: string;
  /** Wording for paying a supplier instead of receiving from a customer. */
  dueLabel?: string;
  amountLabel?: string;
  /** Most that may be paid, when more than `duePaise` is allowed (e.g. a sale plus the customer's other dues). */
  maxPaise?: number;
  /** Names that larger amount, e.g. "All dues". */
  maxLabel?: string;
  /** Values to start from, when editing a payment. */
  initial?: Omit<PaymentFormValues, 'cashAmount'>;
  /** Offer "Split": part cash, part online in one go. */
  allowSplit?: boolean;
  /** An amount taken off the balance: no cash / online choice, a reason instead of a reference. */
  deduction?: boolean;
}) {
  const canPayMore = maxPaise > duePaise && !!maxLabel;
  const {
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<PaymentFormValues>({
    resolver: zodResolver(makeSchema(canPayMore ? maxPaise : duePaise, canPayMore ? maxLabel! : dueLabel)),
    defaultValues: { amount: '', paymentMode: deduction ? 'DEDUCTION' : 'CASH', paymentDate: todayString(), transactionReference: '', cashAmount: '', ...initial },
  });
  useMoveDateToToday(!initial, () => getValues('paymentDate'), (d) => setValue('paymentDate', d));
  const cashPartRef = useRef<TextInputInstance>(null);
  const mode = useWatch({ control, name: 'paymentMode' });
  const amount = useWatch({ control, name: 'amount' });
  const amountPaise = toPaise(amount) ?? 0;
  const onlinePaise = splitOnlinePaise(amount, useWatch({ control, name: 'cashAmount' }));

  const submit = handleSubmit(async (v) => {
    const common = {
      paymentDate: v.paymentDate,
      transactionReference: v.transactionReference || undefined,
    };
    const online = splitOnlinePaise(v.amount, v.cashAmount);
    return v.paymentMode === 'SPLIT'
      ? onSubmit({ ...common, amount: Number(v.cashAmount), onlineAmount: (online ?? 0) / 100, paymentMode: 'CASH' })
      : onSubmit({ ...common, amount: Number(v.amount), paymentMode: v.paymentMode });
  });

  return (
    <View>
      <View style={styles.dueBox}>
        <Text style={styles.dueLabel}>{dueLabel}</Text>
        <Text style={styles.dueValue}>{paiseToINR(duePaise)}</Text>
      </View>

      {submitError && <Banner tone="error" message={submitError} />}

      <Field label={amountLabel} error={errors.amount?.message}>
        <Controller
          control={control}
          name="amount"
          render={({ field }) => (
            <Input
              autoFocus
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              keyboardType="decimal-pad"
              prefix="₹"
              placeholder="0"
              error={!!errors.amount}
            />
          )}
        />
      </Field>
      <View style={styles.chips}>
        <Chip
          label={canPayMore ? `This sale ${paiseToINR(duePaise)}` : 'Full balance'}
          onPress={() => setValue('amount', (duePaise / 100).toString(), { shouldValidate: true })}
        />
        {canPayMore && (
          <Chip label={`${maxLabel} ${paiseToINR(maxPaise)}`} onPress={() => setValue('amount', (maxPaise / 100).toString(), { shouldValidate: true })} />
        )}
      </View>

      {!deduction && <Field label="Payment mode">
        <Controller
          control={control}
          name="paymentMode"
          render={({ field }) => (
            <Segmented<PaymentFormValues['paymentMode']>
              value={field.value}
              onChange={(m) => {
                field.onChange(m);
                // Split needs one more number: go straight to its box once it is drawn.
                if (m === 'SPLIT') setTimeout(() => cashPartRef.current?.focus(), 100);
              }}
              options={[
                { value: 'CASH', label: 'Cash' },
                { value: 'ONLINE', label: 'Online' },
                ...(allowSplit ? [{ value: 'SPLIT' as const, label: 'Split' }] : []),
              ]}
            />
          )}
        />
      </Field>}

      {mode === 'SPLIT' && (
        <View style={styles.twoCol}>
          <View style={styles.col}>
            <Field label="Cash part" error={errors.cashAmount?.message}>
              <Controller
                control={control}
                name="cashAmount"
                render={({ field }) => (
                  <Input
                    ref={cashPartRef}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    keyboardType="decimal-pad"
                    prefix="₹"
                    placeholder="0"
                    error={!!errors.cashAmount}
                    accessibilityLabel="Cash part in rupees"
                  />
                )}
              />
            </Field>
          </View>
          <View style={styles.col}>
            <Field label="Online part" hint="The rest of the amount">
              <Input value={onlinePaise === null ? '' : String(onlinePaise / 100)} editable={false} prefix="₹" placeholder="0" accessibilityLabel="Online part in rupees" />
            </Field>
          </View>
        </View>
      )}

      <Field label={deduction ? 'Date' : 'Payment date'}>
        <Controller
          control={control}
          name="paymentDate"
          render={({ field }) => <DateField value={field.value} onChange={field.onChange} minimumDate={minimumDate} />}
        />
      </Field>

      {mode !== 'CASH' && (
        <Field label={deduction ? 'Reason (optional)' : 'Transaction reference (optional)'} error={errors.transactionReference?.message}>
          <Controller
            control={control}
            name="transactionReference"
            render={({ field }) => (
              <Input value={field.value} onChangeText={field.onChange} placeholder={deduction ? 'Discount, short weight, dead birds…' : 'UPI / bank reference'} autoCapitalize={deduction ? 'sentences' : 'characters'} />
            )}
          />
        </Field>
      )}

      {canPayMore && amountPaise > duePaise && amountPaise <= maxPaise && (
        <Text style={styles.after}>
          Clears this sale ({paiseToINR(duePaise)}).{' '}
          <Text style={{ color: colors.received, fontWeight: '700' }}>{paiseToINR(amountPaise - duePaise)}</Text> goes to old dues first, then the
          oldest unpaid sales.
        </Text>
      )}

      {amountPaise > 0 && amountPaise <= duePaise && (
        <Text style={styles.after}>
          Balance after this {deduction ? 'deduction' : 'payment'}: <Text style={{ color: colors.due, fontWeight: '700' }}>{paiseToINR(duePaise - amountPaise)}</Text>
        </Text>
      )}

      <Button title={submitLabel} icon="checkmark" onPress={submit} loading={isSubmitting} />
    </View>
  );
}

const styles = StyleSheet.create({
  dueBox: {
    backgroundColor: colors.dueBg,
    borderRadius: 12,
    padding: spacing.lg,
    marginBottom: spacing.lg,
    flexDirection: 'row',
    gap: spacing.md,
    alignItems: 'center',
  },
  dueLabel: { flex: 1, fontSize: font.body, color: colors.due, fontWeight: '600' },
  dueValue: { fontSize: font.big, color: colors.due, fontWeight: '800' },
  chips: { flexDirection: 'row', marginTop: -spacing.sm, marginBottom: spacing.lg },
  twoCol: { flexDirection: 'row', gap: spacing.md },
  col: { flex: 1 },
  after: { fontSize: font.body, color: colors.textMuted, marginBottom: spacing.lg },
});
