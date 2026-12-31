import { addDaysString, fromDateString } from './dates';

/** deductionPaise: supplier deductions (gained) minus customer deductions (given up). */
export type ProfitRow = { from: string; to: string; soldPaise: number; boughtPaise: number; expensePaise: number; deductionPaise: number; profitPaise: number };
type Point = { label: string; sales: number; purchases: number; expenses?: number; deductions?: { customers: number; suppliers: number } };

/**
 * Profit (sales - purchases - expenses +/- deductions) per report bucket, or per Monday-to-Sunday week of daily buckets.
 * Buckets with nothing in them are left out so the list stays short.
 */
export function profitRows(points: Point[], byWeek: boolean): ProfitRow[] {
  const rows = new Map<string, ProfitRow>();
  for (const p of points) {
    // Monday that starts this day's week (getDay: 0 = Sunday).
    const key = byWeek ? addDaysString(p.label, -((fromDateString(p.label).getDay() + 6) % 7)) : p.label;
    const row = rows.get(key) ?? { from: p.label, to: p.label, soldPaise: 0, boughtPaise: 0, expensePaise: 0, deductionPaise: 0, profitPaise: 0 };
    row.to = p.label;
    row.soldPaise += Math.round(p.sales * 100);
    row.boughtPaise += Math.round(p.purchases * 100);
    row.expensePaise += Math.round((p.expenses ?? 0) * 100);
    if (p.deductions) row.deductionPaise += Math.round(p.deductions.suppliers * 100) - Math.round(p.deductions.customers * 100);
    row.profitPaise = row.soldPaise - row.boughtPaise - row.expensePaise + row.deductionPaise;
    rows.set(key, row);
  }
  return [...rows.values()].filter((r) => r.soldPaise || r.boughtPaise || r.expensePaise || r.deductionPaise);
}
