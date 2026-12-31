import type { Payment, PaymentMode } from '../api/types';
import { formatINR } from './money';

export const modeName = (mode: PaymentMode) => ({ CASH: 'Cash', ONLINE: 'Online', DEDUCTION: 'Deduction' })[mode];

/** A payment as the user entered it: its records added back together. */
export type Receipt = Payment & {
  /** What one payment was split over, e.g. "old dues + 2 sales"; null when it paid one thing. */
  covers: string | null;
  /** "Cash", "Online", or "Cash + online" when money came both ways at one sale. */
  modeLabel: string;
  /** "₹500 cash + ₹200 online" when money came both ways; null otherwise. */
  split: string | null;
};

/**
 * One row per payment the user entered. Records are one payment when they
 * - were received with the same sale (cash and online at sale time, and any part of it that paid old dues), or
 * - share a receiptId (one amount split over old dues and several sales), or
 * - are old records without a receiptId saved together (same customer, mode and second).
 * Rows keep the order in which the first record of each appears.
 * shortcut: merges within the list it is given, so a payment cut by a page boundary shows as two rows
 * until the next page loads; group on the server if long payment lists become common.
 */
export function mergeReceipts(payments: Payment[]): Receipt[] {
  // A receipt that includes money received with a sale belongs to that sale's row.
  const saleOfReceipt = new Map<string, string>();
  for (const p of payments) {
    if (p.source === 'SALE_ENTRY' && p.saleId && p.receiptId) saleOfReceipt.set(p.receiptId, p.saleId);
  }
  const keyOf = (p: Payment) => {
    if (p.source === 'SALE_ENTRY' && p.saleId) return `sale:${p.saleId}`;
    if (p.receiptId) {
      const sale = saleOfReceipt.get(p.receiptId);
      return sale ? `sale:${sale}` : p.receiptId;
    }
    return `${p.customerId}|${p.paymentMode}|${p.createdAt.slice(0, 19)}`;
  };

  const groups = new Map<string, { first: Payment; paise: number; onlinePaise: number; oldDues: boolean; sales: Set<string>; modes: Set<string>; atSale?: Payment }>();
  for (const p of payments) {
    const key = keyOf(p);
    const g = groups.get(key) ?? { first: p, paise: 0, onlinePaise: 0, oldDues: false, sales: new Set<string>(), modes: new Set<string>() };
    g.paise += Math.round(p.amount * 100);
    if (p.paymentMode === 'ONLINE') g.onlinePaise += Math.round(p.amount * 100);
    if (p.saleId) g.sales.add(p.saleId);
    else g.oldDues = true;
    g.modes.add(p.paymentMode);
    if (p.source === 'SALE_ENTRY' && !g.atSale) g.atSale = p;
    groups.set(key, g);
  }
  return [...groups.values()].map(({ first, paise, onlinePaise, oldDues, sales, modes, atSale }) => {
    const parts = (oldDues ? 1 : 0) + sales.size;
    const salesText = sales.size ? `${sales.size} sale${sales.size === 1 ? '' : 's'}` : '';
    return {
      ...first,
      ...(atSale && { source: atSale.source, saleId: atSale.saleId }),
      amount: paise / 100,
      covers: parts > 1 ? [oldDues ? 'old dues' : '', salesText].filter(Boolean).join(' + ') : null,
      modeLabel: modes.size > 1 ? 'Cash + online' : modeName(first.paymentMode),
      split: modes.size > 1 ? `${formatINR((paise - onlinePaise) / 100)} cash + ${formatINR(onlinePaise / 100)} online` : null,
    };
  });
}
