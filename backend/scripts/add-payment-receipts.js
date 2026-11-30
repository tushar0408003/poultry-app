/**
 * One-time migration: gives every payment a receiptId.
 *
 * Before receipts, one payment the user entered could be stored as several records (old dues first,
 * then the oldest sales), written within a moment of each other. Records of the same customer, mode
 * and payment date created within WINDOW_MS of the previous one are taken to be one payment and
 * share a receiptId; every other record gets a receipt of its own.
 *
 *   node scripts/add-payment-receipts.js                     # uses MONGODB_URI
 *   node scripts/add-payment-receipts.js mongodb://127.0.0.1:27017/supplier_ledger
 *   node scripts/add-payment-receipts.js --dry-run           # prints the groups, writes nothing
 *
 * Run with the API stopped. Safe to run more than once: only records without a receiptId change.
 */
const { MongoClient, ObjectId } = require('mongoose').mongo;

// shortcut: grouping by creation time can join two real payments entered for the same customer within
// 5 seconds; check the --dry-run output if that could have happened.
const WINDOW_MS = 5000;

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const uri = args.find((a) => !a.startsWith('--')) ?? process.env.MONGODB_URI;

/** Groups payments (sorted by customer, mode, date, createdAt) into receipts. Exported for the test. */
function groupReceipts(payments) {
  const groups = [];
  let current = null;
  for (const p of payments) {
    const sameKey =
      current &&
      String(current.last.customerId) === String(p.customerId) &&
      current.last.paymentMode === p.paymentMode &&
      new Date(current.last.paymentDate).getTime() === new Date(p.paymentDate).getTime() &&
      new Date(p.createdAt).getTime() - new Date(current.last.createdAt).getTime() <= WINDOW_MS;
    if (sameKey) {
      current.items.push(p);
      current.last = p;
    } else {
      current = { items: [p], last: p };
      groups.push(current);
    }
  }
  return groups.map((g) => g.items);
}

async function main() {
  if (!uri) throw new Error('Pass the Mongo URI or set MONGODB_URI');
  const client = await MongoClient.connect(uri);
  try {
    const payments = client.db().collection('payments');
    const todo = await payments
      .find({ $or: [{ receiptId: null }, { receiptId: { $exists: false } }] })
      .sort({ customerId: 1, paymentMode: 1, paymentDate: 1, createdAt: 1, _id: 1 })
      .toArray();

    const groups = groupReceipts(todo);
    const split = groups.filter((g) => g.length > 1);
    console.log(`${todo.length} payment record(s) without a receipt -> ${groups.length} receipt(s), ${split.length} of them split`);
    for (const g of split) {
      const total = g.reduce((s, p) => s + Math.round(p.amount * 100), 0) / 100;
      console.log(`  customer ${g[0].customerId} · ${g[0].paymentMode} · ₹${total} in ${g.length} parts (${g.map((p) => p.amount).join(' + ')})`);
    }
    if (dryRun) return console.log('Dry run: nothing written.');

    const ops = groups.flatMap((g) => {
      const receiptId = new ObjectId();
      return g.map((p) => ({ updateOne: { filter: { _id: p._id }, update: { $set: { receiptId } } } }));
    });
    if (ops.length) await payments.bulkWrite(ops, { ordered: false });
    await payments.createIndex({ receiptId: 1 });
    console.log(`Set receiptId on ${ops.length} record(s)`);
  } finally {
    await client.close();
  }
}

if (require.main === module) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}

module.exports = { groupReceipts, WINDOW_MS };
