import type { Payment } from '../../api/types';
import { mergeReceipts } from '../receipts';

const pay = (o: Partial<Payment>): Payment => ({
  id: 'x',
  saleId: null,
  customerId: 'c',
  customer: null,
  amount: 0,
  paymentMode: 'ONLINE',
  paymentDate: '2026-11-29',
  transactionReference: '',
  source: 'COLLECTION',
  receiptId: null,
  createdAt: '2026-11-29T10:00:00Z',
  ...o,
});

describe('mergeReceipts', () => {
  it('shows one entered payment as one row with its exact total', () => {
    const rows = mergeReceipts([
      pay({ id: '1', receiptId: 'r1', amount: 15060.1 }),
      pay({ id: '2', receiptId: 'r1', amount: 10050.2, saleId: 's1', source: 'SALE_ENTRY' }),
      pay({ id: '3', receiptId: 'r2', amount: 500, saleId: 's2' }),
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: '1', amount: 25110.3, covers: 'old dues + 1 sale' });
    expect(rows[1]).toMatchObject({ id: '3', amount: 500, covers: null });
  });

  it('shows cash and online received with one sale as one row', () => {
    const rows = mergeReceipts([
      pay({ id: '1', receiptId: 'a', amount: 80, paymentMode: 'CASH', saleId: 's1', source: 'SALE_ENTRY' }),
      pay({ id: '2', receiptId: 'b', amount: 10050, paymentMode: 'ONLINE', saleId: 's1', source: 'SALE_ENTRY' }),
      pay({ id: '3', receiptId: 'b', amount: 110, paymentMode: 'ONLINE' }), // part of the online amount that paid old dues
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ amount: 10240, modeLabel: 'Cash + online', split: '₹80 cash + ₹10,160 online' });
  });

  it('joins old records saved together, keeps old records saved at other times apart', () => {
    const rows = mergeReceipts([
      pay({ id: '1', amount: 10 }),
      pay({ id: '2', amount: 20, saleId: 's1' }),
      pay({ id: '3', amount: 30, createdAt: '2026-11-29T11:00:00Z' }),
    ]);
    expect(rows.map((r) => r.amount)).toEqual([30, 30]);
  });
});
