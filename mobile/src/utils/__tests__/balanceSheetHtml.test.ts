import { balanceSheetHtml } from '../balanceSheetHtml';

const sheet = {
  ownerName: 'A & B <Traders>',
  balanceLabel: 'Balance due',
  addedLabel: 'Sales',
  paidLabel: 'Received',
  openingBalance: 500,
  added: 150000.5,
  paid: 300,
  closingBalance: 150200.5,
  entries: [
    { date: null, description: 'Old dues (before the app)', weight: null, debit: 500, credit: 0, balance: 500 },
    { date: '2026-12-24', description: 'Sale', weight: 12.5, debit: 150000.5, credit: 300, cash: 100, online: 200, balance: 150200.5 },
  ],
};

describe('balanceSheetHtml', () => {
  const html = balanceSheetHtml(sheet, '2026-12-31');

  it('shows every entry with its amounts, cash / online split and balance', () => {
    expect(html).toContain('24 Dec 2026');
    expect(html).toContain('12.5 kg');
    expect(html).toContain('Cash ₹100 · Online ₹200');
    expect(html).toContain('₹1,50,000.50');
    expect(html).toContain('<td>Balance due</td><td class="n">₹1,50,200.50</td>');
    expect(html.match(/<tr><td class="date">/g)).toHaveLength(2);
  });

  it('gives deductions their own column, apart from money received', () => {
    const d = { date: '2026-12-25', description: 'Deduction (Short weight)', weight: null, debit: 0, credit: 200, cash: 0, online: 0, deduction: 200, balance: 150000.5 };
    const out = balanceSheetHtml({ ...sheet, totalDeductions: 200, closingBalance: 150000.5, entries: [...sheet.entries, d] }, '2026-12-31');
    expect(out).toContain('<td>Deduction (Short weight)</td><td class="n"></td><td class="n"></td><td class="n">₹200</td><td class="n">₹1,50,000.50</td>');
    expect(html).not.toContain('Deducted');
  });

  it('keeps typed text from becoming part of the page', () => {
    expect(html).toContain('A &amp; B &lt;Traders&gt;');
    expect(html).not.toContain('<Traders>');
  });
});
