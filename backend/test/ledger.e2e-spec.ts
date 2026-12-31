/**
 * End-to-end tests of the business rules against a real MongoDB.
 *
 *   MONGODB_URI_TEST=mongodb://127.0.0.1:27017/supplier_ledger_e2e npm run test:e2e
 *
 * The test database is DROPPED at the start of the run. Works with both a
 * standalone server and a replica set (transactions enabled).
 */
import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import type { Connection } from 'mongoose';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { MAX_FAILED_LOGINS } from '../src/auth/auth.service';
import { TransactionService } from '../src/database/transaction.service';
import { setupApp } from '../src/setup-app';

// Env (MONGODB_URI etc.) is set in vitest.e2e.config.mts before this file loads.
const TEST_URI = process.env.MONGODB_URI!;

describe('Supplier ledger (e2e)', () => {
  let app: INestApplication;
  let token: string;
  const api = () => request(app.getHttpServer());
  const get = (url: string) => api().get(url).set('Authorization', `Bearer ${token}`);
  const post = (url: string, body: object) => api().post(url).set('Authorization', `Bearer ${token}`).send(body);
  const patch = (url: string, body: object) => api().patch(url).set('Authorization', `Bearer ${token}`).send(body);
  const del = (url: string) => api().delete(url).set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    const connection = moduleRef.get<Connection>(getConnectionToken());
    await connection.dropDatabase();
    await connection.syncIndexes(); // recreate the indexes dropped with the database
    app = moduleRef.createNestApplication();
    setupApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('uses transactions exactly when connected to a replica set', async () => {
    expect(app.get(TransactionService).transactionsSupported).toBe(/replicaSet=/.test(TEST_URI));
  });

  describe('auth', () => {
    it('rejects requests without a token', async () => {
      await api().get('/customers').expect(401);
    });

    it('rejects a wrong password', async () => {
      await api().post('/auth/login').send({ username: 'admin', password: 'nope' }).expect(401);
    });

    it('logs in the seeded admin', async () => {
      const res = await api().post('/auth/login').send({ username: 'ADMIN', password: 'e2e-password' }).expect(200);
      expect(res.body.user.username).toBe('admin');
      token = res.body.accessToken;
      await get('/auth/me').expect(200);
    });

    // Counters are set directly so the test stays under the per-IP login throttle.
    const users = () => app.get<Connection>(getConnectionToken()).collection('users');
    const login = (password: string) => api().post('/auth/login').send({ username: 'admin', password });

    it('resets the wrong-password count after a successful login', async () => {
      await users().updateOne({ username: 'admin' }, { $set: { failedLogins: MAX_FAILED_LOGINS - 1 } });
      await login('e2e-password').expect(200);
      expect((await users().findOne({ username: 'admin' }))?.failedLogins).toBe(0);
    });

    it('locks the account after too many wrong passwords, even for the right one', async () => {
      await users().updateOne({ username: 'admin' }, { $set: { failedLogins: MAX_FAILED_LOGINS - 1 } });
      await login('nope').expect(401); // the last allowed wrong password triggers the lock
      const locked = await login('e2e-password').expect(429);
      expect(locked.body.message).toMatch(/Try again in 15 minutes/);
      await get('/auth/me').expect(200); // existing sessions keep working
      await users().updateOne({ username: 'admin' }, { $unset: { lockedUntil: 1 } });
      await login('e2e-password').expect(200);
    });
  });

  let shopA: string;
  let shopB: string;

  describe('customers', () => {
    it('creates customers with only owner name and outstanding required', async () => {
      const a = await post('/customers', { ownerName: 'Ravi', phone: '9876543210', outstanding: 0 }).expect(201);
      expect(a.body.ownerName).toBe('Ravi');
      expect(a.body).not.toHaveProperty('shopName');
      expect(a.body.stats.outstandingBalance).toBe(0);
      shopA = a.body.id;
      shopB = (await post('/customers', { ownerName: 'Gupta', outstanding: 0 }).expect(201)).body.id;
    });

    it('validates input', async () => {
      await post('/customers', { outstanding: 0 }).expect(400);
      await post('/customers', { ownerName: '', outstanding: 0 }).expect(400);
      await post('/customers', { ownerName: 'X' }).expect(400);
      await post('/customers', { ownerName: 'X', outstanding: 0, phone: 'abc' }).expect(400);
      await post('/customers', { ownerName: 'X', outstanding: 0, shopName: 'Old field' }).expect(400);
    });
  });

  let saleId: string;

  describe('the spec example: ₹10,000 sale, partial payment, later payment', () => {
    it('creates the sale with initial cash + online payments', async () => {
      const res = await post('/sales', {
        customerId: shopA,
        saleDate: '2026-10-01',
        weight: 50,
        totalAmount: 10000,
        cashReceived: 2000,
        onlineReceived: 3000,
        onlineReference: 'UPI123',
      }).expect(201);

      saleId = res.body.id;
      expect(res.body).toMatchObject({
        totalAmount: 10000,
        cashReceived: 2000,
        onlineReceived: 3000,
        status: 'PARTIAL',
        saleDate: '2026-10-01',
      });
      expect(res.body.payments).toHaveLength(2);
      expect(res.body.payments.every((p: { source: string; paymentDate: string }) =>
        p.source === 'SALE_ENTRY' && p.paymentDate === '2026-10-01')).toBe(true);
    });

    it('records a later cash payment as a NEW record and updates the original sale', async () => {
      const res = await post('/payments', {
        saleId,
        amount: 2000,
        paymentMode: 'CASH',
        paymentDate: '2026-10-04',
      }).expect(201);
      expect(res.body.sale).toMatchObject({ cashReceived: 4000, onlineReceived: 3000, status: 'PARTIAL' });

      const history = await get(`/payments/${saleId}`).expect(200);
      expect(history.body.map((p: { amount: number }) => p.amount)).toEqual([2000, 3000, 2000]);
    });

    it('rejects payments above the balance, before the sale date, or in the future', async () => {
      const over = await post('/payments', { saleId, amount: 3000.01, paymentMode: 'ONLINE', paymentDate: '2026-10-05' }).expect(400);
      expect(over.body.message).toMatch(/more than the customer's total balance due \(₹3,000\)/);
      await post('/payments', { saleId, amount: 100, paymentMode: 'CASH', paymentDate: '2026-09-30' }).expect(400);
      await post('/payments', { saleId, amount: 100, paymentMode: 'CASH', paymentDate: '2099-01-01' }).expect(400);
      await post('/payments', { saleId, amount: 0, paymentMode: 'CASH' }).expect(400);
      await post('/payments', { saleId, amount: 10.001, paymentMode: 'CASH' }).expect(400);
      await post('/payments', { saleId, amount: 10, paymentMode: 'CHEQUE' }).expect(400);
    });
  });

  describe('sale validation', () => {
    it.each([
      [{ weight: 0 }, /weight/],
      [{ totalAmount: 0 }, /totalAmount/],
      [{ cashReceived: -1 }, /cashReceived/],
      [{ cashReceived: 600, onlineReceived: 500 }, /is more than the customer owes/],
      [{ saleDate: '2099-01-01' }, /future/],
      [{ saleDate: '2026-02-30' }, /YYYY-MM-DD/],
    ])('rejects %p', async (override, message) => {
      const res = await post('/sales', { customerId: shopB, weight: 10, totalAmount: 1000, ...override }).expect(400);
      expect(JSON.stringify(res.body.message)).toMatch(message);
    });

    it('rejects an unknown customer', async () => {
      await post('/sales', { customerId: '0123456789abcdef01234567', weight: 1, totalAmount: 1 }).expect(404);
    });

    it('stores the entered total exactly, with fractional weight and price', async () => {
      const res = await post('/sales', { customerId: shopB, saleDate: '2026-10-02', weight: 12.345, totalAmount: 2468.88 }).expect(201);
      expect(res.body.totalAmount).toBe(2468.88);
      expect(res.body.status).toBe('UNPAID');
      await del(`/sales/${res.body.id}`).expect(200);
    });
  });

  describe('reports separate sales (by sale date) from collections (by payment date)', () => {
    it('daily report on the sale date', async () => {
      const r = (await get('/reports/daily?date=2026-10-01').expect(200)).body;
      expect(r.sales).toMatchObject({ count: 1, totalWeight: 50, totalAmount: 10000 });
      expect(r.collections).toMatchObject({ cash: 2000, online: 3000, total: 5000 });
      expect(r.purchases).toEqual({ count: 0, totalWeight: 0, totalAmount: 0 });
    });

    it('daily report on the later payment date counts the collection, not a sale', async () => {
      const r = (await get('/reports/daily?date=2026-10-04').expect(200)).body;
      expect(r.sales).toMatchObject({ count: 0, totalAmount: 0 });
      expect(r.collections).toMatchObject({ cash: 2000, online: 0, total: 2000 });
    });

    it('weekly / monthly reports with previous-period comparison and series', async () => {
      const week = (await get('/reports/weekly?date=2026-10-01').expect(200)).body;
      expect(week).toMatchObject({ from: '2026-09-28', to: '2026-10-04' });
      expect(week.collections.total).toBe(7000);
      expect(week.series.points).toHaveLength(7);

      const month = (await get('/reports/monthly?date=2026-10-15').expect(200)).body;
      expect(month).toMatchObject({ from: '2026-10-01', to: '2026-10-31' });
      expect(month.sales.totalAmount).toBe(10000);
      expect(month.previous).toMatchObject({ from: '2026-09-01', to: '2026-09-30' });
      expect(month.comparison.totalSales).toBeNull(); // previous month had no sales
      expect(month.series.points.find((p: { label: string }) => p.label === '2026-10-04').cash).toBe(2000);
    });

    it('custom range', async () => {
      const r = (await get('/reports/custom?from=2026-10-01&to=2026-10-03').expect(200)).body;
      expect(r.collections.total).toBe(5000);
      await get('/reports/custom?from=2026-10-03&to=2026-10-01').expect(400);
    });

    it('counts purchases by purchase date, as the cost side of profit', async () => {
      const supplier = (await post('/suppliers', { ownerName: 'Report Farm', outstanding: 0, rate: 100 }).expect(201)).body.id;
      const p = (await post('/purchases', { supplierId: supplier, purchaseDate: '2026-10-01', weight: 52.5, rate: 120 }).expect(201)).body.id;
      const r = (await get('/reports/daily?date=2026-10-01').expect(200)).body;
      expect(r.purchases).toEqual({ count: 1, totalWeight: 52.5, totalAmount: 6300 });
      expect((await get('/reports/daily?date=2026-10-02').expect(200)).body.purchases.count).toBe(0);
      const week = (await get('/reports/weekly?date=2026-10-01').expect(200)).body;
      const day = (label: string) => week.series.points.find((x: { label: string }) => x.label === label);
      expect(day('2026-10-01')).toMatchObject({ sales: 10000, purchases: 6300 });
      expect(day('2026-10-02').purchases).toBe(0);
      await del(`/purchases/${p}`).expect(200);
      await del(`/suppliers/${supplier}`).expect(200);
    });

    it('counts expenses by expense date; they can be edited and deleted', async () => {
      const e = (await post('/expenses', { amount: 450.5, category: 'TRANSPORT', expenseDate: '2026-10-01', notes: 'Truck' }).expect(201)).body;
      expect(e).toMatchObject({ amount: 450.5, category: 'TRANSPORT', expenseDate: '2026-10-01', notes: 'Truck' });
      const week = (await get('/reports/weekly?date=2026-10-01').expect(200)).body;
      expect(week.expenses).toEqual({ count: 1, totalAmount: 450.5 });
      expect(week.series.points.find((x: { label: string }) => x.label === '2026-10-01').expenses).toBe(450.5);

      await patch(`/expenses/${e.id}`, { amount: 500, expenseDate: '2026-10-02' }).expect(200);
      expect((await get(`/expenses/${e.id}`).expect(200)).body).toMatchObject({ amount: 500, category: 'TRANSPORT', expenseDate: '2026-10-02', notes: 'Truck' });
      expect((await get('/reports/daily?date=2026-10-01').expect(200)).body.expenses).toEqual({ count: 0, totalAmount: 0 });
      expect((await get('/expenses?from=2026-10-02&to=2026-10-02').expect(200)).body).toHaveLength(1);
      expect((await get('/expenses?from=2026-10-03&to=2026-10-04').expect(200)).body).toEqual([]);

      await patch(`/expenses/${e.id}`, { expenseDate: '2999-01-01' }).expect(400);
      await post('/expenses', { amount: 0, category: 'FEED' }).expect(400);
      await post('/expenses', { amount: 10, category: 'FUEL' }).expect(400);
      await get('/expenses?from=2026-10-03&to=2026-10-01').expect(400);
      await del(`/expenses/${e.id}`).expect(200);
      await get(`/expenses/${e.id}`).expect(404);
    });

    it('corrects a supplier payment, up to what was owed before it', async () => {
      const s = (await post('/suppliers', { ownerName: 'Edit Farm', outstanding: 1000, rate: 100 }).expect(201)).body.id;
      const other = (await post('/suppliers', { ownerName: 'Other Farm', outstanding: 0, rate: 100 }).expect(201)).body.id;
      const sent = { amount: 400, paymentMode: 'ONLINE', paymentDate: '2026-10-01', transactionReference: 'UPI1', notes: 'keep' };
      const p = (await post(`/suppliers/${s}/payments`, sent).expect(201)).body.id;
      const url = `/suppliers/${s}/payments/${p}`;
      const balance = async () => (await get(`/suppliers/${s}`)).body.stats.balance;

      const fixed = (await patch(url, { amount: 1000, paymentMode: 'CASH', paymentDate: '2026-10-02' }).expect(200)).body;
      expect(fixed).toMatchObject({ id: p, amount: 1000, paymentMode: 'CASH', paymentDate: '2026-10-02', transactionReference: '', notes: 'keep' });
      expect(await balance()).toBe(0);
      await patch(url, { amount: 1000.01, paymentMode: 'CASH' }).expect(400);
      await patch(url, { amount: 1, paymentMode: 'CASH', paymentDate: '2999-01-01' }).expect(400);
      await patch(`/suppliers/${other}/payments/${p}`, { amount: 1, paymentMode: 'CASH' }).expect(404);
      expect(await balance()).toBe(0);

      // Old dues reduced later leave an advance; the payment can still be corrected, but not raised.
      await patch(`/suppliers/${s}`, { outstanding: 300 }).expect(200);
      await patch(url, { amount: 900, paymentMode: 'CASH' }).expect(200);
      expect(await balance()).toBe(-600);
      await patch(url, { amount: 901, paymentMode: 'CASH' }).expect(400);
      await del(`/suppliers/${s}`).expect(200);
      await del(`/suppliers/${other}`).expect(200);
    });

    it('a customer deduction settles old dues and sales but is never money received', async () => {
      const c = (await post('/customers', { ownerName: 'Deduct Shop', outstanding: 100 }).expect(201)).body.id;
      const sale = (await post('/sales', { customerId: c, saleDate: '2026-10-10', weight: 10, totalAmount: 1000, cashReceived: 400 }).expect(201)).body.id;
      const body = { customerId: c, amount: 250.5, paymentMode: 'DEDUCTION', paymentDate: '2026-10-12', transactionReference: 'Short weight' };
      const d = (await post('/payments/allocate', body).expect(201)).body.payments[0].id;

      expect((await get(`/customers/${c}`)).body.stats).toMatchObject({ offlinePayment: 400, deduction: 250.5, outstandingBalance: 449.5, lastPaymentDate: '2026-10-10' });
      expect((await get(`/sales/${sale}`)).body).toMatchObject({ cashReceived: 400, onlineReceived: 0, deduction: 150.5, status: 'PARTIAL' });
      const ledger = (await get(`/customers/${c}/ledger`)).body;
      expect(ledger).toMatchObject({ totalSales: 1000, totalReceived: 400, totalDeductions: 250.5, closingBalance: 449.5 });
      expect(ledger.entries[2]).toMatchObject({ description: 'Deduction (Short weight) for old dues + 1 sale', credit: 250.5, cash: 0, online: 0, deduction: 250.5 });

      const day = (await get('/reports/daily?date=2026-10-12')).body;
      expect(day.collections).toEqual({ count: 0, cash: 0, online: 0, total: 0 });
      expect(day.deductions).toEqual({ customers: 250.5, suppliers: 0 });
      expect(day.series.points[0].deductions).toEqual({ customers: 250.5, suppliers: 0 });
      expect((await get(`/payments?customerId=${c}`)).body.total).toBe(1);
      expect((await get(`/payments/customer/${c}`)).body.total).toBe(1);
      expect((await get(`/payments?customerId=${c}&paymentMode=DEDUCTION`)).body.total).toBe(2); // old dues + the sale, one receipt
      expect((await get('/dashboard/summary?date=2026-10-12')).body.recentPayments.every((p: { paymentMode: string }) => p.paymentMode !== 'DEDUCTION')).toBe(true);

      const edited = (await patch(`/payments/${d}`, { amount: 700, paymentMode: 'DEDUCTION', paymentDate: '2026-10-12' }).expect(200)).body;
      expect((await get(`/customers/${c}`)).body.stats).toMatchObject({ deduction: 700, outstandingBalance: 0 });
      expect((await get(`/sales/${sale}`)).body.status).toBe('PAID');
      await post('/payments/allocate', { ...body, amount: 1 }).expect(400);
      await del(`/payments/${edited.id}`).expect(200);
      expect((await get(`/customers/${c}`)).body.stats).toMatchObject({ deduction: 0, outstandingBalance: 700 });
      await del(`/customers/${c}`).expect(200);
    });

    it('a supplier deduction lowers what is owed but is never money paid', async () => {
      const s = (await post('/suppliers', { ownerName: 'Deduct Farm', outstanding: 1000, rate: 100 }).expect(201)).body.id;
      const pay = (body: object) => post(`/suppliers/${s}/payments`, { paymentDate: '2026-10-12', ...body });
      await pay({ amount: 300, paymentMode: 'CASH' }).expect(201);
      const d = (await pay({ amount: 200, paymentMode: 'DEDUCTION', transactionReference: 'Dead birds' }).expect(201)).body;
      expect(d).toMatchObject({ paymentMode: 'DEDUCTION', transactionReference: 'Dead birds' });
      await pay({ amount: 501, paymentMode: 'DEDUCTION' }).expect(400);

      expect((await get(`/suppliers/${s}`)).body.stats).toMatchObject({ payments: 300, paymentsCount: 1, paid: 300, deduction: 200, balance: 500 });
      const ledger = (await get(`/suppliers/${s}/ledger`)).body;
      expect(ledger).toMatchObject({ totalPaid: 300, totalDeductions: 200, closingBalance: 500 });
      expect(ledger.entries.find((e: { id: string }) => e.id === d.id)).toMatchObject({ description: 'Deduction (Dead birds)', cash: 0, deduction: 200 });
      const week = (await get('/reports/weekly?date=2026-10-12')).body;
      expect(week.deductions).toEqual({ customers: 0, suppliers: 200 });
      expect(week.series.points[0].deductions).toEqual({ customers: 0, suppliers: 200 });
      await del(`/suppliers/${s}`).expect(200);
    });

    it('dashboard summary for a date', async () => {
      const d = (await get('/dashboard/summary?date=2026-10-04').expect(200)).body;
      expect(d.day).toMatchObject({ totalSales: 0, cashReceived: 2000, totalReceived: 2000 });
      expect(d.currentOutstanding).toMatchObject({ amount: 3000, customers: 1 });
      expect(d.recentSales[0].id).toBe(saleId);
    });
  });

  describe('editing a sale recalculates the balance safely', () => {
    it('recalculates when the total price changes', async () => {
      const res = await patch(`/sales/${saleId}`, { weight: 40, totalAmount: 8000 }).expect(200);
      expect(res.body).toMatchObject({ totalAmount: 8000, cashReceived: 4000, onlineReceived: 3000, status: 'PARTIAL' });
    });

    it('refuses a new total below what has already been paid', async () => {
      const res = await patch(`/sales/${saleId}`, { totalAmount: 6000 }).expect(400);
      expect(res.body.message).toMatch(/₹7,000.*₹6,000/);
      expect((await get(`/sales/${saleId}`)).body.totalAmount).toBe(8000);
    });

    it('refuses moving the sale date after an existing collection', async () => {
      await patch(`/sales/${saleId}`, { saleDate: '2026-10-05' }).expect(400);
    });

    it('moves "received at sale" payments with the sale date', async () => {
      const res = await patch(`/sales/${saleId}`, { saleDate: '2026-09-30' }).expect(200);
      const entry = res.body.payments.filter((p: { source: string }) => p.source === 'SALE_ENTRY');
      expect(entry.map((p: { paymentDate: string }) => p.paymentDate)).toEqual(['2026-09-30', '2026-09-30']);
      const later = res.body.payments.find((p: { source: string }) => p.source === 'COLLECTION');
      expect(later.paymentDate).toBe('2026-10-04');
    });

    it('replaces the cash received at sale time without touching later collections', async () => {
      const res = await patch(`/sales/${saleId}`, { cashReceived: 0 }).expect(200);
      expect(res.body).toMatchObject({ totalAmount: 8000, cashReceived: 2000, onlineReceived: 3000, status: 'PARTIAL' });
      expect(res.body.payments).toHaveLength(2);
    });

    it('moves payments when the customer changes', async () => {
      await patch(`/sales/${saleId}`, { customerId: shopB }).expect(200);
      const payments = (await get(`/payments/customer/${shopB}`).expect(200)).body;
      expect(payments.total).toBe(2);
      const a = (await get(`/customers/${shopA}`)).body;
      const b = (await get(`/customers/${shopB}`)).body;
      expect(a.stats.outstandingBalance).toBe(0);
      expect(b.stats).toMatchObject({ salesCount: 1, sales: 8000, total: 8000, offlinePayment: 2000, onlinePayment: 3000, outstandingBalance: 3000 });
      await patch(`/sales/${saleId}`, { customerId: shopA }).expect(200);
    });
  });

  describe('lump-sum payment split across oldest sales first', () => {
    let second: string;

    it('allocates FIFO', async () => {
      second = (await post('/sales', { customerId: shopA, saleDate: '2026-10-10', weight: 10, totalAmount: 1500 }).expect(201)).body.id;
      // shop A owes 3000 (old sale) + 1500 (new sale)
      const res = await post('/payments/allocate', { customerId: shopA, amount: 4000, paymentMode: 'ONLINE', paymentDate: '2026-10-11' }).expect(201);
      expect(res.body.payments.map((p: { amount: number }) => p.amount)).toEqual([3000, 1000]);
      expect((await get(`/sales/${saleId}`)).body.status).toBe('PAID');
      expect((await get(`/sales/${second}`)).body).toSatisfy((s: { totalAmount: number; cashReceived: number; onlineReceived: number }) => s.totalAmount - s.cashReceived - s.onlineReceived === 500);
    });

    it('does not allocate to sales dated after the payment', async () => {
      await post('/payments/allocate', { customerId: shopA, amount: 100, paymentMode: 'CASH', paymentDate: '2026-10-09' }).expect(400);
    });

    it('filters transactions by payment status and search', async () => {
      const paid = (await get('/sales?status=PAID').expect(200)).body;
      expect(paid.items.map((s: { id: string }) => s.id)).toEqual([saleId]);
      const partial = (await get('/sales?status=PARTIAL&search=ravi').expect(200)).body;
      expect(partial.items.map((s: { id: string }) => s.id)).toEqual([second]);
      expect((await get('/sales?search=gupta').expect(200)).body.total).toBe(0);
      expect((await get('/sales?date=2026-10-10').expect(200)).body.total).toBe(1);
      // Amount search matches the sale total, with or without ₹ and commas, alongside other filters.
      expect((await get('/sales?search=1500').expect(200)).body.items.map((s: { id: string }) => s.id)).toEqual([second]);
      expect((await get(`/sales?search=${encodeURIComponent('₹1,500')}&status=PAID`).expect(200)).body.total).toBe(0);
      // Payments: by amount and by customer name.
      expect((await get('/payments?search=1000').expect(200)).body.items.map((p: { amount: number }) => p.amount)).toEqual([1000]);
      expect((await get('/payments?search=ravi').expect(200)).body.total).toBeGreaterThan(0);
      expect((await get('/payments?search=gupta').expect(200)).body.total).toBe(0);
    });

    it('deleting a wrong payment restores the balance', async () => {
      const history = (await get(`/payments/${second}`)).body;
      const res = await del(`/payments/${history[0].id}`).expect(200);
      expect(res.body.sale).toMatchObject({ cashReceived: 0, onlineReceived: 0, status: 'UNPAID' });
    });

    it('deleting a sale removes its payments and updates outstanding', async () => {
      const before = (await get('/dashboard/summary')).body.currentOutstanding.amount;
      const res = await del(`/sales/${second}`).expect(200);
      expect(res.body.paymentsDeleted).toBe(0);
      expect((await get('/dashboard/summary')).body.currentOutstanding.amount).toBe(before - 1500);

      const r = await del(`/sales/${saleId}`).expect(200);
      // Its 3000 part of the lump sum went with the receipt deleted above.
      expect(r.body.paymentsDeleted).toBe(2);
      expect((await get(`/payments/customer/${shopA}`)).body.total).toBe(0);
      await get(`/sales/${saleId}`).expect(404);
    });
  });

  describe('payment received part in cash, part online', () => {
    let c: string;
    let saleId: string;
    const day = '2026-10-12';
    const balance = async () => (await get(`/customers/${c}`).expect(200)).body.stats.outstandingBalance;

    it('spreads a lump sum over the debts with each part in its own mode', async () => {
      c = (await post('/customers', { ownerName: 'Split Shop', outstanding: 1000 }).expect(201)).body.id;
      saleId = (await post('/sales', { customerId: c, saleDate: '2026-10-10', weight: 10, totalAmount: 2000 }).expect(201)).body.id;
      // Sales day totals cover the whole day even when the page holds one of its sales, and follow the filters.
      const extra = (await post('/sales', { customerId: c, saleDate: '2026-10-10', weight: 2.5, totalAmount: 500.5, cashReceived: 500.5 }).expect(201)).body.id;
      const salesDays = async (q: string) => (await get(`/sales?customerId=${c}&${q}`).expect(200)).body.dayTotals;
      expect(await salesDays('limit=1')).toEqual([{ date: '2026-10-10', count: 2, weight: 12.5, totalAmount: 2500.5 }]);
      expect(await salesDays('limit=1&status=UNPAID')).toEqual([{ date: '2026-10-10', count: 1, weight: 10, totalAmount: 2000 }]);
      expect(await salesDays('date=2026-10-11')).toEqual([]);
      await del(`/sales/${extra}`).expect(200);
      const res = await post('/payments/allocate', { customerId: c, amount: 600, onlineAmount: 700.5, paymentMode: 'CASH', transactionReference: 'UPI1', paymentDate: day }).expect(201);
      expect(res.body.totalAllocated).toBe(1300.5);
      expect(res.body.payments.map((p: any) => [p.paymentMode, p.amount, p.saleId, p.transactionReference])).toEqual([
        ['CASH', 600, null, ''],
        ['ONLINE', 400, null, 'UPI1'],
        ['ONLINE', 300.5, saleId, 'UPI1'],
      ]);
      expect(await balance()).toBe(1699.5);
      // Day totals cover the whole day even when the page holds only one of its payments, and follow the filters.
      const dayTotals = async (q: string) => (await get(`/payments?customerId=${c}&${q}`).expect(200)).body.dayTotals;
      expect(await dayTotals('limit=1')).toEqual([{ date: day, cash: 600, online: 700.5 }]);
      expect(await dayTotals('limit=1&paymentMode=CASH')).toEqual([{ date: day, cash: 600, online: 0 }]);
      expect(await dayTotals('date=2026-10-11')).toEqual([]);
      // The parts are separate receipts: deleting the cash one keeps the online one.
      await del(`/payments/${res.body.payments[0].id}`).expect(200);
      expect(await balance()).toBe(2299.5);
    });

    it('refuses a split above the balance without saving either part', async () => {
      await post('/payments/allocate', { customerId: c, amount: 2000, onlineAmount: 299.51, paymentMode: 'CASH', paymentDate: day }).expect(400);
      await post('/payments', { saleId, amount: 2000, onlineAmount: 299.51, paymentMode: 'CASH', paymentDate: day }).expect(400);
      await post('/payments/allocate', { customerId: c, amount: 10, onlineAmount: 10, paymentMode: 'ONLINE', paymentDate: day }).expect(400);
      expect(await balance()).toBe(2299.5);
    });

    it('pays one sale first, then the other dues, even when cash alone clears the sale', async () => {
      // The sale still owes 1699.50 and old dues 600.
      const res = await post('/payments', { saleId, amount: 1800, onlineAmount: 499.5, paymentMode: 'CASH', paymentDate: day }).expect(201);
      expect(res.body.payment).toMatchObject({ paymentMode: 'CASH', amount: 1699.5 });
      expect(res.body.sale.status).toBe('PAID');
      expect(await balance()).toBe(0);
    });
  });

  describe('outstanding', () => {
    it('is paid before sales and counted in the customer totals', async () => {
      const c = (await post('/customers', { ownerName: 'Old Dues', outstanding: 1000 }).expect(201)).body;
      expect(c.stats).toMatchObject({ total: 1000, outstandingBalance: 1000 });
      const s = (await post('/sales', { customerId: c.id, saleDate: '2026-10-12', weight: 10, totalAmount: 1000 }).expect(201)).body.id;

      const res = await post('/payments/allocate', { customerId: c.id, amount: 1500, paymentMode: 'CASH', paymentDate: '2026-10-12' }).expect(201);
      expect(res.body.payments.map((p: { saleId: string | null; amount: number }) => [p.saleId, p.amount])).toEqual([[null, 1000], [s, 500]]);
      await post('/payments/allocate', { customerId: c.id, amount: 500.01, paymentMode: 'CASH', paymentDate: '2026-10-12' }).expect(400);

      const after = (await get(`/customers/${c.id}`)).body;
      expect(after.stats).toMatchObject({ sales: 1000, total: 2000, offlinePayment: 1500, outstandingBalance: 500, lastPaymentDate: '2026-10-12' });
      await patch(`/customers/${c.id}`, { outstanding: 999 }).expect(400);

      // Deleting the old-dues part removes the whole receipt, the sale's 500 too.
      const del1 = await del(`/payments/${res.body.payments[0].id}`).expect(200);
      expect(del1.body.sale).toMatchObject({ id: s, status: 'UNPAID' });
      expect((await get(`/customers/${c.id}`)).body.stats.outstandingBalance).toBe(2000);
      await del(`/sales/${s}`).expect(200);
    });

    it('takes what is paid at a sale as one payment, up to old due + sales - paid', async () => {
      const c = (await post('/customers', { ownerName: 'Pays Extra', outstanding: 300 }).expect(201)).body;
      const old = (await post('/sales', { customerId: c.id, saleDate: '2026-10-12', weight: 1, totalAmount: 200 }).expect(201)).body.id;
      const sale = { customerId: c.id, saleDate: '2026-10-13', weight: 5, totalAmount: 1000 };
      // Owes 300 old due + 200 older sale = 500, so at most 1500 can be paid with this sale.
      const tooMuch = await post('/sales', { ...sale, cashReceived: 1000, onlineReceived: 500.01 }).expect(400);
      expect(tooMuch.body.message).toMatch(/old due ₹500 \+ this sale ₹1,000 = ₹1,500/);

      const res = await post('/sales', { ...sale, cashReceived: 1200, onlineReceived: 100 }).expect(201);
      expect(res.body).toMatchObject({ cashReceived: 1200, onlineReceived: 100, status: 'PAID' });
      expect(res.body.payments.map((p: { amount: number }) => p.amount).sort()).toEqual([100, 1200]);
      expect((await get(`/sales/${old}`)).body.status).toBe('UNPAID');
      const after = (await get(`/customers/${c.id}`)).body;
      // 300 old dues + 1200 sales - 1300 paid
      expect(after.stats).toMatchObject({ outstandingBalance: 200, offlinePayment: 1200, onlinePayment: 100 });
      // Editing: still up to 500 + 1000 in total.
      await patch(`/sales/${res.body.id}`, { cashReceived: 1400.01 }).expect(400);
      await patch(`/sales/${res.body.id}`, { cashReceived: 1150, onlineReceived: 150 }).expect(200);

      await del(`/sales/${res.body.id}`).expect(200);
      expect((await get(`/customers/${c.id}`)).body.stats.outstandingBalance).toBe(500);
      await del(`/sales/${old}`).expect(200);
    });

    it('records money above the sale as one payment, and deletes it as one', async () => {
      const c = (await post('/customers', { ownerName: 'One Receipt', outstanding: 400 }).expect(201)).body;
      // 1000 online on a 600 sale: 600 pays the sale, 400 pays the old dues, all in one payment.
      const sale = (await post('/sales', { customerId: c.id, saleDate: '2026-10-14', weight: 3, totalAmount: 600, onlineReceived: 1000 }).expect(201)).body;
      const parts = (await get(`/payments/customer/${c.id}`)).body.items as { id: string; amount: number }[];
      expect(parts.map((p) => p.amount)).toEqual([1000]);
      expect((await get(`/customers/${c.id}`)).body.stats.outstandingBalance).toBe(0);

      await del(`/payments/${parts[0].id}`).expect(200);
      expect((await get(`/payments/customer/${c.id}`)).body.total).toBe(0);
      expect((await get(`/customers/${c.id}`)).body.stats.outstandingBalance).toBe(1000);
      expect((await get(`/sales/${sale.id}`)).body.status).toBe('UNPAID');
      await del(`/sales/${sale.id}`).expect(200);
    });

    it('edits a payment as one: removed and recorded again the same way', async () => {
      const c = (await post('/customers', { ownerName: 'Edits Payment', outstanding: 500 }).expect(201)).body;
      const s = (await post('/sales', { customerId: c.id, saleDate: '2026-10-15', weight: 4, totalAmount: 1000, cashReceived: 100 }).expect(201)).body;

      // Lump sum: 700 = 500 old dues + 200 of the sale.
      const lump = (await post('/payments/allocate', { customerId: c.id, amount: 700, paymentMode: 'CASH', paymentDate: '2026-10-16' }).expect(201)).body;
      const partId = lump.payments[1].id;
      expect((await get(`/payments/receipt/${partId}`).expect(200)).body).toMatchObject({ amount: 700 });

      const edited = (await patch(`/payments/${partId}`, { amount: 300, paymentMode: 'ONLINE', paymentDate: '2026-10-17', transactionReference: 'UPI9' }).expect(200)).body;
      expect(edited).toMatchObject({ amount: 300, paymentMode: 'ONLINE', paymentDate: '2026-10-17', transactionReference: 'UPI9' });
      // 500 old due + 1000 sale - 100 at sale - 300 = 1100
      expect((await get(`/customers/${c.id}`)).body.stats.outstandingBalance).toBe(1100);
      expect((await get(`/sales/${s.id}`)).body.onlineReceived).toBe(0);

      // A payment against the sale stays on that sale.
      const one = (await post('/payments', { saleId: s.id, amount: 100, paymentMode: 'CASH', paymentDate: '2026-10-18' }).expect(201)).body.payment;
      // Editing records it again, so it comes back with a new id.
      const again = (await patch(`/payments/${one.id}`, { amount: 150, paymentMode: 'CASH', paymentDate: '2026-10-18' }).expect(200)).body;
      expect((await get(`/sales/${s.id}`)).body.cashReceived).toBe(250);

      // Too much, or money received with the sale, is refused and nothing changes.
      await patch(`/payments/${again.id}`, { amount: 5000, paymentMode: 'CASH', paymentDate: '2026-10-18' }).expect(400);
      const atSale = (await get(`/sales/${s.id}`)).body.payments.find((p: { source: string }) => p.source === 'SALE_ENTRY');
      const refused = await patch(`/payments/${atSale.id}`, { amount: 50, paymentMode: 'CASH' }).expect(400);
      expect(refused.body.message).toMatch(/Edit sale/);
      expect((await get(`/customers/${c.id}`)).body.stats.outstandingBalance).toBe(950);
      await del(`/sales/${s.id}`).expect(200);
    });
  });

  describe('a payment never changes the date of the sale it pays', () => {
    it('keeps saleDate for lump-sum and per-sale payments dated later', async () => {
      const shop = (await post('/customers', { ownerName: 'Date check', outstanding: 0 }).expect(201)).body.id;
      const sale = (await post('/sales', { customerId: shop, saleDate: '2026-12-15', weight: 5, totalAmount: 1000 }).expect(201)).body.id;
      await post('/payments/allocate', { customerId: shop, amount: 300, paymentMode: 'CASH', paymentDate: '2026-12-17' }).expect(201);
      await post('/payments', { saleId: sale, amount: 200, paymentMode: 'ONLINE', paymentDate: '2026-12-18' }).expect(201);
      const after = (await get(`/sales/${sale}`).expect(200)).body;
      expect(after.saleDate).toBe('2026-12-15');
      expect((await get('/sales?date=2026-12-15').expect(200)).body.items.map((s: { id: string }) => s.id)).toContain(sale);
    });
  });

  describe('concurrency', () => {
    it.runIf(/replicaSet=/.test(TEST_URI))('parallel payments never overpay a sale', async () => {
      const id = (await post('/sales', { customerId: shopA, saleDate: '2026-10-20', weight: 30, totalAmount: 3000 }).expect(201)).body.id;
      const results = await Promise.all(
        Array.from({ length: 6 }, () => post('/payments', { saleId: id, amount: 1000, paymentMode: 'CASH', paymentDate: '2026-10-20' })),
      );
      expect(results.filter((r) => r.status === 201)).toHaveLength(3);
      expect(results.filter((r) => r.status === 400)).toHaveLength(3);
      const sale = (await get(`/sales/${id}`)).body;
      expect(sale).toMatchObject({ cashReceived: 3000, onlineReceived: 0, status: 'PAID' });
      expect(sale.payments).toHaveLength(3);
      await del(`/sales/${id}`).expect(200);
    });
  });

  describe('a save sent twice (reply lost on a weak network)', () => {
    const keyed = (url: string, key: string, body: object) => post(url, body).set('Idempotency-Key', key);

    it('records every kind of save once and gives back the first result', async () => {
      const c = (await post('/customers', { ownerName: 'Repeat Shop', outstanding: 500 }).expect(201)).body.id;
      const farm = (await post('/suppliers', { ownerName: 'Repeat Farm', outstanding: 900, rate: 100 }).expect(201)).body.id;
      const twice = async (url: string, body: object) => {
        const first = (await keyed(url, url, body).expect(201)).body;
        expect((await keyed(url, url, body).expect(201)).body).toEqual(first);
        return first;
      };
      const pay = { paymentMode: 'CASH', paymentDate: '2026-10-21' };
      const sale = await twice('/sales', { customerId: c, saleDate: '2026-10-20', weight: 10, totalAmount: 1000, cashReceived: 100 });
      await twice('/payments', { saleId: sale.id, amount: 200, ...pay });
      await twice('/payments/allocate', { customerId: c, amount: 300, ...pay });
      await twice('/purchases', { supplierId: farm, weight: 1 });
      await twice(`/suppliers/${farm}/payments`, { amount: 400, ...pay });
      const spent = await twice('/expenses', { amount: 70, category: 'WAGES', expenseDate: '2026-10-21' });
      expect((await get('/expenses?from=2026-10-21&to=2026-10-21')).body).toEqual([spent]);
      await del(`/expenses/${spent.id}`).expect(200);
      // 500 + 1000 - 100 - 200 - 300, and 900 + 100 - 400
      expect((await get(`/customers/${c}`)).body.stats).toMatchObject({ salesCount: 1, outstandingBalance: 900 });
      expect((await get(`/suppliers/${farm}`)).body.stats).toMatchObject({ purchasesCount: 1, paymentsCount: 1, balance: 600 });

      // Changed after the first try: not a repeat, so nothing is recorded and the user is told.
      await keyed('/payments/allocate', '/payments/allocate', { customerId: c, amount: 301, ...pay }).expect(409);
      expect((await get(`/customers/${c}`)).body.stats.outstandingBalance).toBe(900);
      await del(`/customers/${c}`).expect(200);
      await del(`/suppliers/${farm}`).expect(200);
    });

    it('a refused save does not use up its key', async () => {
      const c = (await post('/customers', { ownerName: 'Refused Shop', outstanding: 0 }).expect(201)).body.id;
      const body = { customerId: c, amount: 50, paymentMode: 'CASH' };
      await keyed('/payments/allocate', 'refused', body).expect(400);
      await patch(`/customers/${c}`, { outstanding: 50 }).expect(200);
      await keyed('/payments/allocate', 'refused', body).expect(201);
      await del(`/customers/${c}`).expect(200);
    });

    it.runIf(/replicaSet=/.test(TEST_URI))('copies arriving together are recorded once', async () => {
      const c = (await post('/customers', { ownerName: 'Double Tap', outstanding: 0 }).expect(201)).body.id;
      const body = { customerId: c, weight: 1, totalAmount: 10 };
      const res = await Promise.all(Array.from({ length: 5 }, () => keyed('/sales', 'together', body)));
      expect(res.map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
      expect(new Set(res.map((r) => r.body.id)).size).toBe(1);
      expect((await get(`/customers/${c}`)).body.stats.salesCount).toBe(1);
      await del(`/customers/${c}`).expect(200);
    });
  });

  describe('customer deletion', () => {
    it('deletes a customer together with their sales and payments', async () => {
      const s = (await post('/sales', { customerId: shopB, weight: 1, totalAmount: 10, cashReceived: 4 }).expect(201)).body.id;
      const res = await del(`/customers/${shopB}`).expect(200);
      expect(res.body).toEqual({ deleted: true, salesDeleted: 1, paymentsDeleted: 1 });
      await get(`/customers/${shopB}`).expect(404);
      await get(`/sales/${s}`).expect(404);
      await get(`/payments/${s}`).expect(404);
    });

    it('rejects malformed ids', async () => {
      await get('/customers/not-an-id').expect(400);
    });
  });
});
