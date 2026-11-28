/* Automatic payment reminders on WhatsApp, with no tap: for a business that turned it on (Growth plan and above), every
   morning (10:00 to 13:00 India time, a few at a time each hour) the customers the Vasooli schedule says are due today
   get the approved reminder template from SmartTrader's WhatsApp Business number, with a link to their bills and UPI.
   Each one sent goes into reminder_log (via 'auto'), so the schedule moves on and nobody gets two in a day.
   Needs the WHATSAPP_TOKEN and WHATSAPP_PHONE_ID secrets (Meta WhatsApp Cloud API) and an approved Utility template
   (README: "Automatic WhatsApp reminders"). WHATSAPP_API overrides the Graph address (tests). */
import { today, nowIso, addDays } from './lib.js';
import { randomHex } from './auth.js';
import { queue } from './vasooli.js';
import { hasFeature } from './saas.js';

export const waConfigured = (env) => !!(env.WHATSAPP_TOKEN && env.WHATSAPP_PHONE_ID);
const PER_ORG = 25, PER_RUN = 40;
const inr = (p) => '₹' + (Math.round(p) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });

/* a 10-digit Indian mobile (with or without +91 / 0) as WhatsApp wants it: 91XXXXXXXXXX */
export function waNumber(phone) {
  const d = String(phone || '').replace(/\D/g, '').replace(/^0+/, '');
  const n = d.length === 12 && d.startsWith('91') ? d.slice(2) : d;
  return /^[6-9]\d{9}$/.test(n) ? '91' + n : '';
}

/* one template message; the body has 4 parameters: customer, business, amount, link (name: another approved template
   with the same parameters, e.g. WHATSAPP_BILL_TEMPLATE for a new recurring bill) */
export async function sendReminder(env, to, lang, params, name) {
  const base = (env.WHATSAPP_API || 'https://graph.facebook.com/v21.0').replace(/\/$/, '');
  const code = lang === 'hi' ? env.WHATSAPP_LANG_HI || 'hi' : lang === 'en' ? env.WHATSAPP_LANG_EN || 'en' : env.WHATSAPP_LANG_HL || env.WHATSAPP_LANG_EN || 'en';
  const res = await fetch(`${base}/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template',
      template: { name: name || env.WHATSAPP_TEMPLATE || 'payment_reminder', language: { code },
        components: [{ type: 'body', parameters: params.map((t) => ({ type: 'text', text: String(t).slice(0, 200) })) }] } }),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* not json */ }
  if (!res.ok) throw new Error((data.error && data.error.message) || `WhatsApp said ${res.status}`);
  return data.messages && data.messages[0] ? data.messages[0].id : '';
}

/* a plain text message: allowed (and free) only within 24 hours of the customer's own last message to this number */
export async function sendText(env, to, body) {
  const base = (env.WHATSAPP_API || 'https://graph.facebook.com/v21.0').replace(/\/$/, '');
  const res = await fetch(`${base}/${env.WHATSAPP_PHONE_ID}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: true, body: String(body).slice(0, 4000) } }),
  });
  let data = {};
  try { data = await res.json(); } catch (e) { /* not json */ }
  if (!res.ok) throw new Error((data.error && data.error.message) || `WhatsApp said ${res.status}`);
  return data.messages && data.messages[0] ? data.messages[0].id : '';
}
/* the customer wrote to this number within the last 24 hours (minus a margin): text replies cost nothing */
export async function windowOpen(db, to) {
  const ct = await db.prepare(`SELECT last_in FROM wa_contacts WHERE phone = ?`).bind(to).first();
  return !!(ct && ct.last_in && Date.parse(ct.last_in) > Date.now() - 23.5 * 3600e3);
}
const REMIND_TEXT = {
  en: (n, s, a, l) => `*${s}*\nHello ${n}, ${a} is due. Your bills and UPI payment: ${l}\nReply HISAB for your account, STOP to stop reminders.`,
  hi: (n, s, a, l) => `*${s}*\nनमस्ते ${n} जी, आपके ${a} बाकी हैं। बिल और UPI से भुगतान: ${l}\nहिसाब के लिए HISAB लिखें, रिमाइंडर बंद करने के लिए STOP.`,
  hl: (n, s, a, l) => `*${s}*\nNamaste ${n} ji, aapke ${a} baaki hain. Bill aur UPI se payment: ${l}\nHisab ke liye HISAB likhein, reminder band karne ke liye STOP.`,
};

