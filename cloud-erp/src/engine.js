/* Posting engine: trading documents, stock and the double-entry ledger.
   Every write for one business action (document + lines + stock + journal + links) goes into ONE
   D1 batch, which runs as a single transaction: it all happens or none of it does.
   Rows created inside a batch are found again through their unique `txk` key. */
import {
  HttpError, bad, notFound, str, reqStr, num, date, addDays, nowIso, uid, lineCalc, toPaise, roundQty, today, loadByIds, ratePaise, exclOfGst,
  counterStatements, counterValueSql, own, GST_RATES,
} from './lib.js';
import { requireCan, can, requireCancel, checkBackdate, rulesOf } from './auth.js';
import { lotState, takeOut, putIn, lotStatements, planBatchText, cleanBatch, cleanSerials } from './lots.js';
export { loadByIds };
import { stateCode, isExportParty, CURRENCIES } from './gst.js';
import { checkInvoiceLimit, invoiceCap, invoiceCapError, hasFeature, planOf, upgradeError } from './saas.js';
import { cleanVaada, risk, riskStatements, riskInput } from './vaada.js';
import { numberSpec, fieldsOf, cleanExtra, LAYOUTS } from './custom.js';
import { workflowOf, PAY_MODES } from './dispatch.js';
import { setupOf } from './setup.js';
import { invoicePoints, invoicePointStatements, returnPointStatement, cancelPointStatement, unredeemStatements, LOYALTY_ACCOUNTS, POINTS_RACE } from './loyalty.js';

export const DOC_TYPES = {
  QUOTE: { side: 'sales', prefix: 'QT', label: 'Quotation', from: [] },
  SO: { side: 'sales', prefix: 'SO', label: 'Sales Order', from: ['QUOTE'] },
  DN: { side: 'sales', prefix: 'DN', label: 'Delivery Note', from: ['SO'], stock: 'out' },
  INV: { side: 'sales', prefix: 'INV', label: 'Sales Invoice', from: ['SO', 'DN', 'QUOTE'], stock: 'out', money: true },
  SRET: { side: 'sales', prefix: 'CN', label: 'Sales Return (Credit Note)', from: ['INV'], needsRef: true, stock: 'in', money: true },
  PO: { side: 'purchase', prefix: 'PO', label: 'Purchase Order', from: [] },
  GRN: { side: 'purchase', prefix: 'GRN', label: 'Goods Receipt (GRN)', from: ['PO', 'BILL'], stock: 'in' },   // from a bill: only one booked in transit
  BILL: { side: 'purchase', prefix: 'BILL', label: 'Purchase Bill', from: ['PO', 'GRN'], stock: 'in', money: true },
  PRET: { side: 'purchase', prefix: 'DBN', label: 'Purchase Return (Debit Note)', from: ['BILL'], needsRef: true, stock: 'out', money: true },
  // value notes: rate difference, discount, short/damage claims, with no goods moving
  CNOTE: { side: 'sales', prefix: 'CRN', label: 'Credit Note (rate difference)', from: ['INV'], money: true, note: true },
  DNOTE: { side: 'purchase', prefix: 'DRN', label: 'Debit Note (rate difference)', from: ['BILL'], money: true, note: true },
};
/* Documents that reduce what the party owes / what we owe, and settle the original invoice or bill. */
export const NOTE_TYPES = ['SRET', 'PRET', 'CNOTE', 'DNOTE'];
/* The price a sale starts from: the item's wholesale price for a wholesale customer, or from the item's wholesale quantity up;
   else its sale price. Both are kept before GST. */
/* orderQty / orderMin: the whole order's pieces, and the business's "wholesale from N pieces in one order" (Settings) */
export const listPrice = (item, party, qty, orderQty = 0, orderMin = 0) => (item.wholesale_price > 0 && ((party && party.price_level === 'wholesale') || (item.wholesale_min > 0 && qty >= item.wholesale_min)
    || (orderMin > 0 && orderQty >= orderMin))
  ? item.wholesale_price : item.sale_price);

/* ---------------------------------------------------------------- context */
export const SYS_SQL = `SELECT id, sys FROM accounts WHERE org_id = ? AND sys IS NOT NULL`;
export const sysMap = (rows) => Object.fromEntries(rows.map((r) => [r.sys, r.id]));

/* System accounts a feature needs, made the first time it is used (an older business, or one restored from a
   backup): [[sys, [codes to try], name, type]]. A code already taken by the owner's own account is skipped. */
export async function ensureSysAccounts(ctx, specs) {
  await ctx.db.batch(specs.flatMap(([sys, codes, name, type]) => codes.map((code) => ctx.db.prepare(`INSERT INTO accounts (org_id, code, name, type, sys, is_cash)
    SELECT ?, ?, ?, ?, ?, 0 WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE org_id = ? AND sys = ?) AND NOT EXISTS (SELECT 1 FROM accounts WHERE org_id = ? AND code = ?)`)
    .bind(ctx.org.id, code, name, type, sys, ctx.org.id, sys, ctx.org.id, code))));
  ctx.sys = sysMap((await ctx.db.prepare(SYS_SQL).bind(ctx.org.id).all()).results);
  return ctx.sys;
}
export const TDS_ACCOUNTS = [['tds_payable', ['2300', '2301', '2309'], 'TDS Payable', 'liability'], ['tds_recv', ['1320', '1321', '1329'], 'TDS Receivable (Income Tax)', 'asset']];

export async function cashAccount(db, orgId, id) {
  const a = await db.prepare(`SELECT id, name FROM accounts WHERE id = ? AND org_id = ? AND is_cash = 1`).bind(id, orgId).first();
  if (!a) throw bad('Choose a cash, bank or UPI account to pay from / into.');
  return a;
}

/* ---------------------------------------------------------------- journal */
/* lines: [{ account, party, amount }]  amount > 0 = debit, < 0 = credit. Must balance to zero. */
export function journalStatements(db, ctx, { date: d, narration, refType, refId, refTxk, refTable, lines }) {
  const clean = lines.filter((l) => l.amount && Math.round(l.amount) !== 0).map((l) => ({ ...l, amount: Math.round(l.amount) }));
  const sum = clean.reduce((s, l) => s + l.amount, 0);
  if (sum !== 0) throw new Error(`Unbalanced journal (${sum} paise): ${narration}`);
  if (!clean.length) return [];
  for (const l of clean) if (!l.account) throw new Error('Journal line without an account: ' + narration);
  const txk = uid();
  const refExpr = refTxk ? `(SELECT id FROM ${refTable} WHERE txk = ?)` : '?';
  const out = [db.prepare(`INSERT INTO journals (org_id, date, narration, ref_type, ref_id, created_by, created_at, txk)
                           VALUES (?, ?, ?, ?, ${refExpr}, ?, ?, ?)`)
    .bind(ctx.org.id, d, narration.slice(0, 300), refType, refTxk || refId || null, ctx.user.id, nowIso(), txk)];
  for (const l of clean) {
    // the account and party are looked up again inside this business: an id from another business becomes NULL (no party) or fails the whole batch (no account)
    out.push(db.prepare(`INSERT INTO journal_lines (journal_id, org_id, account_id, party_id, debit, credit, date)
                         VALUES ((SELECT id FROM journals WHERE txk = ?1), ?2, (SELECT id FROM accounts WHERE id = ?3 AND org_id = ?2), (SELECT id FROM parties WHERE id = ?4 AND org_id = ?2), ?5, ?6, ?7)`)
      .bind(txk, ctx.org.id, l.account, l.party || null, l.amount > 0 ? l.amount : 0, l.amount < 0 ? -l.amount : 0, d));
  }
  return out;
}

/* ---------------------------------------------------------------- stock */
/* qty > 0 adds stock (value = total cost in paise), qty < 0 removes it (value = cost taken out, positive). */
export function stockStatements(db, ctx, { item, warehouse, qty, value, date: d, refType, refId, refTxk, refTable, note = '', lots = null, party = null }) {
  const refExpr = refTxk ? `(SELECT id FROM ${refTable} WHERE txk = ?)` : '?';
  const out = [];
  if (qty > 0) {
    out.push(db.prepare(`UPDATE items SET
        avg_cost = CASE WHEN MAX(qty_on_hand, 0) + ? > 0 THEN (MAX(qty_on_hand, 0) * avg_cost + ?) / (MAX(qty_on_hand, 0) + ?) ELSE avg_cost END,
        qty_on_hand = ROUND(qty_on_hand + ?, 3) WHERE id = ? AND org_id = ?`).bind(qty, value, qty, qty, item, ctx.org.id));
  } else {
    const q = -qty;
    out.push(db.prepare(`UPDATE items SET
        avg_cost = CASE WHEN qty_on_hand - ? > 0.0005 THEN MAX(0, (qty_on_hand * avg_cost - ?) / (qty_on_hand - ?)) ELSE avg_cost END,
        qty_on_hand = ROUND(qty_on_hand - ?, 3) WHERE id = ? AND org_id = ?`).bind(q, value, q, q, item, ctx.org.id));
  }
  out.push(db.prepare(`INSERT INTO stock (org_id, item_id, warehouse_id, qty) VALUES (?, ?, ?, ?)
                       ON CONFLICT(item_id, warehouse_id) DO UPDATE SET qty = ROUND(qty + excluded.qty, 3)`)
    .bind(ctx.org.id, item, warehouse, qty));
  out.push(db.prepare(`INSERT INTO stock_moves (org_id, date, item_id, warehouse_id, qty, unit_cost, value, ref_type, ref_id, note)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ${refExpr}, ?)`)
    .bind(ctx.org.id, d, item, warehouse, qty, Math.abs(value / qty), qty > 0 ? value : -value, refType, refTxk || refId || null, note));
  out.push(...lotStatements(db, ctx.org.id, { item, warehouse, plan: lots, date: d, refType, refId, refTxk, refTable, party }));   // bins, batches, serials (src/lots.js)
  return out;
}

export async function available(db, orgId, itemId, warehouseId) {
  const r = await db.prepare(`SELECT qty FROM stock WHERE org_id = ? AND item_id = ? AND warehouse_id = ?`).bind(orgId, itemId, warehouseId).first();
  return r ? r.qty : 0;
}

async function stockIn(db, orgId, warehouseId, itemIds) {
  const rows = await loadByIds(db, `SELECT item_id, qty FROM stock WHERE org_id = ? AND warehouse_id = ? AND item_id IN (?ids)`, [orgId, warehouseId], itemIds);
  return new Map(rows.map((r) => [r.item_id, r.qty]));
}

