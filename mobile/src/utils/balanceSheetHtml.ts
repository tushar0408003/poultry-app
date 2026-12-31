import { formatDate } from './dates';
import { formatINR, formatKg } from './money';

export interface SheetForPdf {
  ownerName: string;
  /** "Balance due" / "Balance to pay" / "Advance …" */
  balanceLabel: string;
  addedLabel: string;
  paidLabel: string;
  openingBalance: number;
  added: number;
  paid: number;
  totalDeductions?: number;
  closingBalance: number;
  entries: {
    date: string | null;
    description: string;
    weight: number | null;
    rate?: number | null;
    debit: number;
    credit: number;
    cash?: number;
    online?: number;
    deduction?: number;
    balance: number;
  }[];
}

// Names, references and descriptions are typed by people; "&" or "<" in them must not break the page.
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The balance sheet as a printable A4 page, for the PDF sent to a customer or supplier. */
export function balanceSheetHtml(s: SheetForPdf, today: string): string {
  const paidOf = (e: SheetForPdf['entries'][number]) => (e.deduction ? 0 : e.credit); // a deduction is always its own line
  const rows = s.entries
    .map((e) => {
      const weight = e.weight != null ? `${formatKg(e.weight)}${e.rate != null ? ` × ${formatINR(e.rate)}/kg` : ''}` : '';
      const split = e.cash && e.online ? `Cash ${formatINR(e.cash)} · Online ${formatINR(e.online)}` : '';
      const sub = [weight, split].filter(Boolean).map((t) => `<div class="sub">${t}</div>`).join('');
      // Old dues (no date) only start the balance, so each column adds up to its total above.
      return `<tr><td class="date">${e.date ? formatDate(e.date) : ''}</td><td>${esc(e.description)}${sub}</td><td class="n">${e.date && e.debit ? formatINR(e.debit) : ''}</td><td class="n">${paidOf(e) ? formatINR(paidOf(e)) : ''}</td>${s.totalDeductions ? `<td class="n">${e.deduction ? formatINR(e.deduction) : ''}</td>` : ''}<td class="n">${formatINR(e.balance)}</td></tr>`;
    })
    .join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
@page { margin: 32px; }
body { font-family: sans-serif; font-size: 16px; color: #111827; }
h1 { font-size: 26px; margin: 0; }
.sub { color: #6b7280; font-size: 14px; }
.total { font-size: 20px; font-weight: bold; }
table { width: 100%; border-collapse: collapse; margin-top: 16px; }
.summary { width: 60%; }
th { text-align: left; background: #f3f4f6; }
th, td { padding: 6px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
tr { page-break-inside: avoid; }
.n { text-align: right; white-space: nowrap; }
.date { white-space: nowrap; }
</style></head><body>
<h1>${esc(s.ownerName)}</h1>
<div class="sub">Balance sheet, ${formatDate(today)}</div>
<table class="summary">
<tr><td>Old dues</td><td class="n">${formatINR(s.openingBalance)}</td></tr>
<tr><td>+ ${s.addedLabel}</td><td class="n">${formatINR(s.added)}</td></tr>
<tr><td>− ${s.paidLabel}</td><td class="n">${formatINR(s.paid)}</td></tr>
${s.totalDeductions ? `<tr><td>− Deducted</td><td class="n">${formatINR(s.totalDeductions)}</td></tr>` : ''}
<tr class="total"><td>${s.balanceLabel}</td><td class="n">${formatINR(Math.abs(s.closingBalance))}</td></tr>
</table>
<table><thead><tr><th>Date</th><th>Details</th><th class="n">${s.addedLabel}</th><th class="n">${s.paidLabel}</th>${s.totalDeductions ? '<th class="n">Deducted</th>' : ''}<th class="n">Balance</th></tr></thead><tbody>${rows}</tbody></table>
</body></html>`;
}