/* the customer's link: their oldest unpaid invoice, which lists the bill and the UPI button */
async function linkFor(env, org, partyId, base, lang) {
  const d = await env.DB.prepare(`SELECT id, share_token FROM docs WHERE org_id = ? AND party_id = ? AND type = 'INV' AND status IN ('unpaid','partial')
      ORDER BY COALESCE(due_date, date), id LIMIT 1`).bind(org.id, partyId).first();
  if (!d) return '';
  let tok = d.share_token;
  if (!tok) {
    await env.DB.prepare(`UPDATE docs SET share_token = ? WHERE id = ? AND share_token IS NULL`).bind(randomHex(12), d.id).run();
    tok = (await env.DB.prepare(`SELECT share_token FROM docs WHERE id = ?`).bind(d.id).first()).share_token;
  }
  return `${base}/i/${tok}${lang === 'hi' ? '?l=hi' : ''}`;
}

/* send today's reminders for one business; returns { sent, failed, skipped } */
export async function remindOrg(env, org, budget = PER_ORG) {
  const c = { db: env.DB, org, env };
  const t = today(), base = (env.APP_URL || 'https://erp.docbrisk.com').replace(/\/$/, '');
  const { results: done } = await env.DB.prepare(`SELECT DISTINCT party_id FROM reminder_log WHERE org_id = ? AND sent_at >= ?`).bind(org.id, addDays(t, -1) + 'T18:30:00Z').all();
  const already = new Set(done.map((r) => r.party_id));
  // customers who answered STOP get no automatic reminders
  const { results: off } = await env.DB.prepare(`SELECT id FROM parties WHERE org_id = ? AND wa_optout = 1`).bind(org.id).all();
  const stopped = new Set(off.map((r) => r.id));
  const out = { sent: 0, free: 0, failed: 0, skipped: 0, errors: [], complete: true };
  for (const r of await queue(c)) {
    if (out.sent + out.failed >= budget) { out.complete = false; break; }
    if (r.status !== 'due' || already.has(r.party_id)) continue;
    const to = waNumber(r.phone);
    if (!to || stopped.has(r.party_id)) { out.skipped++; continue; }
    const lang = (r.lang || org.msg_lang) === 'hi' ? 'hi' : 'en';   // no Hinglish
    try {
      const link = await linkFor(env, org, r.party_id, base, lang);
      // a customer who wrote to us in the last 24 hours gets it as a free text; the others get the (paid) approved template
      const free = await windowOpen(env.DB, to), body = (REMIND_TEXT[lang] || REMIND_TEXT.en)(r.name, org.name, inr(r.due * 100), link);
      if (free) await sendText(env, to, body); else await sendReminder(env, to, lang, [r.name, org.name, inr(r.due * 100), link]);
      const now = nowIso();
      await env.DB.batch([
        env.DB.prepare(`INSERT INTO reminder_log (org_id, party_id, step, via, lang, user_id, sent_at) VALUES (?, ?, ?, 'auto', ?, NULL, ?)`).bind(org.id, r.party_id, r.step ?? 0, lang, now),
        // the customer's answer to this reminder comes back to this shop (src/wabot.js)
        env.DB.prepare(`INSERT INTO wa_contacts (phone, org_id, party_id, last_out, updated_at) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(phone) DO UPDATE SET org_id = excluded.org_id, party_id = excluded.party_id, choices = NULL, last_out = excluded.last_out, updated_at = excluded.updated_at`)
          .bind(to, org.id, r.party_id, now, now),
        env.DB.prepare(`INSERT INTO wa_messages (org_id, party_id, phone, dir, body, kind, handled, at) VALUES (?, ?, ?, 'out', ?, 'reminder', 1, ?)`).bind(org.id, r.party_id, to, body, now),
      ]);
      out.sent++; if (free) out.free++;
    } catch (e) { out.failed++; if (out.errors.length < 3) out.errors.push(`${r.name}: ${e.message}`.slice(0, 160)); }
  }
  // a business with more to send than this run allows is picked up again next hour (the note then starts "more ")
  const note = `${out.complete ? t : 'more ' + t}: ${out.sent} sent${out.free ? ` (${out.free} free, inside the customer's 24 hours)` : ''}${out.failed ? `, ${out.failed} failed (${out.errors.join('; ')})` : ''}${out.skipped ? `, ${out.skipped} skipped (no mobile number or reminders stopped)` : ''}`;
  await env.DB.prepare(`UPDATE orgs SET auto_wa_note = ? WHERE id = ?`).bind(note.slice(0, 500), org.id).run();
  return out;
}

/* the hourly job: 10:00 to 13:00 India time, the businesses that turned it on, a few each run */
export async function runAutoReminders(env, { force = false } = {}) {
  if (!waConfigured(env)) return { due: 0 };
  const hour = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  if (!force && (hour < 10 || hour > 13)) return { due: 0 };
  const t = today();
  const { results: orgs } = await env.DB.prepare(`SELECT * FROM orgs WHERE auto_wa = 1 AND COALESCE(substr(auto_wa_note, 1, 10), '') != ? ORDER BY id LIMIT 20`).bind(t).all();
  let left = PER_RUN, sent = 0;
  for (const org of orgs) {
    if (left <= 0) break;
    if (!hasFeature(org, 'autowa')) continue;
    const r = await remindOrg(env, org, Math.min(PER_ORG, left));
    left -= r.sent + r.failed; sent += r.sent;
  }
  return { due: orgs.length, sent };
}

/* ---------- WhatsApp offers: who gets one, the message, and the automatic sender ----------
   An offer goes only to customers who agreed (parties.offers_ok = 1), with a mobile, not suppliers, at most one offer a week
   each (OFFER_GAP_DAYS); the audience 'lapsed30' / 'lapsed60' keeps it to customers with no bill in that many days.
   Automatic offers (offers.auto) go from SmartTrader's WhatsApp Business number between 10 am and 7 pm India time, a few
   each hour, from the offer's start day until its last day (or 30 days), never to a customer who sent STOP. They use the
   approved Marketing template WHATSAPP_OFFER_TEMPLATE (default shop_offer) with 5 parameters: customer, business, offer
   title, details, the customer's own yes/no link; a customer who wrote in the last 24 hours gets it as free text. Meta bills
   every marketing message, so each business sends at most WHATSAPP_OFFER_CAP (default 300) automatic offers a month. */
export const OFFER_GAP_DAYS = 7;
export const AUDIENCES = { all: 0, lapsed30: 30, lapsed60: 60 };
export async function offersToken(db, partyId) {
  await db.prepare(`UPDATE parties SET offers_token = ? WHERE id = ? AND (offers_token IS NULL OR offers_token = '')`).bind(randomHex(12), partyId).run();
  return (await db.prepare(`SELECT offers_token FROM parties WHERE id = ?`).bind(partyId).first()).offers_token;
}
const fdd = (d) => `${d.slice(8, 10)}-${d.slice(5, 7)}-${d.slice(0, 4)}`;
export function offerText(org, offer, name, link, lang) {
  const hi = lang === 'hi', till = offer.valid_till ? fdd(offer.valid_till) : '';
  return `*${org}*\n${hi ? `प्रिय ${name},` : `Dear ${name},`}\n\n🎉 *${offer.title}*\n${offer.body}` +
    (offer.code ? `\n\n${hi ? 'कोड' : 'Code'}: *${offer.code}*` : '') + (till ? `\n${hi ? `${till} तक` : `Valid till ${till}`}` : '') +
    `\n\n${hi ? `${org} के ऑफ़र बंद करने के लिए` : `To stop offers from ${org}`}: ${link}`;
}
/* the template's "details" parameter: one line (WhatsApp refuses new lines in a parameter), at most 200 letters */
export function offerDetails(offer, lang) {
  const hi = lang === 'hi', till = offer.valid_till ? fdd(offer.valid_till) : '';
  const s = `${offer.body}${offer.code ? ` ${hi ? 'कोड' : 'Code'}: ${offer.code}.` : ''}${till ? ` ${hi ? `${till} तक।` : `Valid till ${till}.`}` : ''}`.replace(/\s+/g, ' ').trim();
  return s.length > 200 ? s.slice(0, 197) + '…' : s;
}
export async function offerAudience(db, org, off, { auto = false, limit = 500 } = {}) {
  const t = today(), since = addDays(t, -OFFER_GAP_DAYS + 1), lapsed = AUDIENCES[off.audience] || 0;
  const { results } = await db.prepare(`SELECT p.id, p.name, p.phone, p.lang, p.offer_sent_at, p.offers_token FROM parties p
      WHERE p.org_id = ? AND p.offers_ok = 1 AND p.phone != '' AND p.kind != 'supplier'
        AND NOT EXISTS (SELECT 1 FROM offer_sends s WHERE s.offer_id = ? AND s.party_id = p.id)
        ${lapsed ? `AND NOT EXISTS (SELECT 1 FROM docs d WHERE d.org_id = p.org_id AND d.party_id = p.id AND d.type = 'INV' AND d.status != 'cancelled' AND d.date >= ?)` : ''}
        ${auto ? 'AND COALESCE(p.wa_optout, 0) = 0' : ''}
      ORDER BY p.name LIMIT ?`).bind(...[org.id, off.id].concat(lapsed ? [addDays(t, -lapsed)] : [], [limit])).all();
  return results.map((p) => { const last = (p.offer_sent_at || '').slice(0, 10); return { ...p, wait_till: last && last >= since ? addDays(last, OFFER_GAP_DAYS) : '' }; });
}
const OFFER_PER_RUN = 40, OFFER_PER_ORG_RUN = 20;
export async function runAutoOffers(env, { force = false } = {}) {
  if (!waConfigured(env)) return { due: 0 };
  const hour = new Date(Date.now() + 5.5 * 3600e3).getUTCHours();
  if (!force && (hour < 10 || hour > 18)) return { due: 0 };
  const t = today(), base = (env.APP_URL || 'https://erp.docbrisk.com').replace(/\/$/, ''), month = t.slice(0, 8) + '01';
  const cap = Math.max(0, parseInt(env.WHATSAPP_OFFER_CAP || '300', 10) || 0), tpl = env.WHATSAPP_OFFER_TEMPLATE || 'shop_offer';
  const { results: offers } = await env.DB.prepare(`SELECT * FROM offers WHERE auto = 1 AND send_on != '' AND send_on <= ? AND send_on >= ?
      AND (valid_till = '' OR valid_till >= ?) ORDER BY send_on, id LIMIT 20`).bind(t, addDays(t, -30), t).all();
  let left = OFFER_PER_RUN, sent = 0;
  for (const off of offers) {
    if (left <= 0) break;
    const org = await env.DB.prepare(`SELECT * FROM orgs WHERE id = ?`).bind(off.org_id).first();
    const note = (s) => env.DB.prepare(`UPDATE offers SET auto_note = ? WHERE id = ?`).bind(s.slice(0, 300), off.id).run();
    if (!org || org.demo) continue;
    if (!hasFeature(org, 'autowa')) { await note('Paused: automatic offers need the Growth or Business plan.'); continue; }
    const used = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM offer_sends s JOIN offers f ON f.id = s.offer_id WHERE f.org_id = ? AND s.via = 'auto' AND s.sent_at >= ?`)
      .bind(org.id, month).first()).n;
    if (used >= cap) { await note(`${t}: this month's ${cap} automatic offers are used up; the rest go next month or by one tap each.`); continue; }
    const rows = await offerAudience(env.DB, org, off, { auto: true, limit: 200 });
    const ready = rows.filter((p) => !p.wait_till), budget = Math.min(OFFER_PER_ORG_RUN, left, cap - used);
    let n = 0, failed = 0, skipped = 0; const errs = [];
    for (const p of ready.slice(0, budget)) {
      const to = waNumber(p.phone);
      if (!to) { skipped++; continue; }
      const lang = (p.lang || org.msg_lang) === 'hi' ? 'hi' : 'en';
      try {
        const link = `${base}/o/${p.offers_token || await offersToken(env.DB, p.id)}`;
        const body = offerText(org.name, off, p.name, link, lang), free = await windowOpen(env.DB, to);
        if (free) await sendText(env, to, body); else await sendReminder(env, to, lang, [p.name, org.name, off.title, offerDetails(off, lang), link], tpl);
        const now = nowIso();
        await env.DB.batch([
          env.DB.prepare(`INSERT OR IGNORE INTO offer_sends (offer_id, party_id, sent_at, via) VALUES (?, ?, ?, 'auto')`).bind(off.id, p.id, now),
          env.DB.prepare(`UPDATE parties SET offer_sent_at = ? WHERE id = ?`).bind(now, p.id),
          env.DB.prepare(`INSERT INTO wa_contacts (phone, org_id, party_id, last_out, updated_at) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(phone) DO UPDATE SET org_id = excluded.org_id, party_id = excluded.party_id, choices = NULL, last_out = excluded.last_out, updated_at = excluded.updated_at`)
            .bind(to, org.id, p.id, now, now),
          env.DB.prepare(`INSERT INTO wa_messages (org_id, party_id, phone, dir, body, kind, handled, at) VALUES (?, ?, ?, 'out', ?, 'offer', 1, ?)`).bind(org.id, p.id, to, body, now),
        ]);
        n++;
      } catch (e) { failed++; if (errs.length < 2) errs.push(`${p.name}: ${e.message}`.slice(0, 120)); }
    }
    left -= n + failed; sent += n;
    const total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM offer_sends WHERE offer_id = ?`).bind(off.id).first()).n;
    const waiting = rows.length - ready.length, more = ready.length - n - failed - skipped;
    await note(`${t}: ${total} sent so far${more > 0 ? `, ${more} more in the next hours` : ''}${waiting ? `, ${waiting} wait for their week` : ''}${skipped ? `, ${skipped} with no valid mobile` : ''}${failed ? `, ${failed} failed (${errs.join('; ')})` : ''}.`);
  }
  return { due: offers.length, sent };
}