export async function warehouseOf(ctx, id) {
  const { db, org } = ctx, orgId = org.id;
  // pos = how many older godowns the business has; a godown past the plan's limit (after a plan lapses) takes no new stock
  const pos = `(SELECT COUNT(*) FROM warehouses x WHERE x.org_id = w.org_id AND x.id < w.id) AS pos, EXISTS (SELECT 1 FROM bins b WHERE b.org_id = w.org_id AND b.warehouse_id = w.id) AS has_bins`;
  let w;
  if (id) {
    w = await db.prepare(`SELECT w.id, w.name, ${pos} FROM warehouses w WHERE w.id = ? AND w.org_id = ?`).bind(id, orgId).first();
    if (!w) throw bad('Unknown warehouse.');
  } else {
    w = await db.prepare(`SELECT w.id, w.name, ${pos} FROM warehouses w WHERE w.org_id = ? ORDER BY w.id LIMIT 1`).bind(orgId).first();
    if (!w) throw bad('Create a warehouse first.');
  }
  if (w.pos >= planOf(org).warehouses) throw upgradeError(`${w.name} is over the godown limit of your plan, so it cannot take new stock.`);
  return { id: w.id, name: w.name, hasBins: !!w.has_bins };
}

/* Signed amount: positive -> debit, negative -> credit. */
const D = (account, amount, party) => ({ account, amount, party });
const C = (account, amount, party) => ({ account, amount: -amount, party });

/* approval rules of a business: { po_above: rupees } (0 = no approval needed) */
export function approvalsOf(org) {
  let a = {};
  try { a = JSON.parse(org.approvals || '{}') || {}; } catch (e) { a = {}; }
  return { po_above: Math.max(0, +a.po_above || 0) };
}

export async function approveDoc(ctx, id) {
  const { db } = ctx;
  requireCan(ctx.user, 'settings');
  const doc = await db.prepare(`SELECT id, type, number, status FROM docs WHERE id = ? AND org_id = ?`).bind(id, ctx.org.id).first();
  if (!doc) throw notFound('Document not found.');
  if (doc.status !== 'pending') throw bad(`${doc.number} is not waiting for approval.`);
  await db.batch([db.prepare(`UPDATE docs SET status = 'open', approved_by = ? WHERE id = ? AND status = 'pending'`).bind(ctx.user.id, doc.id),
    auditStatement(ctx, `approve ${doc.type}`, doc.number)]);
}

export function moneyStatus(total, paid) { return paid <= 0 ? 'unpaid' : paid >= total ? 'paid' : 'partial'; }

/* ---------------------------------------------------------------- documents */
/* a bill-first bill: 1 while some of its goods are still to come, 2 once every goods line came or was closed short */
export const TRANSIT_SQL = `UPDATE docs SET transit = CASE WHEN EXISTS (SELECT 1 FROM doc_lines l JOIN items i ON i.id = l.item_id
    WHERE l.doc_id = ?1 AND i.is_service = 0 AND l.recv_qty + l.short_qty < l.qty - 0.0005) THEN 1 ELSE 2 END WHERE id = ?1 AND transit IN (1, 2)`;
/* what each line of such a bill has already handed on (receipts and shortage notes: their cost; write-offs: their value),
   so the last part of a line takes exactly what is left of its value */
