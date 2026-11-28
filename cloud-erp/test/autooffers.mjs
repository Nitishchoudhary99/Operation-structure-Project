/* Automatic WhatsApp offers (runAutoOffers in src/autowa.js) on a small in-memory database and a stand-in WhatsApp API:
   who gets the offer by itself, once, and who never does.   node test/autooffers.mjs */
import { DatabaseSync } from 'node:sqlite';
import { runAutoOffers, offerDetails } from '../src/autowa.js';
import { today, addDays } from '../src/lib.js';
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name + (info ? '  ' + info : '')); } };
const sq = new DatabaseSync(':memory:');
const st = (sql) => ({ bind: (...a) => ({
  all: async () => ({ results: sq.prepare(sql).all(...a) }), first: async () => sq.prepare(sql).get(...a) || null,
  run: async () => ({ meta: { changes: sq.prepare(sql).run(...a).changes } }) }) });
const DB = { prepare: st, batch: async (l) => { for (const x of l) await x.run(); } };
sq.exec(`CREATE TABLE orgs (id INTEGER PRIMARY KEY, name TEXT, plan TEXT, plan_until TEXT DEFAULT '', trial_end TEXT DEFAULT '', created_at TEXT, demo INT DEFAULT 0, msg_lang TEXT DEFAULT 'en');
  CREATE TABLE parties (id INTEGER PRIMARY KEY, org_id INT, name TEXT, kind TEXT DEFAULT 'customer', phone TEXT DEFAULT '', lang TEXT DEFAULT '', wa_optout INT DEFAULT 0,
    offers_ok INT DEFAULT 0, offers_at TEXT, offers_by TEXT DEFAULT '', offers_token TEXT, offer_sent_at TEXT);
  CREATE TABLE offers (id INTEGER PRIMARY KEY, org_id INT, title TEXT, body TEXT, code TEXT DEFAULT '', valid_till TEXT DEFAULT '', created_at TEXT, created_by INT,
    auto INT DEFAULT 0, send_on TEXT DEFAULT '', audience TEXT DEFAULT 'all', auto_note TEXT DEFAULT '');
  CREATE TABLE offer_sends (offer_id INT, party_id INT, sent_at TEXT, via TEXT DEFAULT 'tap', PRIMARY KEY (offer_id, party_id));
  CREATE TABLE docs (id INTEGER PRIMARY KEY, org_id INT, party_id INT, type TEXT, status TEXT DEFAULT 'unpaid', date TEXT);
  CREATE TABLE wa_contacts (phone TEXT PRIMARY KEY, org_id INT, party_id INT, choices TEXT, last_in TEXT, last_out TEXT, updated_at TEXT);
  CREATE TABLE wa_messages (id INTEGER PRIMARY KEY, org_id INT, party_id INT, phone TEXT, dir TEXT, body TEXT, kind TEXT, handled INT, at TEXT);`);
