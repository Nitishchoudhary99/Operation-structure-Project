/* SmartTrader Cloud ERP - database schema (Cloudflare D1 / SQLite).
   Money is stored as INTEGER paise (Rs 1 = 100). Quantities are REAL rounded to 3 decimals.
   Every business table carries org_id: one database serves many businesses (multi-tenant).
   migrate() runs on the first request after each deploy, so no manual migration step is needed. */

export const SCHEMA_VERSION = 61;

// document types whose monthly totals doc_month keeps (sales and purchase money documents)
const MONTH_TYPES = `('INV','SRET','CNOTE','BILL','PRET','DNOTE')`;

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS orgs (
     id INTEGER PRIMARY KEY, name TEXT NOT NULL, gstin TEXT DEFAULT '', state TEXT DEFAULT '',
     address TEXT DEFAULT '', phone TEXT DEFAULT '', upi_id TEXT DEFAULT '', fy_start TEXT DEFAULT '04-01',
     created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
     role TEXT NOT NULL, pw_hash TEXT NOT NULL, salt TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
     pw_changed_at INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS accounts (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, code TEXT NOT NULL, name TEXT NOT NULL,
     type TEXT NOT NULL CHECK (type IN ('asset','liability','equity','income','expense')),
     sys TEXT DEFAULT NULL, is_cash INTEGER NOT NULL DEFAULT 0, UNIQUE (org_id, code))`,
  `CREATE UNIQUE INDEX IF NOT EXISTS ux_accounts_sys ON accounts (org_id, sys) WHERE sys IS NOT NULL`,
  `CREATE TABLE IF NOT EXISTS parties (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('customer','supplier','both')),
     phone TEXT DEFAULT '', email TEXT DEFAULT '', gstin TEXT DEFAULT '', state TEXT DEFAULT '', address TEXT DEFAULT '',
     credit_limit INTEGER NOT NULL DEFAULT 0, credit_days INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
     UNIQUE (org_id, name))`,
  `CREATE TABLE IF NOT EXISTS warehouses (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, UNIQUE (org_id, name))`,
  `CREATE TABLE IF NOT EXISTS items (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, sku TEXT DEFAULT '', name TEXT NOT NULL, category TEXT DEFAULT '',
     unit TEXT NOT NULL DEFAULT 'Pcs', hsn TEXT DEFAULT '', gst_rate REAL NOT NULL DEFAULT 0,
     purchase_price INTEGER NOT NULL DEFAULT 0, sale_price INTEGER NOT NULL DEFAULT 0,
     reorder_level REAL NOT NULL DEFAULT 0, is_service INTEGER NOT NULL DEFAULT 0,
     qty_on_hand REAL NOT NULL DEFAULT 0, avg_cost REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
     UNIQUE (org_id, name))`,
  `CREATE TABLE IF NOT EXISTS stock (
     org_id INTEGER NOT NULL, item_id INTEGER NOT NULL, warehouse_id INTEGER NOT NULL, qty REAL NOT NULL DEFAULT 0,
     PRIMARY KEY (item_id, warehouse_id))`,
  `CREATE TABLE IF NOT EXISTS stock_moves (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, date TEXT NOT NULL, item_id INTEGER NOT NULL,
     warehouse_id INTEGER NOT NULL, qty REAL NOT NULL, unit_cost REAL NOT NULL, value INTEGER NOT NULL,
     ref_type TEXT NOT NULL, ref_id INTEGER, note TEXT DEFAULT '')`,
  `CREATE INDEX IF NOT EXISTS ix_moves_item ON stock_moves (org_id, item_id, date)`,
  /* One table for every trading document: PO, GRN, BILL (purchase invoice), PRET (purchase return),
     SO, DN (delivery note), INV (sales invoice), SRET (sales return), QUOTE. */
  `CREATE TABLE IF NOT EXISTS docs (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, type TEXT NOT NULL, number TEXT NOT NULL,
     party_id INTEGER, date TEXT NOT NULL, due_date TEXT, warehouse_id INTEGER, ref_id INTEGER,
     status TEXT NOT NULL DEFAULT 'open', place_of_supply TEXT DEFAULT '', inter_state INTEGER NOT NULL DEFAULT 0,
     taxable INTEGER NOT NULL DEFAULT 0, cgst INTEGER NOT NULL DEFAULT 0, sgst INTEGER NOT NULL DEFAULT 0,
     igst INTEGER NOT NULL DEFAULT 0, round_off INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0,
     paid INTEGER NOT NULL DEFAULT 0, notes TEXT DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL,
     txk TEXT UNIQUE, UNIQUE (org_id, type, number))`,
  `CREATE INDEX IF NOT EXISTS ix_docs_type ON docs (org_id, type, date)`,
  `CREATE INDEX IF NOT EXISTS ix_docs_party ON docs (org_id, party_id)`,
  `CREATE TABLE IF NOT EXISTS doc_lines (
     id INTEGER PRIMARY KEY, doc_id INTEGER NOT NULL, item_id INTEGER, description TEXT DEFAULT '',
     qty REAL NOT NULL, rate INTEGER NOT NULL, discount_pct REAL NOT NULL DEFAULT 0, gst_rate REAL NOT NULL DEFAULT 0,
     taxable INTEGER NOT NULL, cgst INTEGER NOT NULL, sgst INTEGER NOT NULL, igst INTEGER NOT NULL, total INTEGER NOT NULL,
     done_qty REAL NOT NULL DEFAULT 0, src_line_id INTEGER, cost INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS ix_lines_doc ON doc_lines (doc_id)`,
  `CREATE TABLE IF NOT EXISTS payments (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, number TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('receipt','payment')), party_id INTEGER NOT NULL, account_id INTEGER NOT NULL,
     date TEXT NOT NULL, amount INTEGER NOT NULL, reference TEXT DEFAULT '', notes TEXT DEFAULT '',
     created_by INTEGER, created_at TEXT NOT NULL, txk TEXT UNIQUE, UNIQUE (org_id, kind, number))`,
  /* payment_id > 0: a receipt/payment settled doc_id; payment_id = 0 with note_id: a credit/debit note did. */
  `CREATE TABLE IF NOT EXISTS payment_allocs (
     payment_id INTEGER NOT NULL, doc_id INTEGER NOT NULL, amount INTEGER NOT NULL, note_id INTEGER)`,
  `CREATE INDEX IF NOT EXISTS ix_alloc_doc ON payment_allocs (doc_id)`,
  `CREATE TABLE IF NOT EXISTS journals (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, date TEXT NOT NULL, narration TEXT DEFAULT '',
     ref_type TEXT NOT NULL, ref_id INTEGER, created_by INTEGER, created_at TEXT NOT NULL, txk TEXT UNIQUE)`,
  `CREATE INDEX IF NOT EXISTS ix_journals_ref ON journals (org_id, ref_type, ref_id)`,
  `CREATE TABLE IF NOT EXISTS journal_lines (
     id INTEGER PRIMARY KEY, journal_id INTEGER NOT NULL, org_id INTEGER NOT NULL, account_id INTEGER NOT NULL,
     party_id INTEGER, debit INTEGER NOT NULL DEFAULT 0, credit INTEGER NOT NULL DEFAULT 0, date TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_jl_acct ON journal_lines (org_id, account_id, date)`,
  `CREATE INDEX IF NOT EXISTS ix_jl_party ON journal_lines (org_id, party_id)`,
  /* Khata: a simple "you gave / you got" book, like Khatabook, per contact. */
  `CREATE TABLE IF NOT EXISTS khata (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, party_id INTEGER NOT NULL, date TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('gave','got')), amount INTEGER NOT NULL, note TEXT DEFAULT '',
     created_by INTEGER, created_at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS ix_khata_party ON khata (org_id, party_id, date)`,
  `CREATE TABLE IF NOT EXISTS counters (org_id INTEGER NOT NULL, key TEXT NOT NULL, next INTEGER NOT NULL,
     PRIMARY KEY (org_id, key))`,
  `CREATE TABLE IF NOT EXISTS audit (
     id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, user_id INTEGER, at TEXT NOT NULL, action TEXT NOT NULL, detail TEXT DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS rate_limits (k TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL)`,
];

/* Chart of accounts seeded for every new business. `sys` marks accounts the posting engine uses. */
export const DEFAULT_ACCOUNTS = [
  ['1000', 'Cash in Hand', 'asset', 'cash', 1],
  ['1010', 'Bank Account', 'asset', 'bank', 1],
  ['1020', 'UPI / Wallet', 'asset', 'upi', 1],
  ['1100', 'Accounts Receivable (Debtors)', 'asset', 'ar', 0],
  ['1200', 'Inventory (Stock in Hand)', 'asset', 'inventory', 0],
  ['1210', 'Goods in Transit', 'asset', 'git', 0],
  ['1300', 'GST Input Credit', 'asset', 'gst_input', 0],
  ['1400', 'Staff Advances', 'asset', 'staff_adv', 0],
  ['1410', 'Transit & Insurance Claims', 'asset', 'claims', 0],
  ['2000', 'Accounts Payable (Creditors)', 'liability', 'ap', 0],
  ['2100', 'GST Output Payable', 'liability', 'gst_output', 0],
  ['2200', 'Goods Received Not Billed', 'liability', 'grni', 0],
  ['3000', "Owner's Capital", 'equity', 'capital', 0],
  ['3100', 'Opening Balance Equity', 'equity', 'opening', 0],
  ['3200', 'Owner Drawings', 'equity', 'drawings', 0],
  ['4000', 'Sales', 'income', 'sales', 0],
  ['4100', 'Other Income', 'income', 'other_income', 0],
  ['4200', 'Sales Discounts & Rate Difference', 'income', 'sales_adj', 0],
  ['5000', 'Cost of Goods Sold', 'expense', 'cogs', 0],
  ['5100', 'Stock Adjustments (Loss / Gain)', 'expense', 'stock_adj', 0],
  ['5110', 'Transit Loss & Damage', 'expense', 'transit_loss', 0],
  ['5200', 'Round Off', 'expense', 'round_off', 0],
  ['5300', 'Purchase Rate Difference', 'expense', 'pur_adj', 0],
  ['6000', 'Rent', 'expense', null, 0],
  ['6010', 'Salaries & Wages', 'expense', 'salary', 0],
  ['6020', 'Electricity', 'expense', null, 0],
  ['6030', 'Transport & Freight', 'expense', null, 0],
  ['6040', 'Telephone & Internet', 'expense', null, 0],
  ['6050', 'Repairs & Maintenance', 'expense', null, 0],
  ['6060', 'Bank Charges', 'expense', null, 0],
  ['6090', 'Miscellaneous Expenses', 'expense', 'misc_exp', 0],
];

/* Changes after the first release. Each step runs once, in order, on databases that already exist
   (new databases get SCHEMA and then every step, so both end up identical). */
export const MIGRATIONS = {
  2: [
    `ALTER TABLE orgs ADD COLUMN plan TEXT NOT NULL DEFAULT 'free'`,
    `ALTER TABLE orgs ADD COLUMN plan_until TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN city TEXT DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN pincode TEXT DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN email TEXT DEFAULT ''`,
    `ALTER TABLE parties ADD COLUMN city TEXT DEFAULT ''`,
    `ALTER TABLE parties ADD COLUMN pincode TEXT DEFAULT ''`,
    `ALTER TABLE items ADD COLUMN barcode TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN irn TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN ack_no TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN ack_date TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN ewb_no TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN ewb_date TEXT DEFAULT ''`,
    `CREATE INDEX IF NOT EXISTS ix_items_barcode ON items (org_id, barcode)`,
    // businesses that signed up before plans existed get a 30-day Growth trial
    `UPDATE orgs SET plan = 'growth', plan_until = date('now', '+30 days') WHERE plan = 'free' AND plan_until = ''`,
  ],
  // khata trust: entries count only after being sent to the customer; customers confirm/dispute via a private link
  3: [
    `ALTER TABLE khata ADD COLUMN status TEXT NOT NULL DEFAULT 'sent'`,
    `ALTER TABLE khata ADD COLUMN sent_at TEXT DEFAULT ''`,
    `ALTER TABLE khata ADD COLUMN sent_via TEXT DEFAULT ''`,
    `ALTER TABLE khata ADD COLUMN ack TEXT DEFAULT ''`,
    `ALTER TABLE khata ADD COLUMN ack_at TEXT DEFAULT ''`,
    `ALTER TABLE khata ADD COLUMN ack_note TEXT DEFAULT ''`,
    `ALTER TABLE khata ADD COLUMN reverses INTEGER`,
    `ALTER TABLE parties ADD COLUMN khata_token TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_parties_khata_token ON parties (khata_token) WHERE khata_token IS NOT NULL`,
  ],
  // customer links for invoices and quotations (view, download, pay)
  4: [
    `ALTER TABLE docs ADD COLUMN share_token TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_docs_share_token ON docs (share_token) WHERE share_token IS NOT NULL`,
  ],
  // gate entry register, value credit/debit notes, bin locations
  5: [
    `CREATE TABLE IF NOT EXISTS gate_entries (
       id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, number TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('in','out')),
       date TEXT NOT NULL, time_in TEXT DEFAULT '', time_out TEXT DEFAULT '', party_id INTEGER, ref_doc_id INTEGER,
       vehicle_no TEXT DEFAULT '', driver_name TEXT DEFAULT '', driver_phone TEXT DEFAULT '', transporter TEXT DEFAULT '', lr_no TEXT DEFAULT '',
       challan_no TEXT DEFAULT '', challan_date TEXT DEFAULT '', packages INTEGER NOT NULL DEFAULT 0, weight_kg REAL NOT NULL DEFAULT 0,
       remarks TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'open', grn_id INTEGER, created_by INTEGER, created_at TEXT NOT NULL,
       UNIQUE (org_id, kind, number))`,
    `CREATE INDEX IF NOT EXISTS ix_gate_org ON gate_entries (org_id, kind, date)`,
    `ALTER TABLE docs ADD COLUMN gate_entry_id INTEGER`,
    `ALTER TABLE items ADD COLUMN location TEXT DEFAULT ''`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '4200', 'Sales Discounts & Rate Difference', 'income', 'sales_adj', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'sales_adj' OR a.code = '4200'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '5300', 'Purchase Rate Difference', 'expense', 'pur_adj', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'pur_adj' OR a.code = '5300'))`,
  ],
  /* Running totals kept by triggers, so dashboards and reports read a few hundred summary rows instead of
     every journal line ever posted (Cloudflare's free plan allows 5 million rows read per day).
     Journal lines are never updated or deleted (cancellations post reversals), so insert triggers are enough.
     Runs as one transaction: the backfill and the triggers cannot miss a line posted in between. */
  6: [
    `CREATE TABLE IF NOT EXISTS acct_month (org_id INTEGER NOT NULL, account_id INTEGER NOT NULL, ym TEXT NOT NULL,
       dr INTEGER NOT NULL DEFAULT 0, cr INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (org_id, account_id, ym)) WITHOUT ROWID`,
    `CREATE TABLE IF NOT EXISTS party_bal (org_id INTEGER NOT NULL, party_id INTEGER NOT NULL, bal INTEGER NOT NULL DEFAULT 0,
       PRIMARY KEY (org_id, party_id)) WITHOUT ROWID`,
    `DELETE FROM acct_month`,
    `DELETE FROM party_bal`,
    `INSERT INTO acct_month (org_id, account_id, ym, dr, cr) SELECT org_id, account_id, substr(date, 1, 7), SUM(debit), SUM(credit)
       FROM journal_lines GROUP BY org_id, account_id, substr(date, 1, 7)`,
    `INSERT INTO party_bal (org_id, party_id, bal) SELECT jl.org_id, jl.party_id, SUM(jl.debit - jl.credit) FROM journal_lines jl
       JOIN accounts a ON a.id = jl.account_id AND a.sys IN ('ar','ap') WHERE jl.party_id IS NOT NULL GROUP BY jl.org_id, jl.party_id`,
    `CREATE TRIGGER IF NOT EXISTS trg_jl_month AFTER INSERT ON journal_lines BEGIN
       INSERT INTO acct_month (org_id, account_id, ym, dr, cr) VALUES (NEW.org_id, NEW.account_id, substr(NEW.date, 1, 7), NEW.debit, NEW.credit)
       ON CONFLICT (org_id, account_id, ym) DO UPDATE SET dr = dr + excluded.dr, cr = cr + excluded.cr;
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_jl_party AFTER INSERT ON journal_lines
       WHEN NEW.party_id IS NOT NULL AND EXISTS (SELECT 1 FROM accounts WHERE id = NEW.account_id AND sys IN ('ar','ap')) BEGIN
       INSERT INTO party_bal (org_id, party_id, bal) VALUES (NEW.org_id, NEW.party_id, NEW.debit - NEW.credit)
       ON CONFLICT (org_id, party_id) DO UPDATE SET bal = bal + excluded.bal;
     END`,
    // simple mode hides modules most small shops never use (orders, GRN, gate entry, e-invoice...); nothing is deleted
    `ALTER TABLE orgs ADD COLUMN mode TEXT NOT NULL DEFAULT 'simple'`,
  ],
  // day totals for the part-months at the ends of a period (the current month, mostly)
  7: [
    `CREATE TABLE IF NOT EXISTS acct_day (org_id INTEGER NOT NULL, account_id INTEGER NOT NULL, d TEXT NOT NULL,
       dr INTEGER NOT NULL DEFAULT 0, cr INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (org_id, account_id, d)) WITHOUT ROWID`,
    `DELETE FROM acct_day`,
    `INSERT INTO acct_day (org_id, account_id, d, dr, cr) SELECT org_id, account_id, date, SUM(debit), SUM(credit) FROM journal_lines GROUP BY org_id, account_id, date`,
    `CREATE TRIGGER IF NOT EXISTS trg_jl_day AFTER INSERT ON journal_lines BEGIN
       INSERT INTO acct_day (org_id, account_id, d, dr, cr) VALUES (NEW.org_id, NEW.account_id, NEW.date, NEW.debit, NEW.credit)
       ON CONFLICT (org_id, account_id, d) DO UPDATE SET dr = dr + excluded.dr, cr = cr + excluded.cr;
     END`,
  ],
  // online plan payments (DocBrisk Pay UPI or Razorpay); one row per checkout
  8: [
    `CREATE TABLE IF NOT EXISTS billing_orders (
       id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, user_id INTEGER, ref TEXT NOT NULL UNIQUE, order_id TEXT UNIQUE,
       plan TEXT NOT NULL, months INTEGER NOT NULL, paise INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'created',
       payment_id TEXT, plan_until TEXT, created_at TEXT NOT NULL, paid_at TEXT)`,
    `CREATE INDEX IF NOT EXISTS ix_billing_org ON billing_orders (org_id, id)`,
  ],
  /* speed: indexes for lookups that used to scan every business's rows, and monthly document totals
     (doc_month) so the dashboard reads a few month rows instead of every invoice. A document's date and
     taxable never change after insert; the triggers follow status changes into and out of 'cancelled'. */
  9: [
    `CREATE INDEX IF NOT EXISTS ix_jl_journal ON journal_lines (journal_id)`,
    `CREATE INDEX IF NOT EXISTS ix_journals_date ON journals (org_id, date)`,
    `CREATE INDEX IF NOT EXISTS ix_docs_ref ON docs (ref_id) WHERE ref_id IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS ix_docs_org_id ON docs (org_id, id)`,
    `CREATE INDEX IF NOT EXISTS ix_docs_open ON docs (org_id, type, due_date) WHERE status IN ('unpaid','partial')`,
    `CREATE INDEX IF NOT EXISTS ix_stock_org ON stock (org_id, warehouse_id)`,
    `CREATE INDEX IF NOT EXISTS ix_khata_p ON khata (party_id, date)`,
    `CREATE INDEX IF NOT EXISTS ix_khata_rev ON khata (reverses) WHERE reverses IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS ix_audit_org ON audit (org_id, id)`,
    `CREATE INDEX IF NOT EXISTS ix_users_org ON users (org_id)`,
    `CREATE INDEX IF NOT EXISTS ix_alloc_pay ON payment_allocs (payment_id)`,
    `CREATE INDEX IF NOT EXISTS ix_alloc_note ON payment_allocs (note_id) WHERE note_id IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS ix_moves_ref ON stock_moves (org_id, ref_type, ref_id)`,
    `CREATE INDEX IF NOT EXISTS ix_lines_item ON doc_lines (item_id) WHERE item_id IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS doc_month (org_id INTEGER NOT NULL, type TEXT NOT NULL, ym TEXT NOT NULL,
       n INTEGER NOT NULL DEFAULT 0, taxable INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (org_id, type, ym)) WITHOUT ROWID`,
    `DELETE FROM doc_month`,
    `INSERT INTO doc_month (org_id, type, ym, n, taxable) SELECT org_id, type, substr(date, 1, 7), COUNT(*), SUM(taxable)
       FROM docs WHERE status != 'cancelled' AND type IN ${MONTH_TYPES} GROUP BY 1, 2, 3`,
    `CREATE TRIGGER IF NOT EXISTS trg_doc_month_ins AFTER INSERT ON docs
       WHEN NEW.status != 'cancelled' AND NEW.type IN ${MONTH_TYPES} BEGIN
       INSERT INTO doc_month (org_id, type, ym, n, taxable) VALUES (NEW.org_id, NEW.type, substr(NEW.date, 1, 7), 1, NEW.taxable)
       ON CONFLICT (org_id, type, ym) DO UPDATE SET n = n + 1, taxable = taxable + excluded.taxable;
     END`,
    `CREATE TRIGGER IF NOT EXISTS trg_doc_month_status AFTER UPDATE OF status ON docs
       WHEN (NEW.status = 'cancelled') != (OLD.status = 'cancelled') AND NEW.type IN ${MONTH_TYPES} BEGIN
       INSERT INTO doc_month (org_id, type, ym, n, taxable)
       VALUES (NEW.org_id, NEW.type, substr(NEW.date, 1, 7), CASE WHEN NEW.status = 'cancelled' THEN -1 ELSE 1 END,
               CASE WHEN NEW.status = 'cancelled' THEN -NEW.taxable ELSE NEW.taxable END)
       ON CONFLICT (org_id, type, ym) DO UPDATE SET n = n + excluded.n, taxable = taxable + excluded.taxable;
     END`,
  ],
  // print branding: settings JSON on the business row, logo and signature images in their own table
  10: [
    `ALTER TABLE orgs ADD COLUMN print TEXT NOT NULL DEFAULT '{}'`,
    `CREATE TABLE IF NOT EXISTS org_files (org_id INTEGER NOT NULL, kind TEXT NOT NULL, mime TEXT NOT NULL, data TEXT NOT NULL,
       hash TEXT NOT NULL, updated_at TEXT NOT NULL, PRIMARY KEY (org_id, kind)) WITHOUT ROWID`,
  ],
  // custom document numbering (prefix, digits, yearly reset) per document type
  11: [`ALTER TABLE orgs ADD COLUMN series TEXT NOT NULL DEFAULT '{}'`],
  // custom fields: definitions on the business row, values as JSON on each item, party and document
  12: [
    `ALTER TABLE orgs ADD COLUMN fields TEXT NOT NULL DEFAULT '[]'`,
    `ALTER TABLE items ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE parties ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE docs ADD COLUMN extra TEXT NOT NULL DEFAULT '{}'`,
  ],
  // custom roles: named sets of per-area view / edit switches, given to users through users.role_id
  13: [
    `CREATE TABLE IF NOT EXISTS roles (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, perms TEXT NOT NULL DEFAULT '{}',
       created_at TEXT NOT NULL, UNIQUE (org_id, name))`,
    `ALTER TABLE users ADD COLUMN role_id INTEGER`,
  ],
  // payment promises (vaade): the customer picks a date or instalments on their link; kept/broken from receipts
  14: [
    `ALTER TABLE orgs ADD COLUMN vaada TEXT NOT NULL DEFAULT '{}'`,
    `CREATE TABLE IF NOT EXISTS vaade (
       id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, party_id INTEGER NOT NULL,
       book TEXT NOT NULL CHECK (book IN ('khata','inv')), doc_id INTEGER,
       kind TEXT NOT NULL CHECK (kind IN ('date','plan')), amount INTEGER NOT NULL CHECK (amount > 0),
       due_at_start INTEGER NOT NULL, made_on TEXT NOT NULL,
       made_by TEXT NOT NULL CHECK (made_by IN ('customer','shop')), user_id INTEGER, cust_name TEXT DEFAULT '',
       note TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','replaced','cancelled')),
       closed_on TEXT, changes INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, txk TEXT UNIQUE)`,
    // at most ONE open promise per party per book, enforced by the database even under concurrent requests
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_vaade_open ON vaade (org_id, party_id, book) WHERE status = 'open'`,
    `CREATE INDEX IF NOT EXISTS ix_vaade_org ON vaade (org_id, status, closed_on)`,
    `CREATE INDEX IF NOT EXISTS ix_vaade_party ON vaade (org_id, party_id, id)`,
    `CREATE TABLE IF NOT EXISTS vaada_kisht (
       id INTEGER PRIMARY KEY, vaada_id INTEGER NOT NULL, org_id INTEGER NOT NULL, party_id INTEGER NOT NULL,
       n INTEGER NOT NULL, due TEXT NOT NULL, amount INTEGER NOT NULL CHECK (amount > 0),
       outcome TEXT CHECK (outcome IN ('kept','broken')), settled_on TEXT, UNIQUE (vaada_id, n))`,
    `CREATE INDEX IF NOT EXISTS ix_kisht_party ON vaada_kisht (org_id, party_id, due)`,
    `CREATE INDEX IF NOT EXISTS ix_kisht_open ON vaada_kisht (org_id, due) WHERE outcome IS NULL`,
    `CREATE TABLE IF NOT EXISTS vaada_stats (org_id INTEGER NOT NULL, party_id INTEGER NOT NULL,
       kept INTEGER NOT NULL DEFAULT 0, broken INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (org_id, party_id)) WITHOUT ROWID`,
    // counts follow every outcome change (NULL->kept, kept->broken after a void, broken->kept after a back-dated receipt...)
    `CREATE TRIGGER IF NOT EXISTS trg_kisht_outcome AFTER UPDATE OF outcome ON vaada_kisht
       WHEN OLD.outcome IS NOT NEW.outcome BEGIN
       INSERT INTO vaada_stats (org_id, party_id, kept, broken)
       VALUES (NEW.org_id, NEW.party_id, (NEW.outcome IS 'kept') - (OLD.outcome IS 'kept'), (NEW.outcome IS 'broken') - (OLD.outcome IS 'broken'))
       ON CONFLICT (org_id, party_id) DO UPDATE SET kept = kept + excluded.kept, broken = broken + excluded.broken;
     END`,
    // receipts of one party since a date (promise evaluation), and receipts by date (Kal ka Cash late-days history)
    `CREATE INDEX IF NOT EXISTS ix_pay_party ON payments (org_id, party_id, date)`,
    `CREATE INDEX IF NOT EXISTS ix_pay_kind_date ON payments (org_id, kind, date)`,
    // Kal ka Cash: one cached result per business per day
    `CREATE TABLE IF NOT EXISTS vaada_cache (org_id INTEGER PRIMARY KEY, d TEXT NOT NULL, at TEXT NOT NULL, data TEXT NOT NULL)`,
  ],
  // DocBrisk Pay (automatic UPI): which way a checkout pays, the hub's order, the exact UPI amount and its expiry
  15: [
    `ALTER TABLE billing_orders ADD COLUMN method TEXT`,
    `ALTER TABLE billing_orders ADD COLUMN hub_id TEXT`,
    `ALTER TABLE billing_orders ADD COLUMN pay_paise INTEGER`,
    `ALTER TABLE billing_orders ADD COLUMN pay_expires_at TEXT`,
    `ALTER TABLE billing_orders ADD COLUMN pay_checked_at INTEGER`,
  ],
  // forgot password: one-time reset links (only a SHA-256 of the token is stored)
  16: [
    `CREATE TABLE IF NOT EXISTS pw_resets (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER)`,
    `CREATE INDEX IF NOT EXISTS pw_resets_user ON pw_resets(user_id)`,
  ],
  /* security hardening: logout puts the session id on a revoked list; e-mail-verified signups wait in `signups`;
     indexes keep the rate-limit clean-up and the monthly invoice count (by creation time) cheap;
     journal lines that point at another business's party (a past hole) lose that link and their party balance rows. */
  17: [
    `CREATE TABLE IF NOT EXISTS revoked_tokens (jti TEXT PRIMARY KEY, exp INTEGER NOT NULL) WITHOUT ROWID`,
    `CREATE INDEX IF NOT EXISTS ix_revoked_exp ON revoked_tokens (exp)`,
    `CREATE TABLE IF NOT EXISTS signups (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, data TEXT NOT NULL, expires_at INTEGER NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_signups_email ON signups (email)`,
    `CREATE INDEX IF NOT EXISTS ix_rate_reset ON rate_limits (reset_at)`,
    `CREATE INDEX IF NOT EXISTS ix_docs_created ON docs (org_id, type, created_at)`,
    `UPDATE journal_lines SET party_id = NULL WHERE party_id IS NOT NULL AND party_id NOT IN (SELECT id FROM parties WHERE parties.org_id = journal_lines.org_id)`,
    `DELETE FROM party_bal WHERE party_id NOT IN (SELECT id FROM parties WHERE parties.org_id = party_bal.org_id)`,
  ],
  // recurring invoices and bills (src/recurring.js): one row per schedule, the cron makes the due ones every morning
  18: [
    `CREATE TABLE IF NOT EXISTS recurring (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, src_doc_id INTEGER NOT NULL, every TEXT NOT NULL,
      anchor_day INTEGER NOT NULL, next_on TEXT NOT NULL, ends_on TEXT, active INTEGER NOT NULL DEFAULT 1, created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL, runs INTEGER NOT NULL DEFAULT 0, last_doc_id INTEGER, last_run_on TEXT, last_error TEXT)`,
    `CREATE INDEX IF NOT EXISTS ix_recurring_due ON recurring (active, next_on)`,
    `CREATE INDEX IF NOT EXISTS ix_recurring_org ON recurring (org_id)`,
  ],
  // per-document print design (NULL = the business's default from Branding & print)
  19: [`ALTER TABLE docs ADD COLUMN design TEXT`],
  // Google Drive backup (src/gdrive.js): one connected Drive per business, the refresh token sealed with AES-GCM
  20: [
    `CREATE TABLE IF NOT EXISTS drive_links (org_id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, email TEXT, refresh_enc TEXT NOT NULL, folder_id TEXT,
      every TEXT NOT NULL DEFAULT 'day', connected_at TEXT NOT NULL, last_backup_at TEXT, last_try_at TEXT, last_file TEXT, last_size INTEGER, last_error TEXT)`,
  ],
  /* vasooli (src/vasooli.js, src/msg.js): the customer's message language and VIP flag, the business's default language
     and Udyam number (MSMED interest), every reminder sent (evidence, and the schedule's memory), and the monthly
     balance statements customers confirm or dispute on /c/<token> */
  21: [
    `ALTER TABLE parties ADD COLUMN lang TEXT DEFAULT ''`,
    `ALTER TABLE parties ADD COLUMN vip INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE orgs ADD COLUMN msg_lang TEXT NOT NULL DEFAULT 'hl'`,
    `ALTER TABLE orgs ADD COLUMN udyam TEXT DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS reminder_log (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, party_id INTEGER NOT NULL, step INTEGER NOT NULL,
       via TEXT NOT NULL, lang TEXT DEFAULT '', user_id INTEGER, sent_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_remlog_party ON reminder_log (org_id, party_id, id)`,
    `CREATE INDEX IF NOT EXISTS ix_remlog_sent ON reminder_log (org_id, sent_at)`,
    `CREATE TABLE IF NOT EXISTS confirmations (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, party_id INTEGER NOT NULL, token TEXT NOT NULL UNIQUE,
       as_of TEXT NOT NULL, balance INTEGER NOT NULL, bills TEXT NOT NULL DEFAULT '[]',
       status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('sent','agreed','disputed')), note TEXT DEFAULT '', disputed_bill TEXT DEFAULT '',
       sent_via TEXT, sent_at TEXT, created_by INTEGER, created_at TEXT NOT NULL, answered_at TEXT, answered_ua TEXT)`,
    `CREATE INDEX IF NOT EXISTS ix_conf_party ON confirmations (org_id, party_id, id)`,
  ],
  /* bins (racks / shelves) and batches with expiry (src/lots.js): detail under each godown's quantity in `stock`.
     items.location stays the item's default bin; doc lines carry the batch they moved and its expiry. */
  22: [
    `ALTER TABLE items ADD COLUMN track_batch INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE doc_lines ADD COLUMN batch_no TEXT DEFAULT ''`,
    `ALTER TABLE doc_lines ADD COLUMN expiry TEXT DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS bins (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, warehouse_id INTEGER NOT NULL, code TEXT NOT NULL,
       zone TEXT DEFAULT '', capacity REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL, UNIQUE (org_id, warehouse_id, code))`,
    `CREATE TABLE IF NOT EXISTS bin_stock (org_id INTEGER NOT NULL, item_id INTEGER NOT NULL, bin_id INTEGER NOT NULL, warehouse_id INTEGER NOT NULL,
       qty REAL NOT NULL DEFAULT 0, PRIMARY KEY (item_id, bin_id))`,
    `CREATE INDEX IF NOT EXISTS ix_binstock_wh ON bin_stock (org_id, warehouse_id, item_id)`,
    `CREATE INDEX IF NOT EXISTS ix_binstock_bin ON bin_stock (bin_id)`,
    `CREATE TABLE IF NOT EXISTS batches (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, item_id INTEGER NOT NULL, warehouse_id INTEGER NOT NULL,
       batch_no TEXT NOT NULL, mfg TEXT DEFAULT '', expiry TEXT DEFAULT '', qty REAL NOT NULL DEFAULT 0, created_at TEXT NOT NULL,
       UNIQUE (org_id, item_id, warehouse_id, batch_no))`,
    `CREATE INDEX IF NOT EXISTS ix_batches_exp ON batches (org_id, expiry)`,
    `CREATE TABLE IF NOT EXISTS batch_moves (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, batch_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
       warehouse_id INTEGER NOT NULL, date TEXT NOT NULL, qty REAL NOT NULL, ref_type TEXT NOT NULL, ref_id INTEGER)`,
    `CREATE INDEX IF NOT EXISTS ix_bmoves_ref ON batch_moves (org_id, ref_type, ref_id)`,
    `CREATE INDEX IF NOT EXISTS ix_bmoves_batch ON batch_moves (batch_id)`,
  ],
  /* serial / IMEI numbers with warranty (src/lots.js), manufacturing (bill of materials and production runs,
     src/mfg.js), approval of big purchase orders, and orders imported from marketplaces (src/channels.js). */
  23: [
    `ALTER TABLE items ADD COLUMN track_serial INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE items ADD COLUMN warranty_months INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE doc_lines ADD COLUMN serials TEXT DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS serials (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, item_id INTEGER NOT NULL, serial TEXT NOT NULL,
       warehouse_id INTEGER, status TEXT NOT NULL DEFAULT 'in' CHECK (status IN ('in','out','void')), in_date TEXT, out_date TEXT,
       party_id INTEGER, created_at TEXT NOT NULL, UNIQUE (org_id, serial, item_id))`,
    `CREATE INDEX IF NOT EXISTS ix_serials_stock ON serials (org_id, item_id, warehouse_id, status)`,
    `CREATE TABLE IF NOT EXISTS serial_moves (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, serial_id INTEGER NOT NULL, item_id INTEGER NOT NULL,
       warehouse_id INTEGER, date TEXT NOT NULL, dir INTEGER NOT NULL, ref_type TEXT NOT NULL, ref_id INTEGER, party_id INTEGER)`,
    `CREATE INDEX IF NOT EXISTS ix_smoves_ref ON serial_moves (org_id, ref_type, ref_id)`,
    `CREATE INDEX IF NOT EXISTS ix_smoves_serial ON serial_moves (serial_id)`,
    `CREATE TABLE IF NOT EXISTS boms (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, item_id INTEGER NOT NULL, out_qty REAL NOT NULL DEFAULT 1,
       notes TEXT DEFAULT '', updated_at TEXT NOT NULL, UNIQUE (org_id, item_id))`,
    `CREATE TABLE IF NOT EXISTS bom_lines (id INTEGER PRIMARY KEY, bom_id INTEGER NOT NULL, item_id INTEGER NOT NULL, qty REAL NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_bomlines ON bom_lines (bom_id)`,
    `CREATE TABLE IF NOT EXISTS productions (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, number TEXT NOT NULL, item_id INTEGER NOT NULL,
       qty REAL NOT NULL, warehouse_id INTEGER NOT NULL, date TEXT NOT NULL, value INTEGER NOT NULL DEFAULT 0, batch_no TEXT DEFAULT '',
       lines TEXT NOT NULL DEFAULT '[]', status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','cancelled')), notes TEXT DEFAULT '',
       created_by INTEGER, created_at TEXT NOT NULL, txk TEXT UNIQUE, UNIQUE (org_id, number))`,
    `CREATE INDEX IF NOT EXISTS ix_prod_org ON productions (org_id, date)`,
    `ALTER TABLE orgs ADD COLUMN approvals TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN approved_by INTEGER`,
    `CREATE TABLE IF NOT EXISTS channel_orders (org_id INTEGER NOT NULL, channel TEXT NOT NULL, order_id TEXT NOT NULL, doc_id INTEGER,
       created_at TEXT NOT NULL, PRIMARY KEY (org_id, channel, order_id))`,
  ],
  /* staff attendance and salary (src/payroll.js), requests that may be replayed after being offline (idem_keys),
     automatic WhatsApp reminders (orgs.auto_wa) and signed order webhooks from web stores (shop_hooks). */
  24: [
    `CREATE TABLE IF NOT EXISTS staff (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, phone TEXT DEFAULT '', title TEXT DEFAULT '',
       pay_type TEXT NOT NULL DEFAULT 'month' CHECK (pay_type IN ('month','day')), rate INTEGER NOT NULL DEFAULT 0, ot_rate INTEGER NOT NULL DEFAULT 0,
       join_date TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, notes TEXT DEFAULT '', created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_staff_org ON staff (org_id, active)`,
    `CREATE TABLE IF NOT EXISTS attendance (org_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, date TEXT NOT NULL,
       status TEXT NOT NULL CHECK (status IN ('P','A','H','L','O')), ot_hours REAL NOT NULL DEFAULT 0, marked_by INTEGER, PRIMARY KEY (staff_id, date))`,
    `CREATE INDEX IF NOT EXISTS ix_att_org ON attendance (org_id, date)`,
    `CREATE TABLE IF NOT EXISTS staff_txns (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, staff_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('advance','salary')),
       date TEXT NOT NULL, month TEXT DEFAULT '', gross INTEGER NOT NULL DEFAULT 0, bonus INTEGER NOT NULL DEFAULT 0, advance_cut INTEGER NOT NULL DEFAULT 0,
       other_cut INTEGER NOT NULL DEFAULT 0, amount INTEGER NOT NULL, account_id INTEGER, detail TEXT NOT NULL DEFAULT '{}', notes TEXT DEFAULT '',
       status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','cancelled')), created_by INTEGER, created_at TEXT NOT NULL, txk TEXT UNIQUE)`,
    `CREATE INDEX IF NOT EXISTS ix_stxn_staff ON staff_txns (org_id, staff_id, id)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_stxn_salary ON staff_txns (staff_id, month) WHERE kind = 'salary' AND status = 'done'`,
    `UPDATE accounts SET sys = 'salary' WHERE code = '6010' AND sys IS NULL AND type = 'expense'
       AND NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = accounts.org_id AND a.sys = 'salary')`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '6011', 'Salaries & Wages', 'expense', 'salary', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'salary' OR a.code = '6011'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '1400', 'Staff Advances', 'asset', 'staff_adv', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'staff_adv' OR a.code = '1400'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '1401', 'Staff Advances', 'asset', 'staff_adv', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'staff_adv' OR a.code = '1401'))`,
    `CREATE TABLE IF NOT EXISTS idem_keys (org_id INTEGER NOT NULL, key TEXT NOT NULL, user_id INTEGER, status INTEGER NOT NULL DEFAULT 0,
       body TEXT, created_at TEXT NOT NULL, PRIMARY KEY (org_id, key))`,
    `CREATE INDEX IF NOT EXISTS ix_idem_at ON idem_keys (created_at)`,
    `ALTER TABLE orgs ADD COLUMN auto_wa INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE orgs ADD COLUMN auto_wa_note TEXT DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS shop_hooks (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('shopify','woocommerce','custom')),
       name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, secret TEXT NOT NULL, warehouse_id INTEGER, active INTEGER NOT NULL DEFAULT 1,
       created_at TEXT NOT NULL, last_at TEXT, last_error TEXT DEFAULT '', orders INTEGER NOT NULL DEFAULT 0)`,
    `CREATE INDEX IF NOT EXISTS ix_hooks_org ON shop_hooks (org_id)`,
  ],
  /* bill first, goods later: a purchase bill can be booked while the goods are on the way (docs.transit; the stock sits
     in Goods in Transit until a GRN made from the bill receives it, doc_lines.recv_qty; short_qty is what will never come,
     closed by a debit note marked docs.short). docs.party_ref keeps the supplier's own bill number. Gate entries keep the
     e-invoice IRN and value read from its QR, and the bill they matched. item_codes: more codes per item, learnt while
     receiving (a supplier's barcode, a carton of 12). users.ui is each user's own menu. */
  25: [
    `ALTER TABLE docs ADD COLUMN transit INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE docs ADD COLUMN party_ref TEXT DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN short INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE doc_lines ADD COLUMN recv_qty REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE doc_lines ADD COLUMN short_qty REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE gate_entries ADD COLUMN irn TEXT DEFAULT ''`,
    `ALTER TABLE gate_entries ADD COLUMN value INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE gate_entries ADD COLUMN bill_id INTEGER`,
    `ALTER TABLE users ADD COLUMN ui TEXT`,
    `CREATE TABLE IF NOT EXISTS item_codes (org_id INTEGER NOT NULL, code TEXT NOT NULL, item_id INTEGER NOT NULL, pack_qty REAL NOT NULL DEFAULT 1,
       created_at TEXT NOT NULL, PRIMARY KEY (org_id, code))`,
    `CREATE INDEX IF NOT EXISTS ix_codes_item ON item_codes (item_id)`,
    `CREATE INDEX IF NOT EXISTS ix_docs_transit ON docs (org_id, transit) WHERE transit = 1`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '1210', 'Goods in Transit', 'asset', 'git', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'git' OR a.code = '1210'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '1211', 'Goods in Transit', 'asset', 'git', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'git' OR a.code = '1211'))`,
  ],
  /* goods of a bill-first bill damaged or lost on the way, written off (write_offs: our loss, or a claim on the transporter
     or insurer; the GST input on them is reversed), and each role made to measure (role_rules: the rights of a built-in
     role when the owner changed them, limits such as no cancelling or no udhaar, and the role's menu). */
  26: [
    `CREATE TABLE IF NOT EXISTS write_offs (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, number TEXT NOT NULL, bill_id INTEGER NOT NULL,
       date TEXT NOT NULL, mode TEXT NOT NULL CHECK (mode IN ('loss','claim')), reason TEXT DEFAULT '', value INTEGER NOT NULL DEFAULT 0,
       cgst INTEGER NOT NULL DEFAULT 0, sgst INTEGER NOT NULL DEFAULT 0, igst INTEGER NOT NULL DEFAULT 0,
       status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','cancelled')), created_by INTEGER, created_at TEXT NOT NULL, txk TEXT UNIQUE)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_wo_number ON write_offs (org_id, number)`,
    `CREATE INDEX IF NOT EXISTS ix_wo_bill ON write_offs (org_id, bill_id)`,
    `CREATE TABLE IF NOT EXISTS write_off_lines (write_off_id INTEGER NOT NULL, line_id INTEGER NOT NULL, item_id INTEGER, qty REAL NOT NULL,
       value INTEGER NOT NULL, cgst INTEGER NOT NULL DEFAULT 0, sgst INTEGER NOT NULL DEFAULT 0, igst INTEGER NOT NULL DEFAULT 0)`,
    `CREATE INDEX IF NOT EXISTS ix_wol_wo ON write_off_lines (write_off_id)`,
    `CREATE TABLE IF NOT EXISTS role_rules (org_id INTEGER NOT NULL, role_key TEXT NOT NULL, perms TEXT, rules TEXT NOT NULL DEFAULT '{}', ui TEXT,
       updated_at TEXT, PRIMARY KEY (org_id, role_key))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '1410', 'Transit & Insurance Claims', 'asset', 'claims', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'claims' OR a.code = '1410'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '1411', 'Transit & Insurance Claims', 'asset', 'claims', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'claims' OR a.code = '1411'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '5110', 'Transit Loss & Damage', 'expense', 'transit_loss', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'transit_loss' OR a.code = '5110'))`,
    `INSERT INTO accounts (org_id, code, name, type, sys, is_cash) SELECT o.id, '5111', 'Transit Loss & Damage', 'expense', 'transit_loss', 0 FROM orgs o
       WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.org_id = o.id AND (a.sys = 'transit_loss' OR a.code = '5111'))`,
  ],
  /* claims on a transporter or insurer followed up to the end (src/claims.js): whom it is against, their reference, the
     next follow-up date; money received and the rest closed as a loss (claim_entries, totals kept on the write-off). */
  27: [
    `ALTER TABLE write_offs ADD COLUMN against TEXT DEFAULT ''`,
    `ALTER TABLE write_offs ADD COLUMN claim_ref TEXT DEFAULT ''`,
    `ALTER TABLE write_offs ADD COLUMN follow_up TEXT DEFAULT ''`,
    `ALTER TABLE write_offs ADD COLUMN claim_note TEXT DEFAULT ''`,
    `ALTER TABLE write_offs ADD COLUMN received INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE write_offs ADD COLUMN closed INTEGER NOT NULL DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS claim_entries (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, write_off_id INTEGER NOT NULL,
       kind TEXT NOT NULL CHECK (kind IN ('receipt','loss')), date TEXT NOT NULL, amount INTEGER NOT NULL, account_id INTEGER, note TEXT DEFAULT '',
       status TEXT NOT NULL DEFAULT 'done' CHECK (status IN ('done','cancelled')), created_by INTEGER, created_at TEXT NOT NULL, txk TEXT UNIQUE)`,
    `CREATE INDEX IF NOT EXISTS ix_claim_entries ON claim_entries (org_id, write_off_id)`,
    `CREATE INDEX IF NOT EXISTS ix_wo_claims ON write_offs (org_id, mode, status)`,
  ],
  /* WhatsApp bot (src/wabot.js): customers write to SmartTrader's WhatsApp number and get their hisab, bills and pay link.
     parties.phone10 (last 10 digits, kept by triggers) finds a customer by mobile; wa_optout stops automatic reminders;
     orgs.wa_bot / bot_code (the code in the shop's QR link); wa_contacts: per mobile, the shop it is talking to and
     when it last wrote (replies are free for 24 hours); wa_messages: what was said either way, for the shop's inbox. */
  28: [
    `ALTER TABLE parties ADD COLUMN phone10 TEXT DEFAULT ''`,
    `ALTER TABLE parties ADD COLUMN wa_optout INTEGER NOT NULL DEFAULT 0`,
    `UPDATE parties SET phone10 = substr(replace(replace(replace(replace(replace(replace(COALESCE(phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), '.', ''), -10)
       WHERE COALESCE(phone, '') != ''`,
    `CREATE INDEX IF NOT EXISTS ix_parties_phone10 ON parties (phone10) WHERE phone10 != ''`,
    `CREATE TRIGGER IF NOT EXISTS tr_parties_phone10_i AFTER INSERT ON parties BEGIN
       UPDATE parties SET phone10 = substr(replace(replace(replace(replace(replace(replace(COALESCE(NEW.phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), '.', ''), -10) WHERE id = NEW.id;
     END`,
    `CREATE TRIGGER IF NOT EXISTS tr_parties_phone10_u AFTER UPDATE OF phone ON parties BEGIN
       UPDATE parties SET phone10 = substr(replace(replace(replace(replace(replace(replace(COALESCE(NEW.phone, ''), ' ', ''), '-', ''), '+', ''), '(', ''), ')', ''), '.', ''), -10) WHERE id = NEW.id;
     END`,
    `ALTER TABLE orgs ADD COLUMN wa_bot INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE orgs ADD COLUMN bot_code TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_orgs_bot_code ON orgs (bot_code) WHERE bot_code IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS wa_contacts (phone TEXT PRIMARY KEY, org_id INTEGER, party_id INTEGER, choices TEXT, last_in TEXT, last_out TEXT, updated_at TEXT NOT NULL)`,
    `CREATE TABLE IF NOT EXISTS wa_messages (id INTEGER PRIMARY KEY, org_id INTEGER, party_id INTEGER, phone TEXT NOT NULL, dir TEXT NOT NULL CHECK (dir IN ('in','out')),
       body TEXT NOT NULL DEFAULT '', kind TEXT NOT NULL DEFAULT '', wamid TEXT, handled INTEGER NOT NULL DEFAULT 0, by_user INTEGER, at TEXT NOT NULL)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_wa_wamid ON wa_messages (wamid) WHERE wamid IS NOT NULL`,
    `CREATE INDEX IF NOT EXISTS ix_wa_org ON wa_messages (org_id, phone, id)`,
    `CREATE INDEX IF NOT EXISTS ix_wa_at ON wa_messages (at)`,
  ],
  // Drive backup (src/gdrive.js): the readable Excel copy (on unless turned off), the newest files and whether Google's checksum matched
  29: [
    `ALTER TABLE drive_links ADD COLUMN excel INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE drive_links ADD COLUMN last_file_id TEXT`,
    `ALTER TABLE drive_links ADD COLUMN last_excel_id TEXT`,
    `ALTER TABLE drive_links ADD COLUMN last_checked INTEGER`,
    // the newest download of a full backup (file, Excel or the app's folder backup), for the Today reminder
    `ALTER TABLE orgs ADD COLUMN backup_at TEXT`,
  ],
  /* recurring bills (src/recurring.js): the schedule's own customer and lines (JSON, rupees), its note, how the new bill
     reaches the customer (auto / ask / off) and whether the newest one did, and a yearly price rise */
  30: [
    `ALTER TABLE recurring ADD COLUMN party_id INTEGER`,
    `ALTER TABLE recurring ADD COLUMN lines TEXT`,
    `ALTER TABLE recurring ADD COLUMN notes TEXT`,
    `ALTER TABLE recurring ADD COLUMN send TEXT NOT NULL DEFAULT 'ask'`,
    `ALTER TABLE recurring ADD COLUMN sent INTEGER NOT NULL DEFAULT 1`,
    `ALTER TABLE recurring ADD COLUMN raise_pct REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE recurring ADD COLUMN raise_on TEXT`,
    `CREATE INDEX IF NOT EXISTS ix_recurring_org ON recurring (org_id, sent)`,
  ],
  /* online orders (src/channels.js): returns made from a marketplace's refund rows (once per credit note / order line),
     and the marketplace payouts posted (once per settlement) */
  31: [
    `CREATE TABLE IF NOT EXISTS channel_returns (org_id INTEGER NOT NULL, channel TEXT NOT NULL, ret_key TEXT NOT NULL, order_id TEXT, doc_id INTEGER,
      created_at TEXT NOT NULL, PRIMARY KEY (org_id, channel, ret_key))`,
    `CREATE TABLE IF NOT EXISTS mkt_settlements (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, channel TEXT NOT NULL, settlement_id TEXT NOT NULL, start_date TEXT,
      end_date TEXT, deposit_date TEXT, total INTEGER NOT NULL DEFAULT 0, sales INTEGER NOT NULL DEFAULT 0, fees INTEGER NOT NULL DEFAULT 0, tcs INTEGER NOT NULL DEFAULT 0,
      tds INTEGER NOT NULL DEFAULT 0, other INTEGER NOT NULL DEFAULT 0, orders INTEGER NOT NULL DEFAULT 0, account_id INTEGER, created_by INTEGER, created_at TEXT NOT NULL,
      UNIQUE (org_id, channel, settlement_id))`,
  ],
  // bank reconciliation (src/bankrec.js): an entry in the books the bank statement has shown, with the bank's date
  32: [
    `CREATE TABLE IF NOT EXISTS bank_clear (line_id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, account_id INTEGER NOT NULL, bank_date TEXT NOT NULL, stmt_key TEXT,
      cleared_by INTEGER, cleared_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_bank_clear ON bank_clear (org_id, account_id, bank_date)`,
  ],
  /* fixed assets and their depreciation by year (src/assets.js); TDS kept back on a payment or receipt, and the TDS
     challans paid to the government (src/tds.js) */
  33: [
    `CREATE TABLE IF NOT EXISTS fixed_assets (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT NOT NULL DEFAULT 'other', bought_on TEXT NOT NULL,
      cost INTEGER NOT NULL, method TEXT NOT NULL DEFAULT 'wdv', rate REAL, life_years REAL, salvage INTEGER NOT NULL DEFAULT 0, opening_dep INTEGER NOT NULL DEFAULT 0,
      sold_on TEXT, sold_for INTEGER, notes TEXT DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_fixed_assets_org ON fixed_assets (org_id)`,
    `CREATE TABLE IF NOT EXISTS asset_dep (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, asset_id INTEGER NOT NULL, fy TEXT NOT NULL, amount INTEGER NOT NULL,
      created_at TEXT NOT NULL, UNIQUE (asset_id, fy))`,
    `CREATE INDEX IF NOT EXISTS ix_asset_dep_org ON asset_dep (org_id, fy)`,
    `CREATE TABLE IF NOT EXISTS dep_runs (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, fy TEXT NOT NULL, total INTEGER NOT NULL, created_by INTEGER, created_at TEXT NOT NULL,
      UNIQUE (org_id, fy))`,
    `ALTER TABLE payments ADD COLUMN tds INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE payments ADD COLUMN tds_section TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS tds_challans (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, date TEXT NOT NULL, amount INTEGER NOT NULL, challan_no TEXT DEFAULT '',
      section TEXT DEFAULT '', account_id INTEGER, notes TEXT DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_tds_challans_org ON tds_challans (org_id, date)`,
    `CREATE INDEX IF NOT EXISTS ix_accounts_sys ON accounts (org_id, sys)`,
  ],
  /* MRP billing: an item's sale price may be typed with GST in it (kept here without GST, to a hundredth of a paisa) */
  34: [
    `ALTER TABLE items ADD COLUMN price_incl INTEGER NOT NULL DEFAULT 0`,
  ],
  /* security & privacy (src/security.js): two-step sign-in, the sign-in history, closing a business */
  35: [
    `ALTER TABLE users ADD COLUMN totp_secret TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN totp_on INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN totp_last INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN totp_backup TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN require_2fa INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE orgs ADD COLUMN close_after TEXT NOT NULL DEFAULT ''`,
    `CREATE TABLE IF NOT EXISTS logins (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, user_id INTEGER, email TEXT DEFAULT '', at TEXT NOT NULL,
       ip TEXT DEFAULT '', ua TEXT DEFAULT '', ok INTEGER NOT NULL, how TEXT DEFAULT '')`,
    `CREATE INDEX IF NOT EXISTS ix_logins_org ON logins (org_id, id)`,
  ],
  /* wholesale prices: a second price per item (from a quantity, or for wholesale customers), and each customer's price list */
  36: [
    `ALTER TABLE items ADD COLUMN wholesale_price INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE items ADD COLUMN wholesale_min REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE parties ADD COLUMN price_level TEXT NOT NULL DEFAULT ''`,
  ],
  /* online catalogue: a public rate list per business (opt-in, its own link), and items left out of it */
  37: [
    `ALTER TABLE orgs ADD COLUMN shop_token TEXT`,
    `ALTER TABLE orgs ADD COLUMN shop TEXT NOT NULL DEFAULT '{}'`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ix_orgs_shop ON orgs (shop_token)`,
    `ALTER TABLE items ADD COLUMN shop_hide INTEGER NOT NULL DEFAULT 0`,
  ],
  /* loyalty points: the business's rules, and a ledger of every point earned, used or given back (src/loyalty.js) */
  38: [
    `ALTER TABLE orgs ADD COLUMN loyalty TEXT NOT NULL DEFAULT '{}'`,
    `CREATE TABLE IF NOT EXISTS loyalty_points (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, party_id INTEGER NOT NULL, doc_id INTEGER,
      date TEXT NOT NULL, points INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_loyalty_party ON loyalty_points (org_id, party_id)`,
    `CREATE INDEX IF NOT EXISTS ix_loyalty_doc ON loyalty_points (doc_id)`,
  ],
  /* restaurant tables and KOT (src/dine.js): one open order per table, its items under numbered kitchen tickets */
  39: [
    `CREATE TABLE IF NOT EXISTS dine_tables (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, name TEXT NOT NULL, area TEXT NOT NULL DEFAULT '',
      seats INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_dine_tables ON dine_tables (org_id, name)`,
    `CREATE TABLE IF NOT EXISTS dine_orders (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, table_id INTEGER NOT NULL, status TEXT NOT NULL,
      opened_at TEXT NOT NULL, opened_by INTEGER, guests INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', doc_id INTEGER, closed_at TEXT)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_dine_open ON dine_orders (table_id) WHERE status IN ('open', 'billing')`,
    `CREATE INDEX IF NOT EXISTS ix_dine_orders ON dine_orders (org_id, status)`,
    `CREATE TABLE IF NOT EXISTS kots (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, order_id INTEGER NOT NULL, number INTEGER NOT NULL, day TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'kot', created_at TEXT NOT NULL, created_by INTEGER, txk TEXT)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_kots_day ON kots (org_id, day, number)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_kots_txk ON kots (txk)`,
    `CREATE INDEX IF NOT EXISTS ix_kots_order ON kots (order_id)`,
    `CREATE TABLE IF NOT EXISTS dine_lines (id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL, item_id INTEGER, name TEXT NOT NULL, qty REAL NOT NULL,
      rate INTEGER NOT NULL, incl INTEGER NOT NULL DEFAULT 0, gst_rate REAL NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', kot_id INTEGER,
      status TEXT NOT NULL DEFAULT 'ok', void_kot_id INTEGER, void_reason TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by INTEGER)`,
    `CREATE INDEX IF NOT EXISTS ix_dine_lines ON dine_lines (order_id)`,
  ],
  /* exports: an invoice in a foreign currency at a rupee rate, with or without IGST (LUT), and its shipping bill; the buyer's country; the LUT number */
  40: [
    `ALTER TABLE docs ADD COLUMN currency TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN fx_rate REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE docs ADD COLUMN export_type TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN port_code TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN sb_no TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN sb_date TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE parties ADD COLUMN country TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN lut TEXT NOT NULL DEFAULT ''`,
  ],
  /* saved dashboards (src/widgets.js): each user's own, the ones the owner shares, and which one opens first for each user */
  41: [
    `CREATE TABLE IF NOT EXISTS dashboards (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, user_id INTEGER NOT NULL, name TEXT NOT NULL,
      layout TEXT NOT NULL DEFAULT '{}', shared INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_dashboards ON dashboards (org_id, user_id)`,
    `CREATE TABLE IF NOT EXISTS dash_pick (org_id INTEGER NOT NULL, user_id INTEGER NOT NULL, dash_id INTEGER NOT NULL, PRIMARY KEY (org_id, user_id)) WITHOUT ROWID`,
  ],
  /* orders & dispatch (src/dispatch.js): the owner's set-up, COD / prepaid, confirmation, courier and tracking number.
     Delivery notes made before this are taken as delivered, so the Dispatch Desk starts clean. */
  42: [
    `ALTER TABLE orgs ADD COLUMN workflow TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE docs ADD COLUMN pay_mode TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN ship TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN courier TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN awb TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE docs ADD COLUMN ship_at TEXT NOT NULL DEFAULT ''`,
    `UPDATE docs SET ship = 'delivered' WHERE type = 'DN' AND ship = ''`,
    `CREATE INDEX IF NOT EXISTS ix_docs_ship ON docs (org_id, type, ship)`,
  ],
  /* business type & menu (src/setup.js); a second unit per item (1 Box = 12 Pcs) remembered on bill lines for printing;
     repair / service job cards (src/jobs.js) */
  43: [
    `ALTER TABLE orgs ADD COLUMN setup TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE items ADD COLUMN alt_unit TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE items ADD COLUMN alt_factor REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE doc_lines ADD COLUMN uom TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE doc_lines ADD COLUMN uom_factor REAL NOT NULL DEFAULT 0`,
    `CREATE TABLE IF NOT EXISTS job_cards (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, number TEXT NOT NULL, date TEXT NOT NULL,
       party_id INTEGER NOT NULL, device TEXT NOT NULL DEFAULT '', serial TEXT NOT NULL DEFAULT '', problem TEXT NOT NULL DEFAULT '',
       accessories TEXT NOT NULL DEFAULT '', condition TEXT NOT NULL DEFAULT '', estimate INTEGER NOT NULL DEFAULT 0, advance INTEGER NOT NULL DEFAULT 0,
       promised TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'received', tech TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
       inv_id INTEGER, created_by INTEGER, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE (org_id, number))`,
    `CREATE INDEX IF NOT EXISTS ix_jobs ON job_cards (org_id, status, date)`,
  ],
  /* statutory payroll (src/payroll.js): PF / ESI / professional tax per person, the month's challans; courier booking
     through Shiprocket (src/courier.js): the connection (password and token sealed) and each parcel's booking */
  44: [
    `ALTER TABLE staff ADD COLUMN pf INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE staff ADD COLUMN uan TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE staff ADD COLUMN esi INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE staff ADD COLUMN esi_no TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE staff ADD COLUMN pt INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE staff ADD COLUMN wage_pct REAL NOT NULL DEFAULT 50`,
    `ALTER TABLE staff ADD COLUMN eps INTEGER NOT NULL DEFAULT 1`,
    `CREATE TABLE IF NOT EXISTS stat_challans (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('pf','esi','pt')), month TEXT NOT NULL,
       date TEXT NOT NULL, amount INTEGER NOT NULL, account_id INTEGER, ref TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'done',
       created_by INTEGER, created_at TEXT NOT NULL, txk TEXT)`,
    `CREATE INDEX IF NOT EXISTS ix_stat_challans ON stat_challans (org_id, month)`,
    `CREATE TABLE IF NOT EXISTS courier_links (org_id INTEGER PRIMARY KEY, provider TEXT NOT NULL, email TEXT NOT NULL, secret_enc TEXT NOT NULL,
       token_enc TEXT, token_at TEXT, pickup TEXT NOT NULL DEFAULT '', pickup_pin TEXT NOT NULL DEFAULT '', created_by INTEGER, created_at TEXT NOT NULL)`,
    `ALTER TABLE docs ADD COLUMN ship_ref TEXT NOT NULL DEFAULT ''`,
  ],
  /* once_guard never keeps a row: a write that must happen only once (cancel, void, sell, reverse) starts with
     INSERT INTO once_guard SELECT NULL WHERE <it was already done>, so a second tap or a second person a moment later
     makes the whole write fail and nothing is kept (src/engine.js onceGuard) */
  45: [
    `CREATE TABLE IF NOT EXISTS once_guard (k TEXT NOT NULL)`,
  ],
  /* professional tax by the state's slab (pt_auto; gender for Maharashtra's women slab), income tax on salary (PAN,
     tds_mode '' | 'auto' (new regime) | 'fixed' with tds_fixed paise a month) */
  46: [
    `ALTER TABLE staff ADD COLUMN pt_auto INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE staff ADD COLUMN gender TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE staff ADD COLUMN pan TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE staff ADD COLUMN tds_mode TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE staff ADD COLUMN tds_fixed INTEGER NOT NULL DEFAULT 0`,
  ],
  /* picking by scan (src/picking.js): pieces of a sales-order line picked and not yet on a delivery note; who packed a
     delivery note and when (the packing confirmation before dispatch) */
  47: [
    `ALTER TABLE doc_lines ADD COLUMN picked_qty REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE docs ADD COLUMN packed_by INTEGER`,
    `ALTER TABLE docs ADD COLUMN packed_at TEXT`,
  ],
  /* QR table ordering (src/dine.js): each table's own QR link, the shop's switch for it, what guests ask for (an order the
     staff accept into a KOT, or help: water, the bill) and where each KOT is in the kitchen (new, cooking, ready, served).
     KOTs made before this are taken as served, so the kitchen screen starts clean. */
  48: [
    `ALTER TABLE dine_tables ADD COLUMN qr_token TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_dine_qr ON dine_tables (qr_token)`,
    `ALTER TABLE orgs ADD COLUMN dine TEXT NOT NULL DEFAULT '{}'`,
    `ALTER TABLE kots ADD COLUMN kstatus TEXT NOT NULL DEFAULT 'new'`,
    `ALTER TABLE kots ADD COLUMN kstatus_at TEXT`,
    `UPDATE kots SET kstatus = 'served' WHERE kstatus_at IS NULL`,
    `CREATE TABLE IF NOT EXISTS dine_requests (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, table_id INTEGER NOT NULL, kind TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'new', lines TEXT NOT NULL DEFAULT '[]', what TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
      guest TEXT NOT NULL DEFAULT '', token_hash TEXT NOT NULL, created_at TEXT NOT NULL, handled_by INTEGER, handled_at TEXT,
      reason TEXT NOT NULL DEFAULT '', kot_id INTEGER)`,
    `CREATE INDEX IF NOT EXISTS ix_dine_requests ON dine_requests (org_id, status)`,
    `CREATE INDEX IF NOT EXISTS ix_dine_requests_table ON dine_requests (table_id, status)`,
  ],
  /* paying at the table (src/dine.js): a guest's "paid by UPI" carries the amount; the bill it became */
  49: [
    `ALTER TABLE dine_requests ADD COLUMN amount REAL NOT NULL DEFAULT 0`,
    `ALTER TABLE dine_requests ADD COLUMN doc_id INTEGER`,
  ],
  /* when a KOT was first marked ready in the kitchen (the owner's kitchen time) */
  50: [
    `ALTER TABLE kots ADD COLUMN ready_at TEXT`,
  ],
  /* restaurant menu: a veg / non-veg / egg mark, and "sold out" for one day (the date it ran out; it comes back by itself
     the next day); the kitchen display link's token in its own indexed column instead of a scan of every shop's settings */
  51: [
    `ALTER TABLE items ADD COLUMN food TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE items ADD COLUMN sold_out TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN kd_token TEXT`,
    `UPDATE orgs SET kd_token = json_extract(dine, '$.kt') WHERE dine LIKE '%"kt":"%' AND json_valid(dine)`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_orgs_kd_token ON orgs (kd_token) WHERE kd_token IS NOT NULL AND kd_token != ''`,
  ],
  /* paying the table online through the shop's own Razorpay (src/dinepay.js): its sealed keys, the webhook's address token,
     and the Payment Link a guest's payment went through */
  52: [
    `ALTER TABLE orgs ADD COLUMN rzp TEXT`,
    `ALTER TABLE orgs ADD COLUMN rzp_token TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_orgs_rzp_token ON orgs (rzp_token) WHERE rzp_token IS NOT NULL`,
    `ALTER TABLE dine_requests ADD COLUMN pg_ref TEXT`,
    `CREATE INDEX IF NOT EXISTS ix_dine_requests_pg ON dine_requests (org_id, pg_ref) WHERE pg_ref IS NOT NULL`,
  ],
  /* the online catalogue (src/shop.js): a photo per product, and orders customers place from the catalogue link */
  53: [
    `CREATE TABLE IF NOT EXISTS shop_photos (org_id INTEGER NOT NULL, gkey TEXT NOT NULL, data BLOB NOT NULL, mime TEXT NOT NULL, v INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (org_id, gkey))`,
    `CREATE TABLE IF NOT EXISTS shop_orders (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, lines TEXT NOT NULL, name TEXT NOT NULL, phone TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', total REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'new', reason TEXT NOT NULL DEFAULT '',
      doc_id INTEGER, party_id INTEGER, handled_by INTEGER, handled_at TEXT, created_at TEXT NOT NULL)`,
    `CREATE INDEX IF NOT EXISTS ix_shop_orders ON shop_orders (org_id, status, id)`,
  ],
  // e-way bill: distance and the date it is valid to (worked out from the date and distance), for the expiry list
  54: [
    `ALTER TABLE docs ADD COLUMN ewb_km INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE docs ADD COLUMN ewb_valid TEXT NOT NULL DEFAULT ''`,
  ],
  // free trial: the day it ends (cleared once a plan is paid), and which trial e-mails went ('d3,d1,d0,offer')
  55: [
    `ALTER TABLE orgs ADD COLUMN trial_end TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN trial_mail TEXT NOT NULL DEFAULT ''`,
    `UPDATE orgs SET msg_lang = 'en' WHERE msg_lang = 'hl'`,
    `UPDATE parties SET lang = 'en' WHERE lang = 'hl'`,
    `UPDATE orgs SET trial_end = plan_until WHERE plan = 'growth' AND plan_until != '' AND id NOT IN (SELECT org_id FROM billing_orders WHERE status = 'paid' AND plan != 'test')`,
  ],
  // refer & earn: each business has an invite code; a business that joined by one remembers who invited it,
  // and the inviter's free month is given once, when the invited business first pays
  56: [
    `ALTER TABLE orgs ADD COLUMN ref_code TEXT`,
    `ALTER TABLE orgs ADD COLUMN referred_by INTEGER`,
    `ALTER TABLE orgs ADD COLUMN ref_rewarded INTEGER NOT NULL DEFAULT 0`,
    `UPDATE orgs SET ref_code = lower(hex(randomblob(4))) WHERE ref_code IS NULL`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ix_orgs_ref ON orgs (ref_code)`,
  ],
  // the try-without-sign-up demo: a throwaway business (no trial e-mails, no invite rewards, no plans to buy), deleted after a day
  57: [
    `ALTER TABLE orgs ADD COLUMN demo INTEGER NOT NULL DEFAULT 0`,
  ],
  /* which screens each person opens, counted per day (screen names only, nothing typed): the menu puts a person's
     own most-used screens first, and the owner sees which parts of the app the shop really uses. Kept 120 days. */
  58: [
    `CREATE TABLE IF NOT EXISTS usage_daily (org_id INTEGER NOT NULL, user_id INTEGER NOT NULL, screen TEXT NOT NULL, day TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0,
       PRIMARY KEY (org_id, user_id, screen, day))`,
    `CREATE INDEX IF NOT EXISTS ix_usage_day ON usage_daily (day)`,
  ],
  /* messages at the right moment (src/worker.js runLifeMails): an offer window any step can open (offer_until,
     offer_kind), the steps already mailed (life_mail), the owner's own choice to get offers (mkt_ok, off unless
     ticked) and the link that stops these e-mails without a login (mail_token) */
  59: [
    `ALTER TABLE orgs ADD COLUMN offer_until TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN offer_kind TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE orgs ADD COLUMN life_mail TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE users ADD COLUMN mkt_ok INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE users ADD COLUMN mail_token TEXT`,
    `ALTER TABLE users ADD COLUMN mail_off INTEGER NOT NULL DEFAULT 0`,
  ],
  /* WhatsApp offers (src/worker.js "WhatsApp offers"): the shop's own offers to customers who agreed. offers_ok: 1 agreed,
     -1 said no, 0 not asked; offers_by: 'customer' (on their own link) or 'shop' (a yes given in person); offers_token:
     the customer's private yes/no link (/o/<token>); offer_sent_at: the last offer sent, for the one-a-week rule */
  60: [
    `ALTER TABLE parties ADD COLUMN offers_ok INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE parties ADD COLUMN offers_at TEXT`,
    `ALTER TABLE parties ADD COLUMN offers_by TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE parties ADD COLUMN offers_token TEXT`,
    `ALTER TABLE parties ADD COLUMN offer_sent_at TEXT`,
    `CREATE UNIQUE INDEX IF NOT EXISTS ux_parties_offers_token ON parties (offers_token) WHERE offers_token IS NOT NULL`,
    `CREATE TABLE IF NOT EXISTS offers (id INTEGER PRIMARY KEY, org_id INTEGER NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
       code TEXT NOT NULL DEFAULT '', valid_till TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL, created_by INTEGER)`,
    `CREATE INDEX IF NOT EXISTS ix_offers_org ON offers (org_id, id)`,
    `CREATE TABLE IF NOT EXISTS offer_sends (offer_id INTEGER NOT NULL, party_id INTEGER NOT NULL, sent_at TEXT NOT NULL, PRIMARY KEY (offer_id, party_id))`,
  ],
  /* automatic WhatsApp offers (src/autowa.js runAutoOffers): an offer sent by itself from send_on, to everyone who agreed or only
     to those who have not bought for 30 / 60 days; auto_note says how far it got; offer_sends.via 'tap' or 'auto' */
  61: [
    `ALTER TABLE offers ADD COLUMN auto INTEGER NOT NULL DEFAULT 0`,
    `ALTER TABLE offers ADD COLUMN send_on TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE offers ADD COLUMN audience TEXT NOT NULL DEFAULT 'all'`,
    `ALTER TABLE offers ADD COLUMN auto_note TEXT NOT NULL DEFAULT ''`,
    `ALTER TABLE offer_sends ADD COLUMN via TEXT NOT NULL DEFAULT 'tap'`,
  ],
};

const ATOMIC = [6, 7, 9];

export async function migrate(db) {
  let version = 0;
  const row = await db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name='meta'`).first();
  if (row) {
    const v = await db.prepare(`SELECT v FROM meta WHERE k='schema_version'`).first();
    version = v ? +v.v : 0;
    if (version >= SCHEMA_VERSION) return false;
  }
  if (version < 1) { await db.batch(SCHEMA.map((sql) => db.prepare(sql))); version = 1; }
  for (let v = version + 1; v <= SCHEMA_VERSION; v++) {
    if (ATOMIC.includes(v)) {
      try { await db.batch((MIGRATIONS[v] || []).map((sql) => db.prepare(sql))); } catch (e) {
        const now = await db.prepare(`SELECT v FROM meta WHERE k='schema_version'`).first();   // another request ran it first?
        if (!now || +now.v < v) throw e;
      }
    } else for (const sql of MIGRATIONS[v] || []) {
      try { await db.prepare(sql).run(); } catch (e) {
        if (!/duplicate column/i.test(String(e && e.message))) throw e;   // another request got there first
      }
    }
    await db.prepare(`INSERT INTO meta (k, v) VALUES ('schema_version', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`).bind(String(v)).run();
  }
  return true;
}