export async function creditedOf(db, orgId, billId) {
  const { results } = await db.prepare(`SELECT id, SUM(v) AS v FROM (
      SELECT dl.src_line_id AS id, dl.cost AS v FROM doc_lines dl JOIN docs d ON d.id = dl.doc_id
        WHERE d.org_id = ?1 AND d.ref_id = ?2 AND d.status != 'cancelled' AND d.type IN ('GRN', 'DNOTE')
      UNION ALL SELECT wl.line_id, wl.value FROM write_off_lines wl JOIN write_offs w ON w.id = wl.write_off_id
        WHERE w.org_id = ?1 AND w.bill_id = ?2 AND w.status = 'done') GROUP BY id`).bind(orgId, billId).all();
  return new Map(results.map((r) => [r.id, r.v || 0]));
}
/* the part of a bill line's value (or tax) that `qty` more takes: pro rata, the last part takes what is left */
export const partOf = (line, total, qty, done, already) => (done + qty >= line.qty - 0.0005 ? total - already : Math.round(total * qty / line.qty));
export async function createDoc(ctx, body) {
  const { db } = ctx;
  const type = str(body.type, 10).toUpperCase();
  const T = own(DOC_TYPES, type);
  if (!T) throw bad('Unknown document type.');
  // godown staff (stock right) dispatch: a Delivery Note made from a Sales Order someone else entered
  // (the owner can switch this off per role: Settings → Roles → "Cannot save Delivery Notes")
  const limits = rulesOf(ctx.user);       // what the owner allows this role (Settings → Roles)
  const dispatchOnly = type === 'DN' && body.ref_id && !limits.no_dispatch && can(ctx.user, 'stock') && !can(ctx.user, 'sales');
  if (!dispatchOnly) requireCan(ctx.user, T.side === 'sales' ? 'sales' : 'purchase');
  if (type === 'DN' && limits.must_scan && body.packed_check !== true) throw bad('Scan every item before dispatch: open the Sales Order and use Pack & check.');
  // a sales order beyond what is free to promise (in stock − already on open orders), when the owner chose to stop it
  if (type === 'SO' && workflowOf(ctx.org).stock_check === 'block') {
    const want = new Map();
    for (const l of Array.isArray(body.lines) ? body.lines : []) if (+l.item_id) want.set(+l.item_id, (want.get(+l.item_id) || 0) + (+l.qty || 0) * (+l.uom_factor > 0 && l.uom ? +l.uom_factor : 1));
    if (want.size) {
      const ids = [...want.keys()];
      const [its, rs] = await db.batch([db.prepare(`SELECT id, name, qty_on_hand, is_service FROM items WHERE org_id = ? AND id IN (${ids.map(() => '?').join(',')})`).bind(ctx.org.id, ...ids), reservedStatement(db, ctx.org.id)]);
      const r = new Map(rs.results.map((x) => [x.item_id, x.qty]));
      const short = its.results.filter((i) => !i.is_service && want.get(i.id) > i.qty_on_hand - (r.get(i.id) || 0) + 0.0005);
      if (short.length) throw bad(`Not enough free stock: ${short.map((i) => `${i.name} (free ${Math.max(0, Math.round((i.qty_on_hand - (r.get(i.id) || 0)) * 1000) / 1000)}, asked ${want.get(i.id)})`).join('; ')}. Stock already promised to open orders is not free.`);
    }
  }
  // scan picking for the whole business (Settings → Orders & dispatch): an order's goods leave only through the scan screen
  if (type === 'DN' && body.ref_id && body.packed_check !== true && workflowOf(ctx.org).pick_mode === 'scan')
    throw bad('This business picks by scan: open the order on the Dispatch Desk and use Pick & pack (scan).');
  const cap = type === 'INV' ? invoiceCap(ctx.org) : null;
  if (cap) await checkInvoiceLimit(db, ctx.org);
  const orgId = ctx.org.id;
  const d = date(body.date);
  checkBackdate(ctx.user, d, today(), `a ${T.label.toLowerCase()}`);

  const party = await db.prepare(`SELECT * FROM parties WHERE id = ? AND org_id = ?`).bind(+body.party_id || 0, orgId).first();
  if (!party) throw bad(T.side === 'sales' ? 'Choose a customer.' : 'Choose a supplier.');
  if (T.side === 'sales' && party.kind === 'supplier') throw bad(`${party.name} is a supplier, not a customer.`);
  if (T.side === 'purchase' && party.kind === 'customer') throw bad(`${party.name} is a customer, not a supplier.`);

  // source document (Quote -> SO -> DN -> INV, PO -> GRN -> BILL, INV -> SRET, BILL -> PRET)
  let src = null, srcLines = new Map();
  if (body.ref_id) {
    src = await db.prepare(`SELECT * FROM docs WHERE id = ? AND org_id = ?`).bind(+body.ref_id, orgId).first();
    if (!src) throw bad('Source document not found.');
    if (!T.from.includes(src.type)) throw bad(`A ${T.label} cannot be made from a ${(own(DOC_TYPES, src.type) || {}).label || 'document of that kind'}.`);
    if (src.status === 'cancelled') throw bad('The source document is cancelled.');
    if (src.status === 'pending') throw bad(`${src.number} is waiting for approval by the owner or an admin.`);
    if (src.party_id !== party.id) throw bad('The source document belongs to another party.');
    const { results } = await db.prepare(`SELECT * FROM doc_lines WHERE doc_id = ?`).bind(src.id).all();
    for (const l of results) srcLines.set(l.id, l);
  } else if (T.needsRef) {
    throw bad(`A ${T.label} must be made from the original ${type === 'SRET' ? 'invoice' : 'bill'}.`);
  }
  // bill first, goods later: a bill booked "in transit" moves no stock; GRNs made from it bring the goods in, and a
  // shortage note (a debit note with short: true) closes what will never come. Both use the bill's own value.
  const transit = type === 'BILL' && body.transit && !(src && src.type === 'GRN') ? 1 : 0;
  const fromBill = type === 'GRN' && !!src && src.type === 'BILL';
  const short = type === 'DNOTE' && !!body.short;
  if (fromBill && src.transit !== 1) throw bad(`${src.number} has no goods left to receive.`);
  if (short && (!src || src.transit !== 1)) throw bad('A shortage note is made from a purchase bill whose goods are still on the way.');
  const partyRef = T.side === 'purchase' ? str(body.party_ref, 40) : '';
  if (type === 'BILL' && partyRef) {
    const dup = await db.prepare(`SELECT number FROM docs WHERE org_id = ? AND type = 'BILL' AND party_id = ? AND status != 'cancelled' AND UPPER(party_ref) = UPPER(?) LIMIT 1`)
      .bind(orgId, party.id, partyRef).first();
    if (dup) throw bad(`Bill ${partyRef} of ${party.name} is already entered as ${dup.number}.`);
  }
  const credited = fromBill || short ? await creditedOf(db, orgId, src.id) : new Map();

  const wh = await warehouseOf(ctx, +body.warehouse_id || (src && src.warehouse_id) || 0);
  // export (the customer's state is "Other Country"): IGST paid (WPAY) or zero-rated under LUT / bond (WOPAY, the usual), in a foreign
  // currency at the rupee rate given; a return or credit note keeps its invoice's terms. Rates may be typed in that currency.
  const exp = exportTerms(T, party, body, src);
  // inter-state when the two GST state codes differ (from GSTIN, else state name); falls back to comparing names
  const sc = stateCode(party.state, party.gstin), oc = stateCode(ctx.org.state, ctx.org.gstin);
  const inter = exp ? true : sc && oc ? sc !== oc : !!(party.state && ctx.org.state && party.state.toLowerCase() !== ctx.org.state.toLowerCase());
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (!lines.length) throw bad('Add at least one line.');
  if (lines.length > 200) throw bad('At most 200 lines per document.');

  // stock movement happens here unless an earlier document already moved the goods
  const moves = T.stock && !transit && !(type === 'INV' && src && src.type === 'DN') && !(type === 'BILL' && src && src.type === 'GRN');
  // every item on the document in one query
  const itemCache = new Map((await loadByIds(db, `SELECT * FROM items WHERE org_id = ? AND id IN (?ids)`, [orgId], lines.map((l) => +l.item_id || 0))).map((i) => [i.id, i]));
  const getItem = (id) => itemCache.get(id);

  const L = [];
  const need = new Map();   // item -> qty leaving the warehouse
  // wholesale for the whole order from N pieces (Settings → Business type & menu → New items): pieces of stock items
  const orderMin = +(setupOf(ctx.org).item_defaults.wholesale_order_min || 0);
  const orderPcs = orderMin ? lines.reduce((s, l) => { const it = getItem(+l.item_id || 0); return s + (it && !it.is_service ? Math.max(0, +l.qty || 0) : 0); }, 0) : 0;
  for (const [i, raw] of lines.entries()) {
    const n = i + 1;
    const item = raw.item_id ? await getItem(+raw.item_id) : null;
    if (raw.item_id && !item) throw bad(`Line ${n}: unknown item.`);
    // a second unit (1 Box = 12 Pcs, item.alt_unit / alt_factor): typed in boxes (uom_qty), kept in the item's own unit;
    // the line remembers the box so the bill prints "2 Box (24 Pcs)". A line already in the item's unit keeps its qty.
    const alt = item && item.alt_unit && item.alt_factor > 0 && str(raw.uom, 12).toLowerCase() === item.alt_unit.toLowerCase() ? item : null;
    const inAlt = !!(alt && raw.uom_qty !== undefined && raw.uom_qty !== null && raw.uom_qty !== '');
    const qty = inAlt ? roundQty(num(raw.uom_qty, `Line ${n} quantity`, { min: 0.001, max: 1e9 }) * alt.alt_factor) : roundQty(num(raw.qty, `Line ${n} quantity`, { min: 0.001, max: 1e9 }));
    const list = item && T.side === 'sales' ? listPrice(item, party, qty, orderPcs, orderMin) : 0;
    const fallbackRate = item && !T.note ? (T.side === 'sales' ? list : item.purchase_price) : 0;   // notes: the user types the difference
    let rate = raw.rate === undefined || raw.rate === '' || raw.rate === null ? fallbackRate : ratePaise(num(raw.rate, `Line ${n} rate`, { min: 0 }));
    let disc = num(raw.discount_pct, `Line ${n} discount`, { min: 0, max: 100, def: 0 });
    let gst = num(raw.gst_rate, `Line ${n} GST rate`, { min: 0, max: 100, def: item ? item.gst_rate : 0 });
    // only the rates GST has (or the item's own saved rate, so an older item keeps working): a 7% line would make a wrong return
    if (!GST_RATES.includes(gst) && !(item && gst === item.gst_rate)) throw bad(`Line ${n}: ${gst}% is not a GST rate (${GST_RATES.join(', ')}).`);
    if (exp && exp.export_type === 'WOPAY') gst = 0;                      // zero-rated under LUT / bond
    if (exp && exp.fcRates && raw.rate !== undefined && raw.rate !== '' && raw.rate !== null) rate = ratePaise(num(raw.rate, `Line ${n} rate`, { min: 0 }) * exp.fx);
    // a rate typed with GST in it (MRP billing): the line keeps the rate before GST, so the line total is that price again
    if (!exp && (raw.incl === true || raw.incl === 1) && raw.rate !== undefined && raw.rate !== '' && raw.rate !== null) rate = exclOfGst(rate, gst);
    if (inAlt && raw.rate !== undefined && raw.rate !== '' && raw.rate !== null) rate = Math.round(rate / alt.alt_factor * 1e4) / 1e4;   // a rate per box, kept per piece
    const desc = str(raw.description, 300) || (item ? item.name : '');
    if (!item && !desc) throw bad(`Line ${n}: choose an item or type a description.`);
    // a role with a discount limit: the price after rate cut and discount stays at or above the item's price less that %
    if (limits.max_discount !== null && item && list > 0 && T.side === 'sales' && !T.note && type !== 'SRET') {
      const floor = Math.round(list * (1 - limits.max_discount / 100));
      if (Math.round(rate * (1 - disc / 100)) < floor) throw new HttpError(403, `Line ${n}: the lowest price your role may give for ${item.name} is ₹${(floor / 100).toFixed(2)} (${limits.max_discount}% off ₹${(list / 100).toFixed(2)}).`);
    }
    let srcLine = null, git = 0;
    if (raw.src_line_id) {
      srcLine = srcLines.get(+raw.src_line_id);
      if (!srcLine) throw bad(`Line ${n} does not belong to the source document.`);
      // receiving / closing short counts against what has not come yet; a return from a bill-first bill only against what came
      const left = fromBill || short ? roundQty(srcLine.qty - srcLine.recv_qty - srcLine.short_qty)
        : type === 'PRET' && src.transit ? roundQty(srcLine.recv_qty - srcLine.done_qty) : roundQty(srcLine.qty - srcLine.done_qty);
      if (qty > left + 0.0005) throw bad(`Line ${n}: only ${left} left to ${fromBill ? 'receive' : short ? 'close short' : ['SRET', 'PRET'].includes(type) ? 'return' : 'process'} on ${src.number}.`);
      if (srcLine.item_id !== (item ? item.id : null)) throw bad(`Line ${n}: the item differs from the source line.`);
      if (fromBill || short) {
        if (!item || item.is_service) throw bad(`Line ${n}: only goods are received.`);
        rate = srcLine.rate; disc = srcLine.discount_pct; gst = srcLine.gst_rate;      // at the bill's price
        git = partOf(srcLine, srcLine.taxable, qty, srcLine.recv_qty + srcLine.short_qty, credited.get(srcLine.id) || 0);
        credited.set(srcLine.id, (credited.get(srcLine.id) || 0) + git);
        if (fromBill) srcLine.recv_qty = roundQty(srcLine.recv_qty + qty); else srcLine.short_qty = roundQty(srcLine.short_qty + qty);
      } else srcLine.done_qty = roundQty(srcLine.done_qty + qty);     // two lines from one source line share what is left
    } else if (src && (['SRET', 'PRET'].includes(type) || fromBill || short)) {
      throw bad(`Line ${n}: ${fromBill ? 'goods received' : short ? 'a shortage' : 'returns'} must refer to a line of ${src.number}.`);
    }
    const calc = lineCalc({ qty, rate, discount_pct: disc, gst_rate: gst }, inter);
    const stocked = item && !item.is_service;
    // batch and expiry: typed on the line, else carried from the line it was made from (returns, bill from GRN, invoice from DN)
    const batch = cleanBatch(raw), fromSrc = !batch.no && srcLine && srcLine.batch_no;
    if (fromSrc) { batch.no = srcLine.batch_no.split(',')[0].trim(); batch.expiry = batch.expiry || srcLine.expiry || ''; }
    // serial / IMEI numbers: typed or scanned on the line, else all of those on the line it was made from
    let serials = [], softSerials = false;
    if (stocked && item.track_serial) {
      serials = cleanSerials(raw.serials);
      const fromLine = srcLine && srcLine.serials ? cleanSerials(srcLine.serials) : [];
      if (fromLine.length) for (const x of serials) if (!fromLine.includes(x)) throw bad(`Line ${n}: serial ${x} is not on ${src.number}.`);
      if (!serials.length && fromLine.length) {
        if (Math.abs(fromLine.length - qty) < 0.0005) { serials = fromLine; softSerials = true; }
        else if (type === 'SRET') throw bad(`Line ${n}: type which serial numbers of ${item.name} come back.`);
      }
      if (serials.length && Math.abs(serials.length - qty) > 0.0005) throw bad(`Line ${n}: ${serials.length} serial number(s) typed for a quantity of ${qty}.`);
    }
    const bin = moves && T.stock === 'in' && stocked ? str(raw.bin, 30).toUpperCase() : '';
    L.push({ item, qty, rate, disc, gst, desc, srcLine, calc, stocked, batch, softBatch: !!fromSrc, serials, softSerials, git, bin, uom: alt ? alt.alt_unit : '', uomF: alt ? alt.alt_factor : 0 });
    if (moves && stocked && T.stock === 'out') need.set(item.id, (need.get(item.id) || 0) + qty);
  }

  if (T.note && !L.some((l) => l.calc.taxable > 0)) throw bad('Enter the rate difference (amount per unit) on at least one line.');
  // an item billed at ₹0, mostly one whose sale price was never set: the app asks first (it sends zero_ok: false);
  // a free item stays possible once confirmed. API clients that do not send zero_ok keep working as before.
  if (T.side === 'sales' && !T.note && type !== 'SRET' && Object.prototype.hasOwnProperty.call(body, 'zero_ok') && body.zero_ok !== true) {
    const zero = L.map((l, i) => ({ l, n: i + 1 })).filter(({ l }) => l.item && l.rate <= 0);
    if (zero.length) throw new HttpError(409, `${zero.map(({ l, n }) => `Line ${n}: ${l.item.name}`).join(', ')} ${zero.length === 1 ? 'has' : 'have'} no rate (₹0). Type the rate, or save as a free item.`,
      { zero_rate: zero.map(({ l, n }) => ({ line: n, item_id: l.item.id, name: l.item.name })) });
  }

  // stock must be available for anything leaving the warehouse
  const onHand = await stockIn(db, orgId, wh.id, [...need.keys()]);
  for (const [itemId, q] of need) {
    const have = onHand.get(itemId) || 0;
    if (have + 0.0005 < q) {
      const it = itemCache.get(itemId);
      throw bad(`Not enough stock of ${it.name} in ${wh.name}: ${roundQty(have)} ${it.unit} available, ${roundQty(q)} needed.`);
    }
  }

  // totals with rounding to the rupee for invoices, bills and notes, and for quotations and sales orders, so the customer
  // sees the same total on them as on the invoice they become (₹649, not ₹649.01 for an MRP of ₹649)
  const taxable = L.reduce((s, l) => s + l.calc.taxable, 0);
  const cgst = L.reduce((s, l) => s + l.calc.cgst, 0), sgst = L.reduce((s, l) => s + l.calc.sgst, 0), igst = L.reduce((s, l) => s + l.calc.igst, 0);
  const exact = taxable + cgst + sgst + igst;
  const roundOff = (T.money || type === 'SO' || type === 'QUOTE') && body.round_off !== false && !(exp && exp.currency) ? Math.round(exact / 100) * 100 - exact : 0;   // a foreign-currency bill keeps its exact value
  const total = exact + roundOff;
  const tax = cgst + sgst + igst;

  const sys = ctx.sys;
  const txk = uid();
  const st = [];
  const ref = { refType: type, refTxk: txk, refTable: 'docs' };
  const dueDate = T.money ? (body.due_date ? date(body.due_date, 'Due date') : addDays(d, party.credit_days || 0)) : (body.due_date ? date(body.due_date, 'Due date') : null);
  // a purchase order above the business's limit waits for the owner or an admin (they approve their own straight away)
  const limit = type === 'PO' ? approvalsOf(ctx.org).po_above * 100 : 0;
  const initialStatus = limit > 0 && total > limit && !can(ctx.user, 'settings') ? 'pending' : T.money && ['INV', 'BILL'].includes(type) ? 'unpaid' : 'open';

  const nspec = numberSpec(ctx.org, type, T.prefix, d);
  const extra = cleanExtra(fieldsOf(ctx.org), 'doc', body.extra, T.side);
  st.push(counterStatements(db, orgId, nspec.key));
  // on a capped plan the insert itself checks the monthly count, so parallel requests cannot all slip under the limit
  const docCols = `org_id, type, number, party_id, date, due_date, warehouse_id, ref_id, status, place_of_supply,
        inter_state, taxable, cgst, sgst, igst, round_off, total, paid, notes, created_by, created_at, txk, extra, design, transit, party_ref, short,
        currency, fx_rate, export_type, port_code, sb_no, sb_date, pay_mode`;
  const docVals = `?, ?, ${counterValueSql}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?`;
  // COD or prepaid (src/dispatch.js): said on the order, else the order's, else the business's usual one for a new order
  const payMode = !['SO', 'DN', 'INV'].includes(type) ? '' : PAY_MODES.includes(body.pay_mode) && body.pay_mode ? body.pay_mode
    : src && src.pay_mode ? src.pay_mode : type === 'SO' ? workflowOf(ctx.org).default_pay : '';
  const docArgs = [orgId, type, nspec.fmt, orgId, nspec.key, party.id, d, dueDate, wh.id, src ? src.id : null, initialStatus,
    party.state || ctx.org.state || '', inter ? 1 : 0, taxable, cgst, sgst, igst, roundOff, total,
    str(body.notes, 1000), ctx.user.id, nowIso(), txk, extra, LAYOUTS.includes(body.design) ? body.design : null,
    transit && L.some((l) => l.stocked) ? 1 : 0, partyRef, short ? 1 : 0,
    exp ? exp.currency : '', exp ? exp.fx : 0, exp ? exp.export_type : '', exp ? exp.port_code : '', exp ? exp.sb_no : '', exp ? exp.sb_date : '', payMode];
  st.push(cap
    ? db.prepare(`INSERT INTO docs (${docCols}) SELECT ${docVals} WHERE (SELECT COUNT(*) FROM docs WHERE org_id = ? AND type = 'INV' AND created_at >= ?) < ?`)
      .bind(...docArgs, orgId, cap.since, cap.max)
    : db.prepare(`INSERT INTO docs (${docCols}) VALUES (${docVals})`).bind(...docArgs));
  // the packing confirmation: who packed this delivery note (scanned or confirmed on Pack & check) and when
  if (type === 'DN' && body.packed_check === true) st.push(db.prepare(`UPDATE docs SET packed_by = ?, packed_at = ? WHERE txk = ?`).bind(ctx.user.id, nowIso(), txk));

  // lines + stock + per-line cost; bins and batches: src/lots.js
  const incoming = moves && T.stock === 'in' ? L.flatMap((l) => l.serials) : [];
  const lots = moves && L.some((l) => l.stocked) ? await lotState(db, orgId, wh.id, L.filter((l) => l.stocked).map((l) => l.item), { hasBins: wh.hasBins, have: onHand, incoming }) : null;
  let costOut = 0, costIn = 0, grniClear = 0, variance = 0, serviceCost = 0, transitIn = 0, gitOut = 0;
  for (const l of L) if (l.bin && !lots.bins.has(l.bin)) throw bad(`There is no bin ${l.bin} in ${wh.name}.`);
  for (const l of L) {
    let cost = 0;
    if (l.stocked) {
      if (moves && T.stock === 'out') {
        if (type === 'PRET') cost = l.calc.taxable;                     // goods go back at the billed rate
        else cost = Math.round(l.qty * l.item.avg_cost);
        const plan = takeOut(lots, l.item, l.qty, l.item.track_batch ? l.batch.no : '', l.softBatch, l.serials, l.softSerials);
        if (plan.batches.length) Object.assign(l.batch, (({ batch_no, expiry }) => ({ no: batch_no, expiry }))(planBatchText(plan)));
        l.serials = plan.serials.map((x) => x.serial);
        st.push(...stockStatements(db, ctx, { item: l.item.id, warehouse: wh.id, qty: -l.qty, value: cost, date: d, ...ref, note: l.desc, lots: plan, party: party.id }));
        costOut += cost;
      } else if (moves && T.stock === 'in') {
        if (type === 'SRET') cost = Math.round(l.srcLine.cost * l.qty / l.srcLine.qty);   // back at the cost it left at
        else if (fromBill) cost = l.git;                                                 // out of Goods in Transit at the bill's value
        else cost = l.calc.taxable;
        const plan = putIn(lots, l.item, l.qty, l.item.track_batch ? l.batch : null, l.bin, l.serials);
        st.push(...stockStatements(db, ctx, { item: l.item.id, warehouse: wh.id, qty: l.qty, value: cost, date: d, ...ref, note: l.desc, lots: plan, party: party.id }));
        costIn += cost;
      } else if (type === 'INV' && src && src.type === 'DN') {
        cost = Math.round(l.srcLine.cost * l.qty / l.srcLine.qty);       // COGS was booked by the delivery note
      } else if (type === 'BILL' && src && src.type === 'GRN') {
        const grnValue = Math.round(l.srcLine.cost * l.qty / l.srcLine.qty);
        grniClear += grnValue;
        variance += l.calc.taxable - grnValue;
        cost = l.calc.taxable;
      } else if (transit) {          // billed, still on the way
        cost = l.calc.taxable;
        transitIn += cost;
      } else if (short) {            // never coming: out of Goods in Transit, claimed back from the supplier
        cost = l.git;
        gitOut += cost;
      }
    } else if (l.item && l.item.is_service && T.side === 'purchase' && ['BILL', 'PRET'].includes(type)) {
      serviceCost += l.calc.taxable * (type === 'PRET' ? -1 : 1);
    } else if (!l.item && ['BILL', 'PRET'].includes(type)) {
      serviceCost += l.calc.taxable * (type === 'PRET' ? -1 : 1);   // free-text purchase lines are expenses
    }
    st.push(db.prepare(`INSERT INTO doc_lines (doc_id, item_id, description, qty, rate, discount_pct, gst_rate, taxable, cgst, sgst, igst, total, src_line_id, cost, batch_no, expiry, serials, uom, uom_factor)
                        VALUES ((SELECT id FROM docs WHERE txk = ?), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(txk, l.item ? l.item.id : null, l.desc, l.qty, l.rate, l.disc, l.gst, l.calc.taxable, l.calc.cgst, l.calc.sgst, l.calc.igst, l.calc.total,
        l.srcLine ? l.srcLine.id : null, cost, l.batch.no, l.batch.expiry, l.serials.join(', '), l.uom, l.uomF));
    const col = fromBill ? 'recv_qty' : short ? 'short_qty' : 'done_qty';
    // pieces picked for an order line (src/picking.js) leave the "picked" count once they are on a delivery note or invoice
    if (l.srcLine) st.push(db.prepare(col === 'done_qty' ? `UPDATE doc_lines SET done_qty = ROUND(done_qty + ?1, 3), picked_qty = MAX(0, ROUND(picked_qty - ?1, 3)) WHERE id = ?2`
      : `UPDATE doc_lines SET ${col} = ROUND(${col} + ?1, 3) WHERE id = ?2`).bind(l.qty, l.srcLine.id));
  }
  if (fromBill || short) st.push(db.prepare(TRANSIT_SQL).bind(src.id));

  // purchase price variance: GRN valued stock at the PO rate, the bill may differ
  let varianceAccount = sys.inventory;
  if (variance && L.some((l) => l.stocked)) {
    const it = L.find((l) => l.stocked).item;
    if (it.qty_on_hand > 0.0005) {
      for (const l of L.filter((x) => x.stocked)) {
        const grnValue = Math.round(l.srcLine.cost * l.qty / l.srcLine.qty);
        const v = l.calc.taxable - grnValue;
        if (v) st.push(db.prepare(`UPDATE items SET avg_cost = avg_cost + ? / qty_on_hand WHERE id = ? AND qty_on_hand > 0.0005`).bind(v, l.item.id));
      }
    } else varianceAccount = sys.cogs;
  }

  // ledger postings
  const P = party.id, narr = `${T.label} ${party.name}`;
  let jl = [];
  switch (type) {
    case 'DN': jl = [D(sys.cogs, costOut), C(sys.inventory, costOut)]; break;
    case 'INV':
      jl = [D(sys.ar, total, P), C(sys.sales, taxable), C(sys.gst_output, tax), C(sys.round_off, roundOff)];
      if (moves) jl.push(D(sys.cogs, costOut), C(sys.inventory, costOut));
      break;
    case 'SRET':
      jl = [D(sys.sales, taxable), D(sys.gst_output, tax), D(sys.round_off, roundOff), C(sys.ar, total, P), D(sys.inventory, costIn), C(sys.cogs, costIn)];
      break;
    case 'GRN': jl = [D(sys.inventory, costIn), C(fromBill ? sys.git : sys.grni, costIn)]; break;
    case 'BILL':
      jl = [D(sys.inventory, costIn), D(sys.git, transitIn), D(sys.grni, grniClear), D(varianceAccount, variance), D(sys.misc_exp || sys.cogs, serviceCost),
        D(sys.gst_input, tax), D(sys.round_off, roundOff), C(sys.ap, total, P)];
      break;
    case 'CNOTE':     // reduce the sale: Dr Sales discounts, Dr GST output / Cr Debtors
      jl = [D(sys.sales_adj || sys.sales, taxable), D(sys.gst_output, tax), D(sys.round_off, roundOff), C(sys.ar, total, P)];
      break;
    case 'DNOTE':     // reduce the purchase: Dr Creditors / Cr Purchase rate difference (a shortage: Goods in Transit), Cr GST input
      jl = [D(sys.ap, total, P), C(sys.git, gitOut), C(sys.pur_adj || sys.cogs, taxable - gitOut), C(sys.gst_input, tax), C(sys.round_off, roundOff)];
      break;
    case 'PRET':
      jl = [D(sys.ap, total, P), C(sys.inventory, costOut), C(sys.misc_exp || sys.cogs, -serviceCost), C(sys.gst_input, tax), C(sys.round_off, roundOff)];
      break;
  }
  if (jl.length) st.push(...journalStatements(db, ctx, { date: d, narration: narr, ...ref, lines: jl }));

  // goods receipt made at the gate: link the gate entry and close it
  if (type === 'GRN' && body.gate_entry_id) {
    const ge = await db.prepare(`SELECT * FROM gate_entries WHERE id = ? AND org_id = ? AND kind = 'in'`).bind(+body.gate_entry_id, orgId).first();
    if (!ge) throw bad('Gate entry not found.');
    if (ge.status !== 'open') throw bad(`Gate entry ${ge.number} is already ${ge.status === 'grn_done' ? 'received' : ge.status}.`);
    if (ge.party_id && ge.party_id !== party.id) throw bad(`Gate entry ${ge.number} is for another supplier.`);
    st.push(db.prepare(`UPDATE docs SET gate_entry_id = ? WHERE txk = ?`).bind(ge.id, txk));
    st.push(db.prepare(`UPDATE gate_entries SET status = 'grn_done', grn_id = (SELECT id FROM docs WHERE txk = ?) WHERE id = ? AND status = 'open'`).bind(txk, ge.id));
  }

  // source document progress
  if (src) {
    if (['SO', 'PO', 'DN', 'GRN'].includes(src.type)) {
      st.push(db.prepare(`UPDATE docs SET status = CASE
          WHEN (SELECT COUNT(*) FROM doc_lines WHERE doc_id = ? AND done_qty < qty - 0.0005) = 0 THEN 'closed'
          ELSE 'partial' END WHERE id = ?`).bind(src.id, src.id));
    } else if (src.type === 'QUOTE') {
      st.push(db.prepare(`UPDATE docs SET status = 'converted' WHERE id = ?`).bind(src.id));
    }
  }

  // a credit/debit note settles the original invoice/bill first; anything left is an advance to the party
  if (NOTE_TYPES.includes(type)) {
    const outstanding = src ? Math.max(0, src.total - src.paid) : 0;
    const apply = Math.min(outstanding, total);
    if (apply > 0) {
      st.push(db.prepare(`INSERT INTO payment_allocs (payment_id, doc_id, amount, note_id) VALUES (0, ?, ?, (SELECT id FROM docs WHERE txk = ?))`).bind(src.id, apply, txk));
      st.push(db.prepare(`UPDATE docs SET paid = paid + ?, status = CASE WHEN paid + ? >= total THEN 'paid' ELSE 'partial' END WHERE id = ?`).bind(apply, apply, src.id));
    }
    st.push(db.prepare(`UPDATE docs SET status = 'closed', paid = ? WHERE txk = ?`).bind(total, txk));
  }

  // loyalty points: part of an invoice paid with points (booked like a receipt), points earned on the rest; a return takes back its share
  let paidNow = 0;
  const pts = type === 'INV' ? await invoicePoints(ctx, party, total, body) : null;
  if (pts && pts.value > 0) {
    await ensureSysAccounts(ctx, LOYALTY_ACCOUNTS);
    paidNow = pts.value;
    st.push(...paymentStatements(ctx, { kind: 'receipt', party, account: ctx.sys.loyalty, date: d, amount: pts.value,
      reference: `${pts.use} loyalty points`, allocs: [{ txk, amount: pts.value, total }] }));
  }
  if (pts) st.push(...invoicePointStatements(ctx, party, txk, d, pts));
  if (type === 'SRET') { const r = returnPointStatement(ctx, src, txk, d, total); if (r) st.push(r); }

  // cash sale / cash purchase: settle immediately; a split payment (part cash, part UPI...) is several parts,
  // all in this same write as the bill, so the bill and its money are kept together or not at all
  const parts = ['INV', 'BILL'].includes(type) ? (Array.isArray(body.payments) ? body.payments.slice(0, 5) : body.payment ? [body.payment] : []) : [];
  for (const pay of parts) {
    if (!pay || !(+pay.amount > 0)) continue;
    const acct = await cashAccount(db, orgId, +pay.account_id);
    const amt = Math.min(toPaise(pay.amount), total - paidNow);
    paidNow += amt;
    if (amt > 0) st.push(...paymentStatements(ctx, {
      kind: type === 'INV' ? 'receipt' : 'payment', party, account: acct.id, date: d, amount: amt,
      reference: str(pay.reference, 80), allocs: [{ txk, amount: amt, total }],
    }));
  }

  if (type === 'INV' && limits.no_credit && total - paidNow > 0) {
    throw new HttpError(403, 'Your role makes only bills paid in full: take the whole amount now (cash, UPI or card), or ask the owner to give udhaar.');
  }
  if (type === 'INV') await creditGate(ctx, party, total - paidNow, body, st);
  // the stock was checked above, but two bills saved at the same moment both pass that check: inside the same
  // write, an item taken below zero makes the whole save fail (a NULL in a NOT NULL column), nothing is kept
  if (need.size) st.push(db.prepare(`UPDATE stock SET qty = NULL WHERE org_id = ? AND warehouse_id = ? AND qty < -0.0005 AND item_id IN (${[...need.keys()].map(() => '?').join(',')})`)
    .bind(orgId, wh.id, ...need.keys()));
  st.push(auditStatement(ctx, `create ${type}`, `${party.name} ${total / 100}`));
  try { await db.batch(st); } catch (e) {
    const msg = String(e && e.message);
    if (/NOT NULL constraint failed: stock\.qty/.test(msg)) throw new HttpError(409, 'Not enough stock: another bill was saved at the same moment and used it. Check the stock and save again.');
    if (/UNIQUE constraint failed: docs\.org_id, docs\.type, docs\.number/.test(msg)) throw bad('This document number is already used. Change the next number in Settings > Numbering.');
    if (cap && /NOT NULL constraint failed: doc_lines\.doc_id/.test(msg)) throw invoiceCapError(cap);   // the guarded insert added no row: the cap was reached
    if (POINTS_RACE.test(msg)) throw bad(`${party.name}'s points were just used on another bill. Check the points and save again.`);
    throw e;
  }
  return db.prepare(`SELECT * FROM docs WHERE txk = ?`).bind(txk).first();
}

/* The export terms of a sale to a customer abroad: null for any other sale. */
function exportTerms(T, party, body, src) {
  if (T.side !== 'sales' || !isExportParty(party)) return null;
  if (src && src.export_type) {
    return { export_type: src.export_type, currency: src.currency || '', fx: src.fx_rate || 0, port_code: src.port_code || '', sb_no: src.sb_no || '', sb_date: src.sb_date || '',
      fcRates: !!src.currency && body.rates_in === 'fc' };
  }
  const currency = str(body.currency, 3).toUpperCase();
  if (currency && !CURRENCIES.includes(currency)) throw bad(`${currency} is not a currency this app knows. Use INR, or one of ${CURRENCIES.slice(0, 6).join(', ')}…`);
  const fx = currency ? num(body.fx_rate, `Rupees for 1 ${currency}`, { min: 0.0001, max: 100000 }) : 0;
  return { export_type: body.export_type === 'WPAY' ? 'WPAY' : 'WOPAY', currency, fx: Math.round(fx * 10000) / 10000,
    port_code: str(body.port_code, 10).toUpperCase().replace(/[^A-Z0-9]/g, ''), sb_no: str(body.sb_no, 20).replace(/[^0-9A-Za-z]/g, ''),
    sb_date: body.sb_date ? date(body.sb_date, 'Shipping bill date') : '', fcRates: !!currency && body.rates_in === 'fc' };
}

/* Udhaar check before a credit sale (Vaada Pakka §5.3): old dues, credit limit and broken promises.
   'warn' mode is advisory, so it applies to clients that ask for it (the app sends credit_ok: false first);
   API clients and older app versions that do not know about it keep working as before. 'stop' mode is always
   enforced: only owner/admin may give udhaar then. An allowed override is audited in the invoice's own batch. */
export const CREDIT_STOP_TEXT = 'Is grahak ka udhaar abhi band hai. Owner ya admin se approve karayein.';
async function creditGate(ctx, party, unpaid, body, st) {
  if (unpaid <= 0) return;
  const s = cleanVaada(ctx.org.vaada);
  if (s.credit_check === 'off' || !hasFeature(ctx.org, 'vaada')) return;
  if (s.credit_check === 'warn' && !Object.prototype.hasOwnProperty.call(body, 'credit_ok')) return;
  const t = today();
  const r = risk(riskInput(await ctx.db.batch(riskStatements(ctx.db, ctx.org.id, party.id, t, s.grace)), party, unpaid, t), s);
  if (!r.risky) return;
  const canOverride = s.credit_check === 'warn' || can(ctx.user, 'settings');
  const cw = { name: party.name, text: r.text, reasons: r.reasons, mode: s.credit_check, can_override: canOverride, kept_pct: r.kept_pct };
  if (body.credit_ok !== true) throw new HttpError(409, r.text, { credit_warning: cw });
  if (!canOverride) throw new HttpError(409, CREDIT_STOP_TEXT, { credit_warning: { ...cw, text: CREDIT_STOP_TEXT } });
  st.push(auditStatement(ctx, 'credit override', `${party.name} ₹${unpaid / 100}: ${r.reasons.join(', ')}`));
}

export const auditStatement = (ctx, action, detail = '') =>
  ctx.db.prepare(`INSERT INTO audit (org_id, user_id, at, action, detail) VALUES (?, ?, ?, ?, ?)`)
    .bind(ctx.org.id, ctx.user.id, nowIso(), action, String(detail).slice(0, 300));

/* ---------------------------------------------------------------- payments */
/* allocs: [{ doc_id | txk, amount, total }]  */
/* tds: income tax deducted at source on this payment (paise): kept back from the supplier and owed to the government
   (TDS Payable), or kept back by the customer and claimed in the income-tax return (TDS Receivable). The bill is
   settled in full either way; the money that moves is amount - tds. */
export function paymentStatements(ctx, { kind, party, account, date: d, amount, reference = '', notes = '', allocs = [], tds = 0, tdsSection = '' }) {
  const { db } = ctx, sys = ctx.sys;
  const ptxk = uid();
  const nspec = numberSpec(ctx.org, kind, kind === 'receipt' ? 'RCT' : 'PAY', d);
  const st = [counterStatements(db, ctx.org.id, nspec.key),
    db.prepare(`INSERT INTO payments (org_id, number, kind, party_id, account_id, date, amount, reference, notes, created_by, created_at, txk, tds, tds_section)
                VALUES (?, ${counterValueSql}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(ctx.org.id, nspec.fmt, ctx.org.id, nspec.key, kind, party.id, account, d, amount, reference, notes, ctx.user.id, nowIso(), ptxk, tds, tdsSection)];
  for (const a of allocs) {
    if (!a.amount) continue;
    const docExpr = a.txk ? '(SELECT id FROM docs WHERE txk = ?)' : '?';
    st.push(db.prepare(`INSERT INTO payment_allocs (payment_id, doc_id, amount) VALUES ((SELECT id FROM payments WHERE txk = ?), ${docExpr}, ?)`)
      .bind(ptxk, a.txk || a.doc_id, a.amount));
    st.push(db.prepare(`UPDATE docs SET paid = paid + ?, status = CASE WHEN paid + ? >= total THEN 'paid' WHEN paid + ? > 0 THEN 'partial' ELSE status END
                        WHERE ${a.txk ? 'txk' : 'id'} = ?`).bind(a.amount, a.amount, a.amount, a.txk || a.doc_id));
  }
  // the balances were read before this write: two payments saved at the same moment could both settle the same bill.
  // Inside the write, a bill left paid beyond its total makes the whole save fail (SETTLE_RACE), nothing is kept
  const settled = allocs.filter((a) => a.amount && !a.txk).map((a) => a.doc_id);
  if (settled.length) st.push(db.prepare(`UPDATE docs SET total = NULL WHERE org_id = ? AND paid > total AND id IN (${settled.map(() => '?').join(',')})`).bind(ctx.org.id, ...settled));
  const lines = kind === 'receipt'
    ? [D(account, amount - tds), D(sys.tds_recv, tds), C(sys.ar, amount, party.id)]
    : [D(sys.ap, amount, party.id), C(account, amount - tds), C(sys.tds_payable, tds)];
  st.push(...journalStatements(db, ctx, { date: d, narration: `${kind === 'receipt' ? 'Receipt from' : 'Payment to'} ${party.name}`,
    refType: kind, refTxk: ptxk, refTable: 'payments', lines }));
  return st;
}

/* stock promised to open sales orders and not sent yet (a sales order moves no stock; the delivery note does) */
export const reservedStatement = (db, orgId, itemId = 0) => db.prepare(`SELECT l.item_id, ROUND(SUM(MAX(0, l.qty - l.done_qty)), 3) AS qty FROM doc_lines l JOIN docs d ON d.id = l.doc_id
    WHERE d.org_id = ? AND d.type = 'SO' AND d.status IN ('open', 'partial') AND l.item_id IS NOT NULL${itemId ? ' AND l.item_id = ?' : ''} GROUP BY l.item_id`).bind(...(itemId ? [orgId, itemId] : [orgId]));
export const withReserved = (o, r) => ({ ...o, reserved: r || 0, available: Math.round(((o.qty_on_hand || 0) - (r || 0)) * 1000) / 1000 });
export const SETTLE_RACE = /NOT NULL constraint failed: docs\.total/;
/* put first in a write that must happen once: when the SELECT finds it already done (two taps, two people at the same
   moment), the write fails as a whole and nothing in it is kept; the person sees ONCE_TEXT (src/worker.js) */
export const onceGuard = (db, sql, ...binds) => db.prepare(`INSERT INTO once_guard (k) SELECT NULL WHERE EXISTS (${sql})`).bind(...binds);
export const ONCE_RACE = /NOT NULL constraint failed: once_guard\.k/;
export async function createPayment(ctx, body) {
  const { db } = ctx;
  const kind = body.kind === 'payment' ? 'payment' : 'receipt';
  // the built-in salesperson role may record what a customer paid them (the customer gets a WhatsApp receipt naming
  // them at once); paying out, and custom roles without Finance, stay as they were
  if (!(kind === 'receipt' && ctx.user.role === 'sales')) requireCan(ctx.user, 'finance');
  const party = await db.prepare(`SELECT * FROM parties WHERE id = ? AND org_id = ?`).bind(+body.party_id || 0, ctx.org.id).first();
  if (!party) throw bad('Choose a party.');
  const acct = await cashAccount(db, ctx.org.id, +body.account_id);
  const amount = toPaise(num(body.amount, 'Amount', { min: 0.01 }));
  const d = date(body.date);
  checkBackdate(ctx.user, d, today(), `a ${kind}`);
  // TDS: the rate (%) on the amount settled; a payment names the section (194C, 194J ...) for the TDS return
  const tdsRate = num(body.tds_rate, 'TDS rate', { min: 0, max: 30, def: 0 });
  const tds = tdsRate ? Math.round(amount * tdsRate / 100) : 0, tdsSection = tds ? str(body.tds_section, 12).toUpperCase() : '';
  if (tds && kind === 'payment' && !/^19[0-9A-Z-]{1,6}$/.test(tdsSection)) throw bad('Choose the TDS section (e.g. 194C).');
  if (tds) await ensureSysAccounts(ctx, TDS_ACCOUNTS);
  const docType = kind === 'receipt' ? 'INV' : 'BILL';
  const auto = !(Array.isArray(body.allocations) && body.allocations.length);
  // a payment spread over the oldest bills by itself is worked out again once if another payment settled one of them meanwhile
  for (let attempt = 0; ; attempt++) {
    const { results: open } = await db.prepare(`SELECT id, number, total, paid, due_date FROM docs
        WHERE org_id = ? AND party_id = ? AND type = ? AND status IN ('unpaid', 'partial') ORDER BY due_date, id`).bind(ctx.org.id, party.id, docType).all();
    let allocs = [];
    if (Array.isArray(body.allocations) && body.allocations.length) {
      let sum = 0;
      for (const a of body.allocations) {
        const doc = open.find((o) => o.id === +a.doc_id);
        if (!doc) throw bad('An allocation points to a document that is not open for this party.');
        const amt = toPaise(num(a.amount, 'Allocation', { min: 0 }));
        if (amt > doc.total - doc.paid) throw bad(`Allocation to ${doc.number} is more than its balance.`);
        sum += amt;
        allocs.push({ doc_id: doc.id, amount: amt });
      }
      if (sum > amount) throw bad('Allocations add up to more than the amount.');
    } else {
      let left = amount;                      // oldest due first
      for (const o of open) {
        if (left <= 0) break;
        const a = Math.min(left, o.total - o.paid);
        if (a > 0) { allocs.push({ doc_id: o.id, amount: a }); left -= a; }
      }
    }
    const st = paymentStatements(ctx, { kind, party, account: acct.id, date: d, amount, reference: str(body.reference, 80), notes: str(body.notes, 300), allocs, tds, tdsSection });
    st.push(auditStatement(ctx, `create ${kind}`, `${party.name} ${amount / 100}${tds ? ` (TDS ${tdsSection || tdsRate + '%'} ${tds / 100})` : ''}`));
    try { await db.batch(st); } catch (e) {
      if (!SETTLE_RACE.test(String(e && e.message))) throw e;
      if (auto && !attempt) continue;
      throw new HttpError(409, 'Another payment was saved against this bill at the same moment. Check its balance and save again.');
    }
    return db.prepare(`SELECT * FROM payments WHERE org_id = ? AND kind = ? ORDER BY id DESC LIMIT 1`).bind(ctx.org.id, kind).first();
  }
}

/* Statements that put back every stock movement of a document or production run (refType, refId) exactly: goods,
   bins, the very same batches and serials. Refuses when goods it brought in have already gone out. */
export async function reverseStock(ctx, { refType, refId, date: d, label }) {
  const { db } = ctx, st = [];
  const { results: moves } = await db.prepare(`SELECT m.*, i.name, i.unit, i.location, i.is_service, i.track_batch, i.track_serial,
      EXISTS (SELECT 1 FROM bins b WHERE b.org_id = m.org_id AND b.warehouse_id = m.warehouse_id) AS has_bins
      FROM stock_moves m JOIN items i ON i.id = m.item_id WHERE m.org_id = ? AND m.ref_type = ? AND m.ref_id = ?`).bind(ctx.org.id, refType, refId).all();
  const haveBy = new Map();
  for (const w of new Set(moves.filter((m) => m.qty > 0).map((m) => m.warehouse_id))) {
    for (const [item, q] of await stockIn(db, ctx.org.id, w, moves.filter((m) => m.warehouse_id === w).map((m) => m.item_id))) haveBy.set(w + ':' + item, q);
  }
  // batches: every batch movement of this document is undone exactly; bins: as for any goods in or out
  const bms = moves.some((m) => m.track_batch) ? (await db.prepare(`SELECT bm.item_id, bm.warehouse_id, bm.qty, b.batch_no, b.expiry, b.mfg, b.qty AS left_qty FROM batch_moves bm
      JOIN batches b ON b.id = bm.batch_id WHERE bm.org_id = ? AND bm.ref_type = ? AND bm.ref_id = ?`).bind(ctx.org.id, refType, refId).all()).results : [];
  for (const b of bms) if (b.qty > 0 && b.left_qty + 0.0005 < b.qty) throw bad(`Cannot cancel: batch ${b.batch_no} received by ${label} has already been used.`);
  // serials: those received go void (they must still be in stock there), those sold come back in
  const sms = moves.some((m) => m.track_serial) ? (await db.prepare(`SELECT sm.item_id, sm.warehouse_id, sm.dir, s.serial, s.status, s.warehouse_id AS now_wh FROM serial_moves sm
      JOIN serials s ON s.id = sm.serial_id WHERE sm.org_id = ? AND sm.ref_type = ? AND sm.ref_id = ?`).bind(ctx.org.id, refType, refId).all()).results : [];
  for (const x of sms) {
    if (x.dir > 0 && (x.status !== 'in' || x.now_wh !== x.warehouse_id)) throw bad(`Cannot cancel: serial ${x.serial} received by ${label} has already gone out.`);
    if (x.dir < 0 && x.status === 'in') throw bad(`Cannot cancel: serial ${x.serial} is back in stock already.`);
  }
  const lotOf = new Map();
  for (const w of new Set(moves.map((m) => m.warehouse_id))) {
    const here = moves.filter((m) => m.warehouse_id === w);
    const items = [...new Map(here.map((m) => [m.item_id, { id: m.item_id, name: m.name, unit: m.unit, location: m.location, is_service: m.is_service, track_batch: 0 }])).values()];
    lotOf.set(w, await lotState(db, ctx.org.id, w, items, { hasBins: !!here[0].has_bins }));    // bins only here; batches come from batch_moves
  }
  const batchesDone = new Set();
  for (const m of moves) {
    if (m.qty > 0) {
      const have = haveBy.get(m.warehouse_id + ':' + m.item_id) || 0;
      if (have + 0.0005 < m.qty) throw bad(`Cannot cancel: the goods received by ${label} have already been used.`);
    }
    const S = lotOf.get(m.warehouse_id), it = S.item.get(m.item_id);
    const plan = m.qty > 0 ? takeOut(S, it, m.qty) : putIn(S, it, -m.qty);
    const key = m.warehouse_id + ':' + m.item_id;
    if (!batchesDone.has(key)) {
      batchesDone.add(key);
      plan.batches = bms.filter((b) => b.item_id === m.item_id && b.warehouse_id === m.warehouse_id).map((b) => ({ no: b.batch_no, expiry: b.expiry, mfg: b.mfg, qty: -b.qty }));
      plan.serials = sms.filter((x) => x.item_id === m.item_id && x.warehouse_id === m.warehouse_id).map((x) => ({ serial: x.serial, dir: -x.dir, void: x.dir > 0 }));
    }
    st.push(...stockStatements(db, ctx, { item: m.item_id, warehouse: m.warehouse_id, qty: -m.qty, value: Math.abs(m.value),
      date: d, refType: refType + '-X', refId, note: 'Cancelled ' + label, lots: plan }));
  }
  return st;
}

/* ---------------------------------------------------------------- cancellation */
/* Reverses a document's journal and stock exactly, and undoes its effect on the source document. */
/* opts.dispatch: a parcel the courier brought back (RTO, src/dispatch.js), for a Delivery Note or its Sales Order;
   the Dispatch Desk checked the user may work on orders */
export async function cancelDoc(ctx, id, opts = {}) {
  const { db } = ctx;
  const doc = await db.prepare(`SELECT * FROM docs WHERE id = ? AND org_id = ?`).bind(id, ctx.org.id).first();
  if (!doc) throw notFound('Document not found.');
  if (!(opts.dispatch && ['DN', 'SO'].includes(doc.type))) {
    requireCan(ctx.user, DOC_TYPES[doc.type].side === 'sales' ? 'sales' : 'purchase');
    requireCancel(ctx.user);
  }
  if (doc.status === 'cancelled') throw bad('Already cancelled.');
  const child = await db.prepare(`SELECT number FROM docs WHERE ref_id = ?1 AND org_id = ?2 AND status != 'cancelled'
      UNION ALL SELECT number FROM write_offs WHERE bill_id = ?1 AND org_id = ?2 AND status = 'done' LIMIT 1`).bind(doc.id, ctx.org.id).first();
  if (child) throw bad(`Cancel ${child.number} first: it was made from this document.`);
  // points used on the bill are part of it: their receipt is voided with it; any other payment must be voided first
  const { results: pays } = await db.prepare(`SELECT p.*, a.sys FROM payment_allocs pa JOIN payments p ON p.id = pa.payment_id LEFT JOIN accounts a ON a.id = p.account_id
      WHERE pa.doc_id = ? AND pa.payment_id > 0`).bind(doc.id).all();
  if (pays.some((p) => p.sys !== 'loyalty')) throw bad('Void the payments against this document first.');

  const st = [onceGuard(db, `SELECT 1 FROM docs WHERE id = ? AND status = 'cancelled'`, doc.id),
    ...await reverseStock(ctx, { refType: doc.type, refId: doc.id, date: doc.date, label: doc.number })];
  for (const p of pays) st.push(...await voidStatements(ctx, p));
  st.push(cancelPointStatement(ctx, doc));
  const { results: jls } = await db.prepare(`SELECT jl.* FROM journal_lines jl JOIN journals j ON j.id = jl.journal_id
      WHERE j.org_id = ? AND j.ref_type = ? AND j.ref_id = ?`).bind(ctx.org.id, doc.type, doc.id).all();
  if (jls.length) {
    st.push(...journalStatements(db, ctx, { date: doc.date, narration: 'Cancelled ' + doc.number, refType: doc.type + '-X', refId: doc.id,
      lines: jls.map((l) => ({ account: l.account_id, party: l.party_id, amount: l.credit - l.debit })) }));
  }
  const { results: lines } = await db.prepare(`SELECT * FROM doc_lines WHERE doc_id = ?`).bind(doc.id).all();
  // a receipt or shortage note against a bill-first bill gives back what it took from "still to come"
  const parent = doc.ref_id ? await db.prepare(`SELECT id, type, transit FROM docs WHERE id = ?`).bind(doc.ref_id).first() : null;
  const viaTransit = !!(parent && parent.type === 'BILL' && parent.transit && (doc.type === 'GRN' || doc.short));
  const col = viaTransit ? (doc.type === 'GRN' ? 'recv_qty' : 'short_qty') : 'done_qty';
  for (const l of lines) if (l.src_line_id) st.push(db.prepare(`UPDATE doc_lines SET ${col} = MAX(0, ROUND(${col} - ?, 3)) WHERE id = ?`).bind(l.qty, l.src_line_id));
  if (viaTransit) st.push(db.prepare(TRANSIT_SQL).bind(parent.id));
  if (doc.ref_id) {
    st.push(db.prepare(`UPDATE docs SET status = CASE
        WHEN type IN ('SO','PO','DN','GRN') THEN CASE WHEN (SELECT COALESCE(SUM(done_qty), 0) FROM doc_lines WHERE doc_id = ?) > 0.0005 THEN 'partial' ELSE 'open' END
        WHEN type = 'QUOTE' THEN 'open' ELSE status END WHERE id = ?`).bind(doc.ref_id, doc.ref_id));
  }
  // credit/debit note: take back what it settled on the original invoice/bill
  const { results: na } = await db.prepare(`SELECT * FROM payment_allocs WHERE note_id = ?`).bind(doc.id).all();
  for (const a of na) {
    st.push(db.prepare(`UPDATE docs SET paid = paid - ?, status = CASE WHEN paid - ? <= 0 THEN 'unpaid' WHEN paid - ? < total THEN 'partial' ELSE status END WHERE id = ?`)
      .bind(a.amount, a.amount, a.amount, a.doc_id));
  }
  if (na.length) st.push(db.prepare(`DELETE FROM payment_allocs WHERE note_id = ?`).bind(doc.id));
  if (doc.gate_entry_id) st.push(db.prepare(`UPDATE gate_entries SET status = 'open', grn_id = NULL WHERE id = ? AND grn_id = ?`).bind(doc.gate_entry_id, doc.id));
  st.push(db.prepare(`UPDATE docs SET status = 'cancelled' WHERE id = ?`).bind(doc.id));
  st.push(auditStatement(ctx, `cancel ${doc.type}`, doc.number));
  await db.batch(st);
}

export async function voidPayment(ctx, id) {
  const { db } = ctx;
  requireCan(ctx.user, 'finance');
  requireCancel(ctx.user);
  const p = await db.prepare(`SELECT p.*, a.sys FROM payments p LEFT JOIN accounts a ON a.id = p.account_id WHERE p.id = ? AND p.org_id = ?`).bind(id, ctx.org.id).first();
  if (!p) throw notFound('Payment not found.');
  if (p.notes && p.notes.startsWith('[void]')) throw bad('Already void.');
  await db.batch([onceGuard(db, `SELECT 1 FROM payments WHERE id = ? AND notes LIKE '[void]%'`, p.id), ...await voidStatements(ctx, p)]);
}

/* everything that voids one payment or receipt; points used on a bill come back to the customer */
async function voidStatements(ctx, p) {
  const { db } = ctx;
  const st = [];
  const { results: allocs } = await db.prepare(`SELECT * FROM payment_allocs WHERE payment_id = ?`).bind(p.id).all();
  for (const a of allocs) {
    st.push(db.prepare(`UPDATE docs SET paid = paid - ?, status = CASE WHEN paid - ? <= 0 THEN 'unpaid' WHEN paid - ? < total THEN 'partial' ELSE status END WHERE id = ?`)
      .bind(a.amount, a.amount, a.amount, a.doc_id));
  }
  st.push(db.prepare(`DELETE FROM payment_allocs WHERE payment_id = ?`).bind(p.id));
  const { results: jls } = await db.prepare(`SELECT jl.* FROM journal_lines jl JOIN journals j ON j.id = jl.journal_id
      WHERE j.org_id = ? AND j.ref_type = ? AND j.ref_id = ?`).bind(ctx.org.id, p.kind, p.id).all();
  st.push(...journalStatements(db, ctx, { date: p.date, narration: 'Void ' + p.number, refType: p.kind + '-X', refId: p.id,
    lines: jls.map((l) => ({ account: l.account_id, party: l.party_id, amount: l.credit - l.debit })) }));
  st.push(db.prepare(`UPDATE payments SET notes = '[void] ' || notes WHERE id = ?`).bind(p.id));
  if (p.sys === 'loyalty') st.push(...unredeemStatements(ctx, allocs));
  st.push(auditStatement(ctx, `void ${p.kind}`, p.number));
  return st;
}

/* ---------------------------------------------------------------- inventory operations */
export async function stockAdjust(ctx, body) {
  const { db } = ctx;
  requireCan(ctx.user, 'stock');
  const item = await db.prepare(`SELECT * FROM items WHERE id = ? AND org_id = ?`).bind(+body.item_id || 0, ctx.org.id).first();
  if (!item || item.is_service) throw bad('Choose a stocked item.');
  const wh = await warehouseOf(ctx, +body.warehouse_id || 0);
  const qty = roundQty(num(body.qty, 'Quantity', { min: -1e9, max: 1e9 }));
  if (!qty) throw bad('Quantity cannot be zero.');
  const d = date(body.date);
  const opening = body.reason === 'opening';
  const reason = opening ? 'Opening stock' : reqStr(body.reason, 'Reason', 80);
  const st = [];
  let value;
  if (qty > 0) {
    value = body.rate !== undefined && body.rate !== '' ? Math.round(qty * toPaise(num(body.rate, 'Rate', { min: 0 }))) : Math.round(qty * (item.avg_cost || item.purchase_price));
  } else {
    const have = await available(db, ctx.org.id, item.id, wh.id);
    if (have + 0.0005 < -qty) throw bad(`Only ${roundQty(have)} ${item.unit} of ${item.name} in ${wh.name}.`);
    value = Math.round(-qty * item.avg_cost);
  }
  const ref = { refType: opening ? 'OPEN' : 'ADJ', refId: null };
  const serials = item.track_serial ? cleanSerials(body.serials) : [];
  if (serials.length && Math.abs(serials.length - Math.abs(qty)) > 0.0005) throw bad(`${serials.length} serial number(s) typed for a quantity of ${Math.abs(qty)}.`);
  const S = await lotState(db, ctx.org.id, wh.id, [item], { incoming: qty > 0 ? serials : [] }), batch = cleanBatch(body);
  const plan = qty > 0 ? putIn(S, item, qty, item.track_batch ? batch : null, str(body.bin, 30).toUpperCase(), serials) : takeOut(S, item, -qty, item.track_batch ? batch.no : '', false, serials);
  for (const x of qty < 0 ? plan.serials : []) x.void = true;     // written off, not sold
  st.push(...stockStatements(db, ctx, { item: item.id, warehouse: wh.id, qty, value, date: d, ...ref, note: reason + (batch.no && item.track_batch ? ` (batch ${batch.no})` : ''), lots: plan }));
  const other = opening ? ctx.sys.opening : ctx.sys.stock_adj;
  st.push(...journalStatements(db, ctx, { date: d, narration: `${reason}: ${item.name} ${qty > 0 ? '+' : ''}${qty} ${item.unit}`, ...ref,
    lines: qty > 0 ? [D(ctx.sys.inventory, value), C(other, value)] : [D(other, value), C(ctx.sys.inventory, value)] }));
  st.push(auditStatement(ctx, 'stock adjust', `${item.name} ${qty}`));
  await db.batch(st);
  return { item_id: item.id, qty, value: value / 100 };
}

/* Opening stock of many new items at once (spreadsheet import): their stock rows and one journal for all of them.
   list: [{ item, qty, value }], value = total cost in paise. Returns statements for the caller's batch. */
export async function openingStockStatements(ctx, wh, list, d) {
  const { db } = ctx;
  if (!list.length) return [];
  const S = await lotState(db, ctx.org.id, wh.id, list.map((x) => x.item));
  const st = [];
  let total = 0;
  for (const { item, qty, value } of list) {
    st.push(...stockStatements(db, ctx, { item: item.id, warehouse: wh.id, qty, value, date: d, refType: 'OPEN', refId: null, note: 'Opening stock (imported)', lots: putIn(S, item, qty) }));
    total += value;
  }
  st.push(...journalStatements(db, ctx, { date: d, narration: `Opening stock: ${list.length} item(s) imported into ${wh.name}`, refType: 'OPEN', refId: null,
    lines: [D(ctx.sys.inventory, total), C(ctx.sys.opening, total)] }));
  return st;
}
/* Opening balance of a party as statements (amount in paise: > 0 they owe us, < 0 we owe them) */
export function partyOpeningStatements(ctx, p, amt, d) {
  const lines = amt > 0 ? [D(ctx.sys.ar, amt, p.id), C(ctx.sys.opening, amt)] : [D(ctx.sys.opening, -amt), C(ctx.sys.ap, -amt, p.id)];
  return journalStatements(ctx.db, ctx, { date: d, narration: `Opening balance ${p.name}`, refType: 'OPEN', refId: null, lines });
}

/* Physical stock count (cycle count): the counted quantity of many items in one godown, posted as one
   set of adjustments and one journal, so the books follow the shelf. Lines: [{ item_id, counted }]. */
export async function stockCount(ctx, body) {
  const { db } = ctx;
  requireCan(ctx.user, 'stock');
  const wh = await warehouseOf(ctx, +body.warehouse_id || 0);
  const lines = (Array.isArray(body.lines) ? body.lines : []).filter((l) => l && l.counted !== '' && l.counted !== null && l.counted !== undefined);
  if (!lines.length) throw bad('Enter the counted quantity for at least one item.');
  if (lines.length > 300) throw bad('Count at most 300 items at a time.');
  const d = date(body.date);
  const items = new Map((await loadByIds(db, `SELECT * FROM items WHERE org_id = ? AND is_service = 0 AND id IN (?ids)`, [ctx.org.id], lines.map((l) => +l.item_id))).map((i) => [i.id, i]));
  const have = await stockIn(db, ctx.org.id, wh.id, [...items.keys()]);
  const S = await lotState(db, ctx.org.id, wh.id, [...items.values()]);
  const st = [], diffs = [];
  let gain = 0, loss = 0;
  for (const l of lines) {
    const it = items.get(+l.item_id);
    if (!it) throw bad('Unknown item in the count.');
    const counted = roundQty(num(l.counted, `${it.name} counted quantity`, { min: 0, max: 1e9 }));
    const diff = roundQty(counted - (have.get(it.id) || 0));
    if (Math.abs(diff) < 0.0005) continue;
    const value = Math.round(Math.abs(diff) * (it.avg_cost || it.purchase_price));
    const plan = diff > 0 ? putIn(S, it, diff) : takeOut(S, it, -diff);
    for (const x of plan.serials) x.void = true;
    st.push(...stockStatements(db, ctx, { item: it.id, warehouse: wh.id, qty: diff, value, date: d, refType: 'COUNT', refId: null, note: `Stock count ${wh.name}`, lots: plan }));
    if (diff > 0) gain += value; else loss += value;
    diffs.push({ item: it.name, system: have.get(it.id) || 0, counted, diff });
  }
  if (!diffs.length) return { ok: true, adjusted: 0, diffs };
  st.push(...journalStatements(db, ctx, { date: d, narration: `Stock count ${wh.name}: ${diffs.length} item(s) adjusted`, refType: 'COUNT', refId: null,
    lines: [D(ctx.sys.inventory, gain - loss), C(ctx.sys.stock_adj, gain - loss)] }));
  st.push(auditStatement(ctx, 'stock count', `${wh.name}: ${diffs.length} items, net ${(gain - loss) / 100}`));
  await db.batch(st);
  return { ok: true, adjusted: diffs.length, gain: gain / 100, loss: loss / 100, diffs };
}

export async function stockTransfer(ctx, body) {
  const { db } = ctx;
  requireCan(ctx.user, 'stock');
  const item = await db.prepare(`SELECT * FROM items WHERE id = ? AND org_id = ?`).bind(+body.item_id || 0, ctx.org.id).first();
  if (!item || item.is_service) throw bad('Choose a stocked item.');
  const from = await warehouseOf(ctx, +body.from_warehouse_id || -1);
  const to = await warehouseOf(ctx, +body.to_warehouse_id || -1);
  if (from.id === to.id) throw bad('Choose two different warehouses.');
  const qty = roundQty(num(body.qty, 'Quantity', { min: 0.001 }));
  const have = await available(db, ctx.org.id, item.id, from.id);
  if (have + 0.0005 < qty) throw bad(`Only ${roundQty(have)} ${item.unit} in ${from.name}.`);
  const d = date(body.date), value = Math.round(qty * item.avg_cost);
  const ref = { refType: 'XFER', refId: null };
  const [Sf, St] = await Promise.all([lotState(db, ctx.org.id, from.id, [item]), lotState(db, ctx.org.id, to.id, [item])]);
  const serials = item.track_serial ? cleanSerials(body.serials) : [];
  if (serials.length && Math.abs(serials.length - qty) > 0.0005) throw bad(`${serials.length} serial number(s) typed for a quantity of ${qty}.`);
  const outPlan = takeOut(Sf, item, qty, item.track_batch ? cleanBatch(body).no : '', false, serials);
  const inPlan = { bins: putIn(St, { ...item, track_batch: 0, track_serial: 0 }, qty).bins, batches: outPlan.batches.map((b) => ({ ...b, qty: -b.qty })),
    serials: outPlan.serials.map((x) => ({ serial: x.serial, dir: 1 })) };
  await db.batch([
    ...stockStatements(db, ctx, { item: item.id, warehouse: from.id, qty: -qty, value, date: d, ...ref, note: `To ${to.name}`, lots: outPlan }),
    ...stockStatements(db, ctx, { item: item.id, warehouse: to.id, qty, value, date: d, ...ref, note: `From ${from.name}`, lots: inPlan }),
    auditStatement(ctx, 'stock transfer', `${item.name} ${qty} ${from.name}->${to.name}`),
  ]);
  return { ok: true };
}

/* ---------------------------------------------------------------- finance vouchers */
export async function createExpense(ctx, body) {
  const { db } = ctx;
  requireCan(ctx.user, 'finance');
  const exp = await db.prepare(`SELECT * FROM accounts WHERE id = ? AND org_id = ? AND type = 'expense'`).bind(+body.account_id || 0, ctx.org.id).first();
  if (!exp) throw bad('Choose an expense account.');
  const from = await cashAccount(db, ctx.org.id, +body.paid_from);
  const amount = toPaise(num(body.amount, 'Amount', { min: 0.01 }));
  const gst = toPaise(num(body.gst_amount, 'GST', { min: 0, def: 0 }));
  const d = date(body.date);
  checkBackdate(ctx.user, d, today(), 'an expense');
  const narr = `${exp.name}${body.notes ? ': ' + str(body.notes, 200) : ''}`;
  await db.batch([
    ...journalStatements(db, ctx, { date: d, narration: narr, refType: 'EXP', refId: null,
      lines: [D(exp.id, amount), D(ctx.sys.gst_input, gst), C(from.id, amount + gst)] }),
    auditStatement(ctx, 'expense', narr),
  ]);
  return { ok: true };
}

/* Manual journal / contra / capital / drawings. lines: [{account_id, party_id?, debit, credit}] in rupees. */
export async function createJournal(ctx, body) {
  const { db } = ctx;
  requireCan(ctx.user, 'finance');
  const lines = Array.isArray(body.lines) ? body.lines : [];
  if (lines.length < 2) throw bad('A journal needs at least two lines.');
  if (lines.length > 200) throw bad('At most 200 lines per journal.');
  const { results: accts } = await db.prepare(`SELECT id FROM accounts WHERE org_id = ?`).bind(ctx.org.id).all();
  const ok = new Set(accts.map((a) => a.id));
  // a party id is global across businesses: accept only this business's own (never trust the id from the request)
  const askedParties = lines.map((l) => (l && l.party_id !== undefined && l.party_id !== null && l.party_id !== '' && l.party_id !== 0 ? Number(l.party_id) : null));
  const mine = new Set((await loadByIds(db, `SELECT id FROM parties WHERE org_id = ? AND id IN (?ids)`, [ctx.org.id], askedParties.filter((p) => Number.isInteger(p) && p > 0))).map((p) => p.id));
  const out = lines.map((l, i) => {
    if (!l || typeof l !== 'object') throw bad(`Line ${i + 1}: not a valid line.`);
    if (!ok.has(+l.account_id)) throw bad(`Line ${i + 1}: unknown account.`);
    if (askedParties[i] !== null && !mine.has(askedParties[i])) throw bad(`Line ${i + 1}: unknown party.`);
    const dr = toPaise(num(l.debit, 'Debit', { min: 0, def: 0 })), cr = toPaise(num(l.credit, 'Credit', { min: 0, def: 0 }));
    if (dr && cr) throw bad(`Line ${i + 1}: put an amount in debit or credit, not both.`);
    return { account: +l.account_id, party: askedParties[i], amount: dr - cr };
  });
  if (out.reduce((s, l) => s + l.amount, 0) !== 0) throw bad('Debits and credits must be equal.');
  const d = date(body.date);
  await db.batch([...journalStatements(db, ctx, { date: d, narration: reqStr(body.narration, 'Narration', 300), refType: 'JV', refId: null, lines: out }),
    auditStatement(ctx, 'journal', str(body.narration, 100))]);
  return { ok: true };
}

/* Party opening balance: positive = they owe us (receivable), negative = we owe them (payable). */
export async function partyOpening(ctx, partyId, body) {
  const { db } = ctx;
  requireCan(ctx.user, 'finance');
  const p = await db.prepare(`SELECT * FROM parties WHERE id = ? AND org_id = ?`).bind(partyId, ctx.org.id).first();
  if (!p) throw notFound('Party not found.');
  const amt = toPaise(num(body.amount, 'Amount'));
  if (!amt) throw bad('Amount cannot be zero.');
  const d = date(body.date);
  const lines = amt > 0 ? [D(ctx.sys.ar, amt, p.id), C(ctx.sys.opening, amt)] : [D(ctx.sys.opening, -amt), C(ctx.sys.ap, -amt, p.id)];
  await db.batch([...journalStatements(db, ctx, { date: d, narration: `Opening balance ${p.name}`, refType: 'OPEN', refId: null, lines }),
    auditStatement(ctx, 'party opening', `${p.name} ${amt / 100}`)]);
  return { ok: true };
}