const t = today(), iso = (d) => d + 'T10:00:00.000Z';
const growth = { plan: 'growth', plan_until: addDays(t, 300) };
sq.prepare(`INSERT INTO orgs (id, name, plan, plan_until, created_at) VALUES (1, 'Sharma Sweets', ?, ?, ?)`).run(growth.plan, growth.plan_until, iso(addDays(t, -200)));
sq.prepare(`INSERT INTO orgs (id, name, plan, plan_until, created_at) VALUES (2, 'Free Shop', 'free', '', ?)`).run(iso(addDays(t, -200)));
const party = (id, org, name, o = {}) => sq.prepare(`INSERT INTO parties (id, org_id, name, kind, phone, wa_optout, offers_ok, offers_token, offer_sent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  .run(id, org, name, o.kind || 'customer', o.phone === undefined ? '98765000' + String(id).padStart(2, '0') : o.phone, o.stop ? 1 : 0, o.ok === undefined ? 1 : o.ok, 'ab'.repeat(12).slice(0, 22) + String(id).padStart(2, '0'), o.sent || null);
party(1, 1, 'Asha');                                  // agreed: gets it
party(2, 1, 'Bablu', { ok: 0 });                      // never asked: never
party(3, 1, 'Chhotu', { ok: -1 });                    // said no: never
party(4, 1, 'Dinesh', { stop: 1 });                   // replied STOP: never automatically
party(5, 1, 'Esha', { sent: iso(addDays(t, -2)) });   // got an offer 2 days ago: waits
party(6, 1, 'Supplier Co', { kind: 'supplier' });     // supplier: never
party(7, 1, 'Farhan', { phone: '' });                 // no mobile: not in the list
party(8, 1, 'Gita');                                  // agreed, bought yesterday: not in the "come back" offer
sq.prepare(`INSERT INTO docs (org_id, party_id, type, date) VALUES (1, 8, 'INV', ?)`).run(addDays(t, -1));
party(9, 2, 'Free Customer');                         // Free plan shop: no automatic offers
const off = (id, org, o = {}) => sq.prepare(`INSERT INTO offers (id, org_id, title, body, code, valid_till, created_at, auto, send_on, audience) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
  .run(id, org, o.title || 'Diwali sale: 10% off', o.body || 'On all sweets.\nPick up from the shop.', o.code || 'DIWALI10', o.till || '', iso(t), o.auto === undefined ? 1 : o.auto, o.on || t, o.aud || 'all');
off(1, 1);                                            // automatic, from today
off(2, 2);                                            // automatic on a Free plan shop
off(3, 1, { on: addDays(t, 2), title: 'Later' });     // starts in two days
off(4, 1, { auto: 0, title: 'Manual' });              // one tap each: never automatic
const calls = [];
globalThis.fetch = async (url, init) => { const b = JSON.parse(init.body); calls.push({ url: String(url), auth: init.headers.Authorization, ...b }); return Response.json({ messages: [{ id: 'wamid.' + calls.length }] }); };
const env = { DB, WHATSAPP_TOKEN: 'tok', WHATSAPP_PHONE_ID: '123', WHATSAPP_API: 'https://wa.test/v21.0', APP_URL: 'https://erp.docbrisk.com' };
check('nothing goes without the WhatsApp secrets', (await runAutoOffers({ DB }, { force: true })).due === 0 && calls.length === 0);
const r = await runAutoOffers(env, { force: true });
const to = (n) => calls.filter((c) => c.to === n);
check('only the two who agreed and are free this week get it (Asha, Gita), once each', calls.length === 2 && to('919876500001').length === 1 && to('919876500008').length === 1, JSON.stringify(calls.map((c) => c.to)));
const c1 = calls[0] || { template: { components: [{ parameters: [] }] } };
const params = c1.template.components[0].parameters.map((p) => p.text);
check('it is the approved offer template, with customer, shop, title, details and her own link', c1.template.name === 'shop_offer' && params[0] === 'Asha' && params[1] === 'Sharma Sweets'
  && params[2] === 'Diwali sale: 10% off' && /Code: DIWALI10/.test(params[3]) && /^https:\/\/erp\.docbrisk\.com\/o\/[0-9a-f]{24}$/.test(params[4]), JSON.stringify(c1.template));
check('the details are one line (WhatsApp refuses new lines in a parameter)', !/\n/.test(params[3] || '\n'));
check('it is recorded as sent automatically, and the week rule starts', sq.prepare(`SELECT via FROM offer_sends WHERE offer_id = 1 AND party_id = 1`).get()?.via === 'auto'
  && !!sq.prepare(`SELECT offer_sent_at FROM parties WHERE id = 1`).get().offer_sent_at);
check('the offer says how far it got', /2 sent so far/.test(sq.prepare(`SELECT auto_note FROM offers WHERE id = 1`).get().auto_note) && /1 wait for their week/.test(sq.prepare(`SELECT auto_note FROM offers WHERE id = 1`).get().auto_note),
  sq.prepare(`SELECT auto_note FROM offers WHERE id = 1`).get().auto_note);
check('a Free plan shop sends nothing by itself, and is told why', to('919876500009').length === 0 && /Growth or Business plan/.test(sq.prepare(`SELECT auto_note FROM offers WHERE id = 2`).get().auto_note));
check('an offer starting later and a one-tap offer send nothing', !calls.some((c) => (c.template.components[0].parameters[2] || {}).text === 'Later' || (c.template.components[0].parameters[2] || {}).text === 'Manual'));
const before = calls.length; await runAutoOffers(env, { force: true });
check('the next run sends nothing new (once per customer, one a week)', calls.length === before, `${before} -> ${calls.length}`);
// a "come back" offer: only customers with no bill in 30 days
sq.prepare(`UPDATE parties SET offer_sent_at = NULL`).run();
sq.prepare(`UPDATE offers SET auto = 0`).run();             // only the new offer runs from here on
off(5, 1, { title: 'We miss you', aud: 'lapsed30' });
const b2 = calls.length; await runAutoOffers(env, { force: true });
const got5 = calls.slice(b2).filter((c) => c.template.components[0].parameters[2].text === 'We miss you').map((c) => c.to);
check('the come-back offer skips Gita, who bought yesterday', got5.includes('919876500001') && got5.includes('919876500005') && !got5.includes('919876500008'), JSON.stringify(got5));
// a customer who wrote in the last 24 hours gets it as free text
sq.prepare(`UPDATE parties SET offer_sent_at = NULL`).run();
sq.prepare(`UPDATE offers SET auto = 0`).run();
sq.prepare(`UPDATE wa_contacts SET last_in = ? WHERE phone = '919876500001'`).run(new Date().toISOString());
off(6, 1, { title: 'Combo' });
const b3 = calls.length; await runAutoOffers(env, { force: true });
const asha = calls.slice(b3).find((c) => c.to === '919876500001');
check('inside her 24 hours she gets it as free text, with the stop link', asha && asha.type === 'text' && /Combo/.test(asha.text.body) && /\/o\/[0-9a-f]{24}/.test(asha.text.body), JSON.stringify(asha));
// the month's cap
const env2 = { ...env, WHATSAPP_OFFER_CAP: '1' };
sq.prepare(`UPDATE parties SET offer_sent_at = NULL`).run();
sq.prepare(`UPDATE offers SET auto = 0`).run();
off(7, 1, { title: 'Capped' });
const b4 = calls.length; await runAutoOffers(env2, { force: true });
check("past the month's cap nothing more goes, and the shop is told", calls.length === b4 && /used up/.test(sq.prepare(`SELECT auto_note FROM offers WHERE id = 7`).get().auto_note));
{ const h = new Date(Date.now() + 5.5 * 3600e3).getUTCHours(), inHours = h >= 10 && h <= 18;
  sq.prepare(`UPDATE parties SET offer_sent_at = NULL`).run(); sq.prepare(`UPDATE offers SET auto = 0`).run(); off(8, 1, { title: 'Hours' });
  const b5 = calls.length; const rr = await runAutoOffers(env);
  check('without force it sends only between 10 am and 7 pm India time', inHours ? rr.due >= 1 : (rr.due === 0 && calls.length === b5), JSON.stringify([h, rr])); }
check('a long message is cut to 200 letters for the template', offerDetails({ body: 'x'.repeat(400), code: '', valid_till: '' }, 'en').length === 198);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
