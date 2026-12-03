/* SmartTrader Cloud ERP - Cloudflare Worker.
   /api/*  -> JSON API (this file)
   anything else -> the web app in /public (Workers static assets, single-page app) */
import { migrate, DEFAULT_ACCOUNTS } from './schema.js';
import {
  HttpError, bad, notFound, forbidden, json, readJson, str, reqStr, num, int, date, nowIso, oneOf, toPaise, Router, GST_RATES, today, counterStatements, counterValueSql,
  addDays, uid, own, backupHealth, ratePaise, exclOfGst, mailOrigin,
} from './lib.js';
import {
  hashPassword, randomHex, sameText, passwordProblem, issueSession, sessionCookie, clearCookie, sessionFromRequest, sessionValid, USER_SQL, REVOKED_SQL, ROLES, can, requireCan, rateLimit,
  AREAS, canView, seesCosts, permsOf, uiOf, loginGate, loginFailed, revokeSession, endAllSessions, requireCancel, rulesOf, cleanRules,
  standardPerms, BUILT_IN, limitedView,
} from './auth.js';
import {
  DOC_TYPES, NOTE_TYPES, stockCount, loadByIds, SYS_SQL, sysMap, createDoc, cancelDoc, createPayment, voidPayment, stockAdjust, stockTransfer, createExpense, createJournal, partyOpening,
  auditStatement, cashAccount, approveDoc, approvalsOf, openingStockStatements, partyOpeningStatements, warehouseOf,
  onceGuard,
} from './engine.js';
import { getBom, saveBom, listProductions, createProduction, cancelProduction } from './mfg.js';
import { importOrders, stockFile, readSettlement, postSettlement, listSettlements } from './channels.js';
import { checkStatement, clearLines, unclearLine, brs } from './bankrec.js';
import { listAssets, addAsset, previewDep, bookDep, undoDep, disposeAsset } from './assets.js';
import { tdsReport, payChallan } from './tds.js';
import { waConfigured, runAutoReminders, remindOrg, runAutoOffers, offerAudience, offerText, offersToken, AUDIENCES } from './autowa.js';
import { listHooks, addHook, deleteHook, receiveHook } from './hooks.js';
import { receivePending, matchBill, learnCode, autoBins, writeOff, cancelWriteOff, writeOffOut } from './receive.js';
import { listClaims, claimDetail, saveClaim, claimReceipt, closeClaim, cancelClaimEntry } from './claims.js';
import { dispatchBoard, dispatchStep, workflowOf, cleanWorkflow } from './dispatch.js';
import { setupOf, cleanSetup } from './setup.js';
import { diagnose } from './doctor.js';
import { listJobs, jobDetail, createJob, updateJob } from './jobs.js';
import { courierStatus, courierConnect, courierPickup, courierPickups, courierDisconnect, courierRates, courierBook, courierTrack, courierSync, courierNdr, courierNdrAction, courierReturn } from './courier.js';
import { botReady, botLink, verifyWebhook, receiveWebhook, setBot, inbox, thread, reply as waReply, markDone } from './wabot.js';
import { listStaff, saveStaff, markAttendance, staffDetail, giveAdvance, paySalary, cancelStaffTxn, payslip, todayStaffQueries, statutoryMonth, ecrFile, esiFile, payChallan as payStatChallan, cancelChallan as cancelStatChallan, ratesOf, salaryTdsStatement } from './payroll.js';
import { ptStates } from './paytax.js';
import { pickState, pickScan, pickUndo, pickReset, pickSet } from './picking.js';
import { findItem, codeKey } from './codes.js';
import { reservedStatement, withReserved } from './engine.js';
import * as rep from './reports.js';
import { PLANS, planOut, planOf, usage, checkCount, countError, seatBlocked, seatError, requireFeature, extendPlan, adminKey, trialUntil, hasFeature, freeInvoices, trialInfo, cleanRef, OFFER_PCT, REF_EXTRA_DAYS, REF_REWARD_DAYS } from './saas.js';
import { secure } from './headers.js';
import { createRecurring, listRecurring, getRecurring, updateRecurring, copyRecurring, skipRecurring, markSent, stopRecurring, resumeRecurring, runDue } from './recurring.js';
import { buildBackup, driveRoutes, runDriveBackups, listDriveBackups, readDriveBackup, driveConfigured } from './gdrive.js';
import { excelBackup } from './export.js';
import { restoreBackup, isEmptyOrg } from './restore.js';
import { LANGS, cleanLang, phrases, PREVIEW, withLang, BRAND, sendLinks, inrW, rs, fd } from './msg.js';
import { queue as vasooliQueue, logReminder, summary as vasooliSummary, summaryText, receiptMessage, makeConfirmation, listConfirmations, publicConfirmation,
  answerConfirmation, recoveryFile, stepFor, toneFor } from './vasooli.js';
import { cleanVaada, splitPlan, planOptions, minPart, risk, riskStatements, riskInput, setStatements, evalSet, writeBackStatements, promiseOut, pctOf,
  forecast, inr0, FREE_OPEN_MAX } from './vaada.js';
import { STATES, CURRENCIES, einvoiceJson, ewaybillJson, ewbValidUntil, needsEwb, EWB_TYPES, EWB_LIMIT } from './gst.js';
import { listBins, addBins, deleteBin, binContents, moveInBins, itemLots, expiryReport, serialLookup, putawayPlan, wavePick } from './lots.js';
import { tallyXml } from './tally.js';
import { gstr1, gstr1Sheets, match2b } from './gstr.js';
import { loyaltyOf, cleanLoyalty, partyPoints, members as loyaltyMembers, adjustPoints } from './loyalty.js';
import { widgetData, listDashboards, saveDashboard, deleteDashboard, pickDefault } from './widgets.js';
import { dineBoard, addTables, removeTable, tableDetail, sendKot, voidLine, moveOrder, billOrder, voidOrder, kotLog, guestMenu, guestSend, guestStatus,
  dineRequests, acceptRequest, answerRequest, kitchen, kotStatus, dineQr, saveDineSettings, newTableQr, guestBill, settleRequest, dineToday, kitchenLink, kitchenDisplay, kitchenDisplaySet,
  dineMenu, dineSoldOut, dineFood, kitchenMenu, kitchenSoldOut } from './dine.js';
import { rzpSettings, rzpSave, rzpOff, guestPayOnline, rzpWebhook } from './dinepay.js';
import { shopOf, publicShop, publicPhoto, placeOrder, shopProducts, showProduct, savePhoto, deletePhoto, shopOrders, acceptOrder, declineOrder, ownerPhoto, photoOf, photoRows } from './shop.js';
import { secondStep, twoStepStart, twoStepEnable, twoStepDisable, newBackupCodes, twoStepReset, requireTwoStep, stepUp, loginStatement, signInHistory,
  closeBusiness, cancelClose, purgeClosed, purgeOrg, notOwnerWhileClosing } from './security.js';
import { workbook } from './xlsx.js';
import { printOf, cleanPrint, imageFromDataUrl, shortHash, imageResponse, FILE_KINDS, seriesOf, numberSpec, formatNumber, cleanSeries, fyParts,
  fieldsOf, extraOf, cleanField, cleanExtra, extraFilter, printExtra, LAYOUTS } from './custom.js';
import { billingMode, razorpayMode, grossPaise, payPaise, testPayOk, billingStart, billingVerify, billingWebhook, billingStatus, billingHistory, hubFetch, hubOn,
  billingUpiCallback, billingUpiClaim, billingUpiCancel } from './billing.js';

const R = (p) => Math.round(p) / 100;
const router = new Router();
let migrated = false;

/* ======================================================================= auth */
/* A new business: the business, its owner, the chart of accounts, a godown and a walk-in customer, in one transaction.
   `hash` and `salt` come from hashPassword(). Returns the owner row. */
async function createBusiness(c, { business, name, email, hash, salt, gstin, state, phone, address, ref, mkt }) {
  const now = nowIso(), otx = crypto.randomUUID(), db = c.db;
  // invited by another business (its code from the invite link): a longer free trial, and the inviter is remembered
  const inviter = cleanRef(ref) ? await db.prepare(`SELECT id FROM orgs WHERE ref_code = ?`).bind(cleanRef(ref)).first() : null;
  const trialEnd = inviter ? addDays(trialUntil(), REF_EXTRA_DAYS) : trialUntil();
  const st = [
    db.prepare(`INSERT INTO orgs (name, gstin, state, phone, address, email, plan, plan_until, trial_end, ref_code, referred_by, created_at) VALUES (?, ?, ?, ?, ?, ?, 'growth', ?, ?, ?, ?, ?)`)
      .bind(business, str(gstin, 15).toUpperCase(), str(state, 60), str(phone, 20), str(address, 300), email, trialEnd, trialEnd, randomHex(4), inviter ? inviter.id : null, otx),
    db.prepare(`INSERT INTO users (org_id, email, name, role, pw_hash, salt, pw_changed_at, created_at, mkt_ok, mail_token)
                VALUES ((SELECT id FROM orgs WHERE created_at = ?), ?, ?, 'owner', ?, ?, ?, ?, ?, ?)`).bind(otx, email, name, hash, salt, Date.now(), now, mkt === true ? 1 : 0, randomHex(16)),
    ...DEFAULT_ACCOUNTS.map(([code, nm, type, sys, isCash]) => db.prepare(`INSERT INTO accounts (org_id, code, name, type, sys, is_cash)
                VALUES ((SELECT id FROM orgs WHERE created_at = ?), ?, ?, ?, ?, ?)`).bind(otx, code, nm, type, sys, isCash)),
    db.prepare(`INSERT INTO warehouses (org_id, name) VALUES ((SELECT id FROM orgs WHERE created_at = ?), 'Main Store')`).bind(otx),
    db.prepare(`INSERT INTO parties (org_id, name, kind, state, created_at) VALUES ((SELECT id FROM orgs WHERE created_at = ?), 'Walk-in Customer', 'customer', ?, ?)`)
      .bind(otx, str(state, 60), now),
    db.prepare(`UPDATE orgs SET created_at = ? WHERE created_at = ?`).bind(now, otx),
  ];
  try { await db.batch(st); } catch (e) {
    if (/UNIQUE constraint failed: users\.email/.test(String(e && e.message))) throw bad('An account with this email already exists. Sign in instead.');
    throw e;
  }
  return db.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first();
}

/* Sign-up. When e-mail works, the account is made only after the owner opens the link we mail to the address (so nobody
   can register someone else's address, and the answer is the same whether or not the address already has an account).
   Without working e-mail the account is made at once, and an address that is taken has to be said so. */
const SIGNUP_HOURS = 24;
const verifyOn = (env) => env.SIGNUP_VERIFY !== 'off' && mailOn(env);
router.add('POST', '/api/auth/signup', async (c) => {
  const b = c.body;
  await rateLimit(c.env, 'signup:' + clientIp(c), 5, 3600);
  const business = reqStr(b.business, 'Business name', 120);
  const name = reqStr(b.name, 'Your name', 80);
  const email = reqStr(b.email, 'Email', 120).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) throw bad('Please enter a valid email address.');
  const prob = passwordProblem(b.password);
  if (prob) throw bad(prob);
  const salt = randomHex(16), hash = await hashPassword(b.password, salt);       // hashed in every case, so timing does not tell either
  const taken = !!(await c.db.prepare(`SELECT 1 FROM users WHERE email = ?`).bind(email).first());
  const fields = { business, name, email, hash, salt, gstin: b.gstin, state: b.state, phone: b.phone, address: b.address, ref: cleanRef(b.ref), mkt: b.mkt_ok === true };
  if (verifyOn(c.env)) {
    await rateLimit(c.env, 'signup-mail:' + email, 3, 3600);
    const origin = mailOrigin(c.env, c.request.url);
    if (taken) {
      await sendMail(c, 'exists', { to: email, name, origin });
      return json({ ok: true, verify: true });
    }
    const token = randomHex(32), now = Date.now();
    await c.db.batch([c.db.prepare(`DELETE FROM signups WHERE email = ? OR expires_at < ?`).bind(email, now),
      c.db.prepare(`INSERT INTO signups (token_hash, email, data, expires_at) VALUES (?, ?, ?, ?)`)
        .bind(await sha256Hex(token), email, JSON.stringify({ business, name, hash, salt, gstin: str(b.gstin, 15), state: str(b.state, 60), phone: str(b.phone, 20), address: str(b.address, 300), ref: cleanRef(b.ref), mkt: b.mkt_ok === true }), now + SIGNUP_HOURS * 3600e3)]);
    if (await sendMail(c, 'verify', { to: email, name, token, origin })) return json({ ok: true, verify: true });
    await c.db.prepare(`DELETE FROM signups WHERE email = ?`).bind(email).run();       // mail is down: carry on without the check rather than lock the owner out
  }
  if (taken) throw bad('An account with this email already exists. Sign in instead.');
  const user = await createBusiness(c, fields);
  const token = await issueSession(c.env, user);
  await newAccountLog(c, user);
  await welcomeLater(c, user);
  return json({ ok: true, user: publicUser(user) }, 200, { 'Set-Cookie': sessionCookie(token, c.request) });
}, { public: true });

/* The link in the sign-up e-mail: now the business is made and the owner is signed in. */
router.add('POST', '/api/auth/verify', async (c) => {
  await rateLimit(c.env, 'verify:' + clientIp(c), 20, 3600);
  const token = str(c.body.token, 80);
  if (!/^[0-9a-f]{64}$/.test(token)) throw bad('This link is not valid. Please sign up again.');
  const row = await c.db.prepare(`SELECT * FROM signups WHERE token_hash = ?`).bind(await sha256Hex(token)).first();
  if (!row || row.expires_at < Date.now()) throw bad('This link has expired or was already used. Please sign up again.');
  if (await c.db.prepare(`SELECT 1 FROM users WHERE email = ?`).bind(row.email).first()) {
    await c.db.prepare(`DELETE FROM signups WHERE email = ?`).bind(row.email).run();
    throw bad('This email already has an account. Please sign in.');
  }
  const d = JSON.parse(row.data);
  const claim = await c.db.prepare(`DELETE FROM signups WHERE token_hash = ?`).bind(row.token_hash).run();        // one use only, even for two clicks at once
  if (!claim.meta.changes) throw bad('This link has expired or was already used. Please sign up again.');
  const user = await createBusiness(c, { ...d, email: row.email });
  const session = await issueSession(c.env, user);
  await newAccountLog(c, user);
  await welcomeLater(c, user);
  return json({ ok: true, user: publicUser(user) }, 200, { 'Set-Cookie': sessionCookie(session, c.request) });
}, { public: true });

/* Welcome e-mail to the owner of a new business, right after it is made: what to do first and when the trial ends.
   About their own account, so it goes whether or not they chose offers; it carries the stop link all the same. */
export async function sendWelcome(c, user) {
  const env = c.env;
  if (!env.RESEND_API_KEY && !hubOn(env)) return;
  const o = await c.db.prepare(`SELECT o.name, o.trial_end, o.created_at, o.plan, o.plan_until, u.mail_token FROM orgs o JOIN users u ON u.org_id = o.id WHERE u.id = ?`).bind(user.id).first();
  if (!o) return;
  const origin = mailOrigin(env, c.request.url);
  const st = { stage: 'welcome', org: o.name, name: user.name, origin, unsub: origin + '/api/public/unsub/' + o.mail_token,
    end_text: o.trial_end ? fmtDay(o.trial_end) : '', free_bills: freeInvoices(o), full_pay: grossPaise('growth') / 100, offer_pay: grossPaise('growth') / 100, offer_pct: 0 };
  try {
    if (env.RESEND_API_KEY) {
      const { subject, html } = lifeMailHtml(st);
      const res = await fetch(env.RESEND_URL || 'https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: env.MAIL_FROM || 'SmartTrader ERP <no-reply@docbrisk.com>', to: [user.email], subject, html, headers: { 'List-Unsubscribe': `<${st.unsub}>` } }) });
      if (!res.ok) await noteMailError(env, 'welcome', 'Resend ' + res.status + ': ' + (await res.text().catch(() => '')).slice(0, 160));
    } else {
      const r = await hubFetch(env, 'POST', '/api/pay/svc/erp-trial-mail', { to: user.email, ...st, days: 0 });
      if (!(r.status === 200 && r.data && r.data.ok)) await noteMailError(env, 'welcome', 'docbrisk.com mail ' + r.status + ': ' + ((r.data && (r.data.why || r.data.error)) || 'no answer'));
    }
  } catch (e) { await noteMailError(env, 'welcome', e && e.message); }
}
const welcomeLater = (c, user) => { const ctx = REQ_CTX.get(c.request), p = sendWelcome(c, user).catch(() => {}); return ctx ? (ctx.waitUntil(p), null) : p; };
const clientIp = (c) => c.request.headers.get('CF-Connecting-IP') || 'local';
const newAccountLog = (c, user) => loginStatement(c.db, { org_id: user.org_id, user_id: user.id, email: user.email, ip: clientIp(c),
  ua: c.request.headers.get('User-Agent') || '', ok: 1, how: 'new account' }).run();
router.add('POST', '/api/auth/login', async (c) => {
  const email = str(c.body.email, 120).toLowerCase(), ip = clientIp(c);
  const release = await loginGate(c.env, email, ip);
  try {
    const user = await c.db.prepare(`SELECT * FROM users WHERE email = ?`).bind(email).first();
    const hash = await hashPassword(c.body.password || '', user ? user.salt : 'no-such-user-salt');
    const ua = c.request.headers.get('User-Agent') || '', log = (ok, how) => loginStatement(c.db, { org_id: user.org_id, user_id: user.id, email, ip, ua, ok, how }).run();
    if (!user || !user.active || !sameText(hash, user.pw_hash)) {
      await loginFailed(c.env, email, ip);
      if (user) await log(0, user.active ? 'wrong password' : 'user switched off');
      throw new HttpError(401, 'Incorrect email or password.');
    }
    // two-step sign-in: the password was right, now the code from the authenticator app (or a backup code)
    let how = 'password';
    if (user.totp_on) {
      if (!str(c.body.code, 20)) return json({ ok: false, need_code: true });
      const step = await secondStep(c.env, c.db, user, c.body.code);
      if (!step) {
        await loginFailed(c.env, email, ip); await log(0, 'wrong code');
        throw new HttpError(401, 'That code is not right. Type the 6-digit code your authenticator app shows now, or a backup code.', { need_code: true });
      }
      how = 'password + ' + step;
    }
    const [row, org] = await c.db.batch([c.db.prepare(USER_SQL).bind(user.id), c.db.prepare(`SELECT * FROM orgs WHERE id = ?`).bind(user.org_id)]);
    if (seatBlocked(org.results[0], row.results[0])) throw seatError(org.results[0]);
    notOwnerWhileClosing(org.results[0], user);
    const token = await issueSession(c.env, user);
    await log(1, how);
    return json({ ok: true, user: publicUser(user) }, 200, { 'Set-Cookie': sessionCookie(token, c.request) });
  } finally { release(); }
}, { public: true });

/* Forgot password: a one-time link by e-mail (Resend, same account as docbrisk.com), valid 30 minutes.
   The answer is the same whether or not the account exists. Without RESEND_API_KEY the app tells the user to ask the owner. */
const sha256Hex = async (t) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const mailOn = (env) => !!env.RESEND_API_KEY || hubOn(env);   // own Resend key, or docbrisk.com's mail account via the hub link
/* The sign-up e-mails ('verify': the confirm link, 'exists': "you already have an account"). True when the mail was handed over. */
/* The last e-mail that could not be sent and why (Settings → Admin shows it): sign-up carries on without the e-mail,
   so without this a broken mail set-up goes unnoticed. */
async function noteMailError(env, kind, why) {
  try {
    await env.DB.prepare(`INSERT INTO meta (k, v) VALUES ('mail_error', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`)
      .bind(JSON.stringify({ at: nowIso(), kind, why: String(why || '').slice(0, 200) })).run();
  } catch (e) { /* only a note */ }
  console.log('mail failed', kind, String(why || '').slice(0, 200));
}
async function sendMail(c, kind, { to, name, token, origin }) {
  try {
    if (!c.env.RESEND_API_KEY) {      // docbrisk.com's mail account, through the hub link
      const r = await hubFetch(c.env, 'POST', '/api/pay/svc/erp-verify-mail', { kind, to, name, token, origin });
      const ok = r.status === 200 && !!(r.data && r.data.ok);
      if (!ok) await noteMailError(c.env, kind, 'docbrisk.com mail ' + r.status + ': ' + ((r.data && (r.data.why || r.data.error)) || 'no answer'));
      return ok;
    }
    const link = `${origin}/#/verify/${token}`;
    const inner = kind === 'verify'
      ? `<p>Namaste ${attr(name)},</p><p>Please confirm this e-mail address to start your SmartTrader account.</p>
         <p><a href="${link}" style="display:inline-block;background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Confirm and start</a></p>
         <p style="color:#6b7280;font-size:13px">This link works once, for ${SIGNUP_HOURS} hours. If you did not ask for it, ignore this e-mail and nothing will be created.</p>`
      : `<p>Namaste ${attr(name)},</p><p>Someone asked to create a SmartTrader account with this e-mail address, but you already have one.
         Open ${attr(origin)} and sign in, or use "Forgot password" there if you do not remember the password.</p>
         <p style="color:#6b7280;font-size:13px">If it was not you, you can ignore this e-mail. Nothing has changed.</p>`;
    const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#1f2937"><h2 style="color:#0f766e">SmartTrader ERP</h2>${inner}</div>`;
    const res = await fetch(c.env.RESEND_URL || 'https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${c.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: c.env.MAIL_FROM || 'SmartTrader ERP <no-reply@docbrisk.com>', to: [to],
        subject: kind === 'verify' ? 'Confirm your SmartTrader account' : 'You already have a SmartTrader account', html }),
    });
    if (!res.ok) await noteMailError(c.env, kind, 'Resend ' + res.status + ': ' + (await res.text().catch(() => '')).slice(0, 160));
    return res.ok;
  } catch (e) { await noteMailError(c.env, kind, e && e.message); return false; }
}
/* Free-trial e-mails to the owner: 3 days before the trial ends, the day before, on the day, and the day after (the
   first-year offer). Each goes once (orgs.trial_mail), only on its own day, never to a business that has paid. */
export function trialMailHtml(st) {
  const h = (v) => attr(String(v == null ? '' : v));
  const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');
  const btn = (href, label) => `<p><a href="${href}" style="display:inline-block;background:#0f9d58;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${label}</a></p>`;
  const lose = `<ul style="padding-left:18px;color:#374151"><li>E-invoice and e-way bill JSON</li><li>Automatic WhatsApp payment reminders</li><li>Tally export</li><li>Kal ka Cash (4-week cash view)</li><li>Staff logins (Free has 1 user) and more than one godown</li><li>Bills above ${st.free_bills} a month</li></ul>`;
  const when = st.stage === 'd0' ? 'today' : st.stage === 'd1' ? 'tomorrow' : `in ${st.days} days`;
  let subject, inner;
  if (st.stage === 'offer') {
    subject = `${st.offer_pct}% off your first year of SmartTrader, till ${st.offer_until_text}`;
    inner = `<p>Your free trial of <b>${h(st.org)}</b> has ended and the account is now on the Free plan. Your data is safe.</p>
      <p>Keep everything you used in the trial for <b>${inr(st.offer_pay)}</b> for the first year instead of ${inr(st.full_pay)} (Growth, incl. GST, about ${inr(Math.round(st.offer_pay / 12))} a month). This price is open till <b>${h(st.offer_until_text)}</b>.</p>
      ${btn(st.link, `Get ${st.offer_pct}% off`)}`;
  } else {
    subject = `Your SmartTrader free trial ends ${when}`;
    inner = `<p>The free trial of <b>${h(st.org)}</b> ends <b>${when}</b> (${h(st.end_text)}). After that the account moves to the Free plan; your data stays safe, but these stop:</p>${lose}
      <p>Keep them for <b>${inr(st.full_pay)} a year</b> (Growth, incl. GST, about ${inr(Math.round(st.full_pay / 12))} a month). Pay by UPI in one tap.</p>${btn(st.link, 'Keep my plan')}`;
  }
  const html = `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937"><h2 style="color:#0f9d58">SmartTrader ERP</h2><p>Namaste ${h(st.name)},</p>${inner}
    <p style="color:#6b7280;font-size:13px">Questions? WhatsApp +91 90684 46139. You get this e-mail once for each step of your trial.</p></div>`;
  return { subject, html };
}
const fmtDay = (d) => new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export async function runTrialMails(env) {
  if (!env.RESEND_API_KEY && !hubOn(env)) return { due: 0 };
  const t = today(), stageOf = (end) => (end === addDays(t, 3) ? 'd3' : end === addDays(t, 1) ? 'd1' : end === t ? 'd0' : end === addDays(t, -1) ? 'offer' : '');
  const rows = (await env.DB.prepare(`SELECT o.id, o.name, o.plan, o.plan_until, o.trial_end, o.trial_mail, o.created_at, u.email, u.name AS uname
      FROM orgs o JOIN users u ON u.org_id = o.id AND u.role = 'owner' AND u.active = 1
      WHERE o.trial_end IN (?, ?, ?, ?) AND (o.close_after IS NULL OR o.close_after = '') LIMIT 300`)
    .bind(addDays(t, 3), addDays(t, 1), t, addDays(t, -1)).all()).results;
  const origin = (() => { try { return new URL(env.APP_URL).origin; } catch (e) { return 'https://erp.docbrisk.com'; } })();
  let sent = 0;
  for (const o of rows) {
    const stage = stageOf(o.trial_end), done = String(o.trial_mail || '').split(',');
    if (!stage || done.includes(stage) || !o.email) continue;
    if (stage === 'offer' && o.plan_until > o.trial_end) continue;   // bought or got a plan by hand meanwhile
    const info = trialInfo(o);
    const st = { stage, org: o.name, name: o.uname, days: 3, end_text: fmtDay(o.trial_end), free_bills: freeInvoices(o), link: origin + '/#/plan',
      full_pay: grossPaise('growth') / 100, offer_pay: payPaise('growth', o) / 100, offer_pct: info.offer_pct || 20,
      offer_until_text: info.offer_until ? fmtDay(info.offer_until) : fmtDay(addDays(o.trial_end, 7)) };
    // mark first, so a slow or failed send is not repeated every hour
    const claim = await env.DB.prepare(`UPDATE orgs SET trial_mail = ? WHERE id = ? AND trial_mail = ?`).bind([...done.filter(Boolean), stage].join(','), o.id, o.trial_mail || '').run();
    if (!claim.meta.changes) continue;
    try {
      if (env.RESEND_API_KEY) {
        const { subject, html } = trialMailHtml(st);
        await fetch(env.RESEND_URL || 'https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: env.MAIL_FROM || 'SmartTrader ERP <no-reply@docbrisk.com>', to: [o.email], subject, html }) });
      } else await hubFetch(env, 'POST', '/api/pay/svc/erp-trial-mail', { to: o.email, origin, ...st, link: undefined });
      sent++;
    } catch (e) { /* the mark stays: one e-mail missed is better than one sent every hour */ }
  }
  return { due: sent };
}
/* Messages at the right moment, once each, to the owner of a shop:
   - nobill: signed up 3-6 days ago and no bill yet: how to make the first one (about their own account)
   - limit: on the Free plan with 80% of this month's free bills used: a 7-day 20% offer opens
   - winback: no bill for 30 days, and the owner ticked "send me offers": a 7-day 20% offer opens
   Every one carries a link that stops them; an owner who used it gets none. Demo shops get none. */
const LIFE_MAX = 200;
function lifeMailHtml(st) {
  const inr = (n) => '&#8377;' + Number(n).toLocaleString('en-IN');
  const btn = (href, label) => `<p><a href="${href}" style="display:inline-block;background:#0f9d58;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">${label}</a></p>`;
  let subject, inner;
  if (st.stage === 'welcome') {
    subject = `Your shop ${st.org} is ready on SmartTrader`;
    inner = `<p>Welcome! <b>${attr(st.org)}</b> is set up, with every feature free till <b>${attr(st.end_text)}</b>. After that it stays free on the Free plan (${st.free_bills} bills a month), and nothing you entered is lost.</p>
      <p>Three things to do first:</p>
      <ol style="padding-left:18px;color:#374151"><li><a href="${st.origin}/#/items">Add your items</a>, or import them from Excel</li><li><a href="${st.origin}/#/pos">Make your first bill</a> and share it on WhatsApp with a UPI QR</li><li><a href="${st.origin}/#/parties">Add your customers</a> with their old balance (khata)</li></ol>
      ${btn(st.origin + '/#/pos', 'Open my shop')}<p>Want to see a shop with a month of bills first? <a href="${st.origin}/#demo">Open the demo shop</a>.</p>`;
  } else if (st.stage === 'nobill') {
    subject = 'Make your first bill in SmartTrader (2 minutes)';
    inner = `<p>You opened <b>${attr(st.org)}</b> on SmartTrader but have not made a bill yet. Most shops make their first one in about two minutes: add an item, pick the customer (or Walk-in), tap Save and share it on WhatsApp with a UPI QR.</p>${btn(st.origin + '/#/pos', 'Make my first bill')}`;
  } else if (st.stage === 'limit') {
    subject = `You have used ${st.used} of your ${st.free_bills} free bills: ${st.offer_pct}% off this week`;
    inner = `<p><b>${attr(st.org)}</b> has made ${st.used} of the ${st.free_bills} free bills for this month.</p><p>This week only: <b>${inr(st.offer_pay)}</b> for the first year instead of ${inr(st.full_pay)} (Growth, incl. GST), till <b>${attr(st.offer_until_text)}</b>.</p>${btn(st.origin + '/#/plan', `Get ${st.offer_pct}% off`)}`;
  } else {
    subject = `We kept your shop ready: ${st.offer_pct}% off SmartTrader till ${st.offer_until_text}`;
    inner = `<p>It has been a while since anyone used <b>${attr(st.org)}</b>. Your items, customers and khata are all still there.</p><p>Come back this week: <b>${inr(st.offer_pay)}</b> for the first year instead of ${inr(st.full_pay)} (Growth, incl. GST), till <b>${attr(st.offer_until_text)}</b>.</p>${btn(st.origin + '/#/plan', `Get ${st.offer_pct}% off`)}`;
  }
  return { subject, html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto;color:#1f2937"><h2 style="color:#0f9d58">SmartTrader ERP</h2><p>Namaste ${attr(st.name)},</p>${inner}
    <p style="color:#6b7280;font-size:13px">You get this e-mail about your own SmartTrader account. <a href="${st.unsub}" style="color:#6b7280">Stop these e-mails</a>.</p></div>` };
}
export async function runLifeMails(env) {
  if (!env.RESEND_API_KEY && !hubOn(env)) return { due: 0 };
  const db = env.DB, t = today(), month = t.slice(0, 8) + '01';
  const origin = (() => { try { return new URL(env.APP_URL).origin; } catch (e) { return 'https://erp.docbrisk.com'; } })();
  const base = `SELECT o.id, o.name, o.plan, o.plan_until, o.trial_end, o.created_at, o.life_mail, o.offer_until, o.offer_kind, u.id AS uid, u.email, u.name AS uname, u.mail_token, u.mkt_ok
      FROM orgs o JOIN users u ON u.org_id = o.id AND u.role = 'owner' AND u.active = 1 AND u.mail_off = 0
      WHERE (o.close_after IS NULL OR o.close_after = '') AND (o.demo IS NULL OR o.demo = 0)`;
  const free = (o) => planOf(o).key === 'free';
  const jobs = [];
  // 1. no bill yet, 3 to 6 days after sign-up
  for (const o of (await db.prepare(base + ` AND substr(o.created_at, 1, 10) BETWEEN ? AND ? AND NOT EXISTS (SELECT 1 FROM docs d WHERE d.org_id = o.id AND d.type = 'INV') LIMIT ?`)
    .bind(addDays(t, -6), addDays(t, -3), LIFE_MAX).all()).results) jobs.push([o, 'nobill', 'nobill', {}]);
  // 2. free bills for this month 80% used
  for (const o of (await db.prepare(base + ` AND (SELECT COUNT(*) FROM docs d WHERE d.org_id = o.id AND d.type = 'INV' AND d.status != 'cancelled' AND d.created_at >= ?) >= 20 LIMIT ?`)
    .bind(month, LIFE_MAX).all()).results) {
    if (!free(o)) continue;
    const used = (await db.prepare(`SELECT COUNT(*) AS n FROM docs WHERE org_id = ? AND type = 'INV' AND status != 'cancelled' AND created_at >= ?`).bind(o.id, month).first()).n;
    if (used >= Math.ceil(freeInvoices(o) * 0.8)) jobs.push([o, 'limit', 'limit:' + month.slice(0, 7), { used }]);
  }
  // 3. back after a break: only owners who chose to get offers
  for (const o of (await db.prepare(base + ` AND u.mkt_ok = 1 AND o.created_at < ? AND NOT EXISTS (SELECT 1 FROM docs d WHERE d.org_id = o.id AND d.created_at >= ?) LIMIT ?`)
    .bind(addDays(t, -30), addDays(t, -30), LIFE_MAX).all()).results) {
    const last = String(o.life_mail || '').split(',').filter((x) => x.startsWith('wb:')).map((x) => x.slice(3)).sort().pop() || '';
    if (free(o) && (!last || last < addDays(t, -90))) jobs.push([o, 'winback', 'wb:' + t, {}]);
  }
  let sent = 0;
  for (const [o, stage, mark, extra] of jobs.slice(0, LIFE_MAX)) {
    const done = String(o.life_mail || '').split(',').filter(Boolean);
    if (stage !== 'winback' && done.includes(mark)) continue;
    // mark first (and open the offer), so a slow or failed send is not repeated every hour
    const offer = stage === 'nobill' ? null : addDays(t, 7);
    const keepOffer = offer && o.offer_until && o.offer_until >= t;     // an open offer is not stretched
    const claim = await db.prepare(`UPDATE orgs SET life_mail = ?${offer && !keepOffer ? ', offer_until = ?, offer_kind = ?' : ''} WHERE id = ? AND life_mail = ?`)
      .bind(...[[...done, mark].join(',')].concat(offer && !keepOffer ? [offer, stage] : [], [o.id, o.life_mail || ''])).run();
    if (!claim.meta.changes) continue;
    let token = o.mail_token;
    if (!token) { token = randomHex(16); await db.prepare(`UPDATE users SET mail_token = ? WHERE id = ?`).bind(token, o.uid).run(); }
    const org2 = { ...o, offer_until: keepOffer ? o.offer_until : offer || o.offer_until, offer_kind: stage };
    const info = trialInfo(org2);
    const st = { stage, org: o.name, name: o.uname, origin, unsub: origin + '/api/public/unsub/' + token, free_bills: freeInvoices(o), used: extra.used || 0,
      full_pay: grossPaise('growth') / 100, offer_pay: payPaise('growth', org2) / 100, offer_pct: info.offer_pct || OFFER_PCT,
      offer_until_text: info.offer_until ? fmtDay(info.offer_until) : '' };
    try {
      if (env.RESEND_API_KEY) {
        const { subject, html } = lifeMailHtml(st);
        await fetch(env.RESEND_URL || 'https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ from: env.MAIL_FROM || 'SmartTrader ERP <no-reply@docbrisk.com>', to: [o.email], subject, html, headers: { 'List-Unsubscribe': `<${st.unsub}>` } }) });
      } else await hubFetch(env, 'POST', '/api/pay/svc/erp-trial-mail', { to: o.email, origin, ...st, days: 0, end_text: '' });
      sent++;
    } catch (e) { /* the mark stays: one e-mail missed is better than one sent every hour */ }
  }
  return { due: sent };
}
/* "Stop these e-mails": no login, the link's own token. Offers and account nudges stop; bills, passwords and payments still come. */
router.add('GET', '/api/public/unsub/:token', async (c) => {
  await rateLimit(c.env, 'unsub:' + clientIp(c), 30, 3600);
  const tk = String(c.params.token || '');
  const ok = /^[0-9a-f]{32}$/.test(tk) && (await c.db.prepare(`UPDATE users SET mail_off = 1, mkt_ok = 0 WHERE mail_token = ?`).bind(tk).run()).meta.changes > 0;
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>SmartTrader e-mails</title></head>
    <body style="font-family:Arial,sans-serif;max-width:480px;margin:60px auto;padding:0 16px;color:#1f2937"><h2 style="color:#0f9d58">SmartTrader ERP</h2>
    <p>${ok ? 'Done. You will not get offers or reminders about your account by e-mail any more. Password and payment e-mails still come when you ask for them.' : 'This link is not valid any more.'}</p>
    <p>You can turn offers back on any time in Settings.</p></body></html>`;
  return new Response(page, { status: ok ? 200 : 404, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}, { public: true });
/* The signed-in user's own choice about offer e-mails */
router.add('GET', '/api/me/marketing', async (c) => {
  const u = await c.db.prepare(`SELECT mkt_ok, mail_off FROM users WHERE id = ?`).bind(c.user.id).first();
  return json({ mkt_ok: !!(u && u.mkt_ok), mail_off: !!(u && u.mail_off) });
});
router.add('PUT', '/api/me/marketing', async (c) => {
  const on = c.body.mkt_ok === true;
  await c.db.prepare(`UPDATE users SET mkt_ok = ?, mail_off = CASE WHEN ? = 1 THEN 0 ELSE mail_off END WHERE id = ?`).bind(on ? 1 : 0, on ? 1 : 0, c.user.id).run();
  return json({ mkt_ok: on });
});
router.add('POST', '/api/auth/forgot', async (c) => {
  const email = str(c.body.email, 120).toLowerCase();
  const ip = clientIp(c);
  await rateLimit(c.env, 'forgot-ip:' + ip, 10, 3600);
  if (!mailOn(c.env)) return json({ ok: true, mail: false });
  await rateLimit(c.env, 'forgot:' + email, 3, 3600);
  const user = email && await c.db.prepare(`SELECT u.id, u.name, u.email, o.name AS org FROM users u JOIN orgs o ON o.id = u.org_id WHERE u.email = ? AND u.active = 1`).bind(email).first();
  if (user) {
    const token = randomHex(32), now = Date.now();
    await c.db.batch([
      c.db.prepare(`DELETE FROM pw_resets WHERE user_id = ? OR expires_at < ?`).bind(user.id, now),
      c.db.prepare(`INSERT INTO pw_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)`).bind(await sha256Hex(token), user.id, now + 30 * 60000),
    ]);
    const origin = mailOrigin(c.env, c.request.url), link = `${origin}/#/reset/${token}`;
    if (!c.env.RESEND_API_KEY) {   // send through docbrisk.com (docbrisk-api builds and sends the same e-mail)
      await hubFetch(c.env, 'POST', '/api/pay/svc/erp-reset-mail', { to: user.email, name: user.name, org: user.org, token, origin });
      return json({ ok: true, mail: true });
    }
    const html = `<div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;color:#1f2937">
      <h2 style="color:#0f766e">SmartTrader ERP</h2><p>Namaste ${attr(user.name)},</p>
      <p>We got a request to reset the password for <b>${attr(user.email)}</b> (${attr(user.org)}).</p>
      <p><a href="${link}" style="display:inline-block;background:#0f766e;color:#fff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:bold">Set a new password</a></p>
      <p style="color:#6b7280;font-size:13px">This link works once, for 30 minutes. If you did not ask for it, ignore this e-mail; your password stays the same.</p></div>`;
    await fetch(c.env.RESEND_URL || 'https://api.resend.com/emails', {
      method: 'POST', headers: { Authorization: `Bearer ${c.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: c.env.MAIL_FROM || 'SmartTrader ERP <no-reply@docbrisk.com>', to: [user.email], subject: 'Reset your SmartTrader password', html }),
    }).catch(() => {});
  }
  return json({ ok: true, mail: true });
}, { public: true });

router.add('POST', '/api/auth/reset', async (c) => {
  const ip = clientIp(c);
  await rateLimit(c.env, 'reset:' + ip, 20, 3600);
  const token = str(c.body.token, 80);
  if (!/^[0-9a-f]{64}$/.test(token)) throw bad('This reset link is not valid. Please ask for a new one.');
  const r = await c.db.prepare(`SELECT r.user_id, r.expires_at, r.used_at, u.* FROM pw_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ?`).bind(await sha256Hex(token)).first();
  if (!r || r.used_at || r.expires_at < Date.now() || !r.active) throw bad('This reset link has expired or was already used. Please ask for a new one.');
  const prob = passwordProblem(c.body.password);
  if (prob) throw bad(prob);
  const salt = randomHex(16), now = Date.now();
  await c.db.batch([
    c.db.prepare(`UPDATE users SET pw_hash = ?, salt = ?, pw_changed_at = ? WHERE id = ?`).bind(await hashPassword(c.body.password, salt), salt, now, r.user_id),
    c.db.prepare(`DELETE FROM pw_resets WHERE user_id = ?`).bind(r.user_id),
  ]);
  // with two-step sign-in on, the e-mailed link alone does not sign in: the new password and the code do
  if (r.totp_on) return json({ ok: true, signin: true });
  const token2 = await issueSession(c.env, { ...r, id: r.user_id, pw_changed_at: now });
  await loginStatement(c.db, { org_id: r.org_id, user_id: r.user_id, email: r.email, ip, ua: c.request.headers.get('User-Agent') || '', ok: 1, how: 'reset link' }).run();
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token2, c.request) });
}, { public: true });

router.add('POST', '/api/auth/logout', async (c) => {
  const p = await sessionFromRequest(c.env, c.request);
  if (p) await revokeSession(c.env, p);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(c.request) });
}, { public: true });
/* Sign out everywhere: every token of this user (all devices) stops working, including the one that asked. */
router.add('POST', '/api/me/logout-all', async (c) => {
  await endAllSessions(c.env, c.user.id);
  return json({ ok: true }, 200, { 'Set-Cookie': clearCookie(c.request) });
});

router.add('GET', '/api/me', async (c) => json({
  user: { ...publicUser(c.user), role_key: c.user.role, two_step: !!c.user.totp_on }, org: orgOut(c.org), must_2fa: !!(c.org.require_2fa && !c.user.totp_on),
  can: Object.fromEntries(['settings', 'users', 'items', 'purchase', 'sales', 'stock', 'finance', 'khata', 'masters', 'gate', 'kitchen'].map((a) => [a, can(c.user, a)])),
  ui: uiOf(c.user.ui), role_ui: uiOf(c.user.role_ui), rules: rulesOf(c.user),
  view: Object.fromEntries(AREAS.map((a) => [a, canView(c.user, a)])), costs: seesCosts(c.user), wa_auto: waConfigured(c.env),
  wa_bot: botReady(c.env), wa_bot_link: c.org.wa_bot ? botLink(c.env, c.org.bot_code) : '',
  doc_types: Object.fromEntries(Object.entries(DOC_TYPES).map(([k, v]) => [k, { label: v.label, side: v.side, from: v.from, prefix: v.prefix, note: !!v.note, stock: v.stock || '' }])),
  gst_rates: GST_RATES, today: today(), states: STATES.map(([, n]) => n), currencies: CURRENCIES, plan: planOut(c.org),
}));

router.add('POST', '/api/me/password', async (c) => {
  await rateLimit(c.env, 'pwchange:' + c.user.id, 10, 3600);
  const u = await c.db.prepare(`SELECT * FROM users WHERE id = ?`).bind(c.user.id).first();
  if (!sameText(await hashPassword(c.body.current || '', u.salt), u.pw_hash)) throw bad('Your current password is not correct.');
  const prob = passwordProblem(c.body.password);
  if (prob) throw bad(prob);
  const salt = randomHex(16), now = Date.now();
  await c.db.prepare(`UPDATE users SET pw_hash = ?, salt = ?, pw_changed_at = ? WHERE id = ?`).bind(await hashPassword(c.body.password, salt), salt, now, u.id).run();
  const token = await issueSession(c.env, { ...u, pw_changed_at: now });
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(token, c.request) });
});

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role === 'custom' ? u.role_name || 'custom' : u.role });

/* Security & privacy (src/security.js): two-step sign-in, the sign-in history, closing the business */
router.add('GET', '/api/security', async (c) => json({ ...(await signInHistory(c)), two_step: !!c.user.totp_on, require_2fa: !!c.org.require_2fa, close_after: c.org.close_after || '' }));
router.add('POST', '/api/me/2fa/start', async (c) => { await rateLimit(c.env, '2fa:' + c.user.id, 20, 3600); return json(await twoStepStart(c)); });
router.add('POST', '/api/me/2fa/enable', async (c) => { await rateLimit(c.env, '2fa:' + c.user.id, 20, 3600); return json(await twoStepEnable(c)); });
router.add('POST', '/api/me/2fa/disable', async (c) => { await rateLimit(c.env, '2fa:' + c.user.id, 20, 3600); return json(await twoStepDisable(c)); });
router.add('POST', '/api/me/2fa/backup-codes', async (c) => { await rateLimit(c.env, '2fa:' + c.user.id, 20, 3600); return json(await newBackupCodes(c)); });
router.add('POST', '/api/users/:id/2fa-reset', async (c) => json(await twoStepReset(c, +c.params.id)));
router.add('PUT', '/api/settings/require-2fa', async (c) => json(await requireTwoStep(c, c.body.on === true)));
router.add('POST', '/api/org/close', async (c) => { await rateLimit(c.env, 'close:' + c.org.id, 10, 3600); return json(await closeBusiness(c)); });
router.add('POST', '/api/org/close/cancel', async (c) => json(await cancelClose(c)));

/* ======================================================================= business settings & users */
router.add('PUT', '/api/org', async (c) => {
  requireCan(c.user, 'settings');
  const b = c.body;
  await c.db.prepare(`UPDATE orgs SET name = ?, gstin = ?, state = ?, address = ?, phone = ?, upi_id = ?, fy_start = ?, city = ?, pincode = ?, email = ?,
      msg_lang = ?, udyam = ?, lut = ? WHERE id = ?`)
    .bind(reqStr(b.name, 'Business name', 120), str(b.gstin, 15).toUpperCase(), str(b.state, 60), str(b.address, 300), str(b.phone, 20),
      str(b.upi_id, 60), /^\d{2}-\d{2}$/.test(b.fy_start || '') ? b.fy_start : c.org.fy_start, str(b.city, 60), str(b.pincode, 6).replace(/\D/g, ''),
      str(b.email, 120), cleanLang(b.msg_lang, cleanLang(c.org.msg_lang)), b.udyam === undefined ? c.org.udyam || '' : str(b.udyam, 19).toUpperCase(),
      b.lut === undefined ? c.org.lut || '' : str(b.lut, 60), c.org.id).run();
  return json({ ok: true });
});

router.add('PUT', '/api/org/mode', async (c) => {
  requireCan(c.user, 'settings');
  const mode = oneOf(c.body.mode, ['simple', 'advanced'], 'Mode');
  await c.db.batch([c.db.prepare(`UPDATE orgs SET mode = ? WHERE id = ?`).bind(mode, c.org.id), auditStatement(c, 'mode', mode)]);
  return json({ ok: true, mode });
});
/* business row for the app: settings JSON parsed, image URLs ready for <img> */
const orgOut = (o) => ({ ...o, msg_lang: cleanLang(o.msg_lang), workflow: workflowOf(o), setup: setupOf(o), print: printOf(o), series: seriesOf(o), fields: fieldsOf(o), vaada: cleanVaada(o.vaada), approvals: approvalsOf(o), loyalty: loyaltyOf(o) });
/* approval rules: purchase orders above po_above rupees made by anyone but the owner or an admin wait for approval */
router.add('PUT', '/api/settings/approvals', async (c) => {
  requireCan(c.user, 'settings');
  const a = { po_above: Math.round(num(c.body.po_above, 'Approval limit', { min: 0, max: 1e10, def: 0 })) };
  await c.db.batch([c.db.prepare(`UPDATE orgs SET approvals = ? WHERE id = ?`).bind(JSON.stringify(a), c.org.id),
    auditStatement(c, 'approval rules', a.po_above ? `PO above ${a.po_above}` : 'off')]);
  return json({ ok: true, approvals: a });
});
const fileUrls = (P, base) => ({ logo_url: P.logo ? `${base}/logo?v=${P.logo}` : '', sign_url: P.signature ? `${base}/signature?v=${P.signature}` : '' });

/* Branding & print: layout, colour, title, terms, bank, UPI on bill, signatory, footer */
router.add('GET', '/api/settings/print', async (c) => { const P = printOf(c.org); return json({ print: P, ...fileUrls(P, '/api/org/files') }); });
/* Settings → Orders & dispatch (src/dispatch.js) */
router.add('PUT', '/api/settings/workflow', async (c) => {
  requireCan(c.user, 'settings');
  const W = cleanWorkflow({ ...workflowOf(c.org), ...c.body });
  await c.db.batch([c.db.prepare(`UPDATE orgs SET workflow = ? WHERE id = ?`).bind(JSON.stringify(W), c.org.id),
    auditStatement(c, 'orders & dispatch settings', `dispatch ${W.dispatch ? 'on' : 'off'}, confirm COD ${W.confirm_cod ? 'on' : 'off'}, usual payment ${W.default_pay || 'not said'}`)]);
  return json({ workflow: W });
});
router.add('GET', '/api/dispatch', async (c) => json(await dispatchBoard(c)));
/* Settings → Business type & menu (src/setup.js) */
router.add('PUT', '/api/settings/setup', async (c) => {
  requireCan(c.user, 'settings');
  // a partial update (just the payroll rates, or just the menu) keeps the rest
  const cur = setupOf(c.org), S = cleanSetup({ ...cur, ...c.body, payroll: c.body.payroll === undefined ? cur.payroll : c.body.payroll });
  const on = Object.entries(S.modules).filter(([, v]) => v).map(([k]) => k).join(','), off = Object.entries(S.modules).filter(([, v]) => !v).map(([k]) => k).join(',');
  await c.db.batch([c.db.prepare(`UPDATE orgs SET setup = ? WHERE id = ?`).bind(JSON.stringify(S), c.org.id),
    auditStatement(c, 'business type & menu', `${S.biz || 'no type'}; on: ${on || '-'}; off: ${off || '-'}`.slice(0, 300))]);
  return json({ setup: S });
});
/* repair & service job cards (src/jobs.js) */
router.add('GET', '/api/jobs', async (c) => json(await listJobs(c, c.url.searchParams.get('status') || 'open', c.url.searchParams.get('q') || '')));
router.add('GET', '/api/jobs/:id', async (c) => json(await jobDetail(c, +c.params.id)));
router.add('POST', '/api/jobs', async (c) => json(await createJob(c, c.body)));
router.add('PUT', '/api/jobs/:id', async (c) => json(await updateJob(c, +c.params.id, c.body)));
router.add('PUT', '/api/dispatch/:id', async (c) => json(await dispatchStep(c, +c.params.id, c.body)));
/* courier booking through Shiprocket (src/courier.js) */
router.add('GET', '/api/courier', async (c) => json(await courierStatus(c)));
router.add('POST', '/api/courier/connect', async (c) => json(await courierConnect(c, c.body)));
router.add('GET', '/api/courier/pickups', async (c) => json(await courierPickups(c)));
router.add('PUT', '/api/courier', async (c) => json(await courierPickup(c, c.body)));
router.add('DELETE', '/api/courier', async (c) => json(await courierDisconnect(c)));
router.add('GET', '/api/courier/rates/:id', async (c) => json(await courierRates(c, +c.params.id, Object.fromEntries(c.url.searchParams))));
router.add('POST', '/api/courier/book', async (c) => json(await courierBook(c, c.body)));
router.add('POST', '/api/courier/track/:id', async (c) => json(await courierTrack(c, +c.params.id)));
router.add('POST', '/api/courier/sync', async (c) => json(await courierSync(c)));
router.add('GET', '/api/pick', async (c) => json(await pickState(c, c.url.searchParams.get('ids'))));
router.add('POST', '/api/pick/scan', async (c) => json(await pickScan(c, c.body)));
router.add('POST', '/api/pick/undo', async (c) => json(await pickUndo(c, c.body)));
router.add('POST', '/api/pick/reset', async (c) => json(await pickReset(c, c.body)));
router.add('POST', '/api/pick/set', async (c) => json(await pickSet(c, c.body)));
router.add('GET', '/api/courier/ndr', async (c) => json(await courierNdr(c)));
router.add('POST', '/api/courier/ndr/:id', async (c) => json(await courierNdrAction(c, +c.params.id, c.body)));
router.add('POST', '/api/courier/return', async (c) => json(await courierReturn(c, c.body)));
router.add('PUT', '/api/settings/print', async (c) => {
  requireCan(c.user, 'settings');
  const P = cleanPrint(c.body, printOf(c.org));
  await c.db.batch([c.db.prepare(`UPDATE orgs SET print = ? WHERE id = ?`).bind(JSON.stringify(P), c.org.id), auditStatement(c, 'print settings', P.layout)]);
  return json({ print: P, ...fileUrls(P, '/api/org/files') });
});
/* logo / signature: the browser shrinks the image first; at most 64 KB */
router.add('PUT', '/api/org/files/:kind', async (c) => {
  requireCan(c.user, 'settings');
  const kind = oneOf(c.params.kind, FILE_KINDS, 'File');
  const img = imageFromDataUrl(c.body.data);
  const hash = await shortHash(img.b64);
  const P = { ...printOf(c.org), [kind]: hash };
  await c.db.batch([
    c.db.prepare(`INSERT INTO org_files (org_id, kind, mime, data, hash, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (org_id, kind) DO UPDATE SET mime = excluded.mime, data = excluded.data, hash = excluded.hash, updated_at = excluded.updated_at`)
      .bind(c.org.id, kind, img.mime, img.b64, hash, nowIso()),
    c.db.prepare(`UPDATE orgs SET print = ? WHERE id = ?`).bind(JSON.stringify(P), c.org.id),
    auditStatement(c, 'upload ' + kind, `${Math.round(img.size / 1024)} KB`)]);
  return json({ print: P, ...fileUrls(P, '/api/org/files') });
});
router.add('DELETE', '/api/org/files/:kind', async (c) => {
  requireCan(c.user, 'settings');
  const kind = oneOf(c.params.kind, FILE_KINDS, 'File');
  const P = { ...printOf(c.org), [kind]: '' };
  await c.db.batch([c.db.prepare(`DELETE FROM org_files WHERE org_id = ? AND kind = ?`).bind(c.org.id, kind),
    c.db.prepare(`UPDATE orgs SET print = ? WHERE id = ?`).bind(JSON.stringify(P), c.org.id), auditStatement(c, 'remove ' + kind)]);
  return json({ print: P, ...fileUrls(P, '/api/org/files') });
});
router.add('GET', '/api/org/files/:kind', async (c) => {
  const row = await c.db.prepare(`SELECT mime, data FROM org_files WHERE org_id = ? AND kind = ?`).bind(c.org.id, oneOf(c.params.kind, FILE_KINDS, 'File')).first();
  if (!row) throw notFound('No image.');
  return imageResponse(row);
});

/* Numbering: prefix, digits, next number and yearly reset for each document type, receipts and payments */
const SERIES = () => [...Object.entries(DOC_TYPES).map(([k, v]) => [k, v.label, v.prefix]), ['receipt', 'Receipt', 'RCT'], ['payment', 'Payment', 'PAY']];
async function seriesRows(c, only) {
  const { results } = await c.db.prepare(`SELECT key, next FROM counters WHERE org_id = ?`).bind(c.org.id).all();
  const next = Object.fromEntries(results.map((r) => [r.key, r.next])), S = seriesOf(c.org), d = today();
  return SERIES().filter(([k]) => !only || k === only).map(([k, label, prefix]) => {
    const spec = numberSpec(c.org, k, prefix, d), n = next[spec.key] || 1, s = S[k];
    return { type: k, label, custom: !!s, prefix: s ? s.prefix : prefix + '-', pad: s ? s.pad : 5, fy_reset: s ? s.fy_reset : 0, next: n, preview: formatNumber(spec, n) };
  });
}
router.add('GET', '/api/settings/series', async (c) => json({ rows: await seriesRows(c), fy: fyParts(c.org, today()).fy }));
router.add('PUT', '/api/settings/series/:type', async (c) => {
  requireCan(c.user, 'settings');
  const def = SERIES().find(([k]) => k === c.params.type);
  if (!def) throw bad('Unknown document type.');
  const d = today(), S = seriesOf(c.org);
  const v = cleanSeries(c.body, c.org, d);
  const org = { ...c.org, series: JSON.stringify({ ...S, [def[0]]: { prefix: v.prefix, pad: v.pad, fy_reset: v.fy_reset } }) };
  const spec = numberSpec(org, def[0], def[2], d);
  const st = [c.db.prepare(`UPDATE orgs SET series = ? WHERE id = ?`).bind(org.series, c.org.id), auditStatement(c, 'numbering', `${def[0]} ${v.prefix} ${v.pad}${v.fy_reset ? ' yearly' : ''}${v.next ? ' next ' + v.next : ''}`)];
  if (v.next) {
    const cur = await c.db.prepare(`SELECT next FROM counters WHERE org_id = ? AND key = ?`).bind(c.org.id, spec.key).first();
    if (cur && v.next < cur.next) throw bad(`Next number cannot go back. It must be ${cur.next} or more.`);
    st.push(c.db.prepare(`INSERT INTO counters (org_id, key, next) VALUES (?, ?, ?) ON CONFLICT (org_id, key) DO UPDATE SET next = MAX(next, excluded.next)`).bind(c.org.id, spec.key, v.next));
  }
  await c.db.batch(st);
  c.org = org;
  return json((await seriesRows(c, def[0]))[0]);
});
router.add('DELETE', '/api/settings/series/:type', async (c) => {
  requireCan(c.user, 'settings');
  const def = SERIES().find(([k]) => k === c.params.type);
  if (!def) throw bad('Unknown document type.');
  const S = seriesOf(c.org);
  delete S[def[0]];
  c.org = { ...c.org, series: JSON.stringify(S) };
  await c.db.batch([c.db.prepare(`UPDATE orgs SET series = ? WHERE id = ?`).bind(c.org.series, c.org.id), auditStatement(c, 'numbering', `${c.params.type} default`)]);
  return json({ ok: true });
});

/* Custom fields for items, parties and documents */
router.add('GET', '/api/settings/fields', async (c) => json({ rows: fieldsOf(c.org) }));
async function saveFields(c, defs, what) {
  await c.db.batch([c.db.prepare(`UPDATE orgs SET fields = ? WHERE id = ?`).bind(JSON.stringify(defs), c.org.id), auditStatement(c, 'custom field', what)]);
  return json({ rows: defs });
}
router.add('POST', '/api/settings/fields', async (c) => {
  requireCan(c.user, 'settings');
  const defs = fieldsOf(c.org), f = cleanField(c.body, defs);
  return saveFields(c, [...defs, f], `add ${f.entity} ${f.label}`);
});
router.add('PUT', '/api/settings/fields/:id', async (c) => {
  requireCan(c.user, 'settings');
  const defs = fieldsOf(c.org), cur = defs.find((f) => f.id === +c.params.id);
  if (!cur) throw notFound('Field not found.');
  const f = cleanField(c.body, defs, cur);
  return saveFields(c, defs.map((x) => (x.id === cur.id ? f : x)), `edit ${f.entity} ${f.label}`);
});
router.add('DELETE', '/api/settings/fields/:id', async (c) => {
  requireCan(c.user, 'settings');
  const defs = fieldsOf(c.org), cur = defs.find((f) => f.id === +c.params.id);
  if (!cur) throw notFound('Field not found.');
  return saveFields(c, defs.filter((x) => x.id !== cur.id), `remove ${cur.entity} ${cur.label}`);
});

router.add('GET', '/api/users', async (c) => {
  requireCan(c.user, 'users');
  const [u, r] = await c.db.batch([c.db.prepare(`SELECT u.id, u.email, u.name, u.role, u.role_id, r.name AS role_name, u.active, u.created_at, u.ui FROM users u
      LEFT JOIN roles r ON r.id = u.role_id WHERE u.org_id = ? ORDER BY u.id`).bind(c.org.id), c.db.prepare(`SELECT id, name FROM roles WHERE org_id = ? ORDER BY name`).bind(c.org.id)]);
  const max = planOf(c.org).users;
  let seat = 0;       // staff past the plan's user limit are paused (see seatBlocked)
  return json({ rows: u.results.map((x) => ({ ...x, ui: uiOf(x.ui), paused: x.active && x.role !== 'owner' && Number.isFinite(max) && seat++ >= max - 1, role_key: x.role === 'custom' ? 'c:' + x.role_id : x.role, role: x.role === 'custom' ? x.role_name : x.role })),
    roles: ROLES, custom_roles: r.results });
});
/* Custom roles: a name and per-area view / edit switches */
const cleanPerms = (b) => {
  const pick = (v) => [...new Set((Array.isArray(v) ? v : []).filter((a) => AREAS.includes(a)))];
  const edit = pick(b && b.edit);
  return { view: [...new Set([...pick(b && b.view), ...edit])], edit };
};
/* Every role is made to measure (role_rules): limits (src/auth.js cleanRules) and the role's menu for all its users;
   a built-in role's rights too, once the owner changes them (perms NULL = the standard rights). */
const ROLE_NAMES = { admin: 'Admin', accountant: 'Accountant', store: 'Store / godown', sales: 'Sales' };
const ruleText = (r) => Object.entries(r).filter(([, v]) => v !== null && v !== false).map(([k, v]) => (v === true ? k : `${k} ${v}`)).join(', ');
const saveRuleStatement = (c, key, { perms = null, rules, ui }) => {
  const u = uiOf(ui), noUi = !u.job && !u.screens && !u.home;
  return c.db.prepare(`INSERT INTO role_rules (org_id, role_key, perms, rules, ui, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(org_id, role_key) DO UPDATE SET perms = excluded.perms, rules = excluded.rules, ui = excluded.ui, updated_at = excluded.updated_at`)
    .bind(c.org.id, key, perms ? JSON.stringify(perms) : null, JSON.stringify(cleanRules(rules || {})), noUi ? null : JSON.stringify(u), nowIso());
};
router.add('GET', '/api/roles', async (c) => {
  requireCan(c.user, 'users');
  const [rs, rr, n] = await c.db.batch([
    c.db.prepare(`SELECT r.id, r.name, r.perms, (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id AND u.org_id = r.org_id) AS users
      FROM roles r WHERE r.org_id = ? ORDER BY r.name`).bind(c.org.id),
    c.db.prepare(`SELECT role_key, perms, rules, ui FROM role_rules WHERE org_id = ?`).bind(c.org.id),
    c.db.prepare(`SELECT role, COUNT(*) AS n FROM users WHERE org_id = ? AND role != 'custom' GROUP BY role`).bind(c.org.id),
  ]);
  const extra = (key) => { const x = rr.results.find((r) => r.role_key === key) || {}; return { rules: rulesOf({ role: '', role_rules: x.rules }), ui: uiOf(x.ui), own: x.perms || null }; };
  return json({
    rows: rs.results.map((r) => { const x = extra('c:' + r.id); return { ...r, perms: permsOf(r), rules: x.rules, ui: x.ui }; }),
    builtin: BUILT_IN.map((key) => {
      const x = extra(key), standard = standardPerms(key);
      return { key, name: ROLE_NAMES[key], perms: x.own ? permsOf({ perms: x.own }) : standard, standard, changed: !!x.own, rules: x.rules, ui: x.ui,
        users: (n.results.find((r) => r.role === key) || { n: 0 }).n, locked: key === 'admin' && c.user.role !== 'owner' };
    }),
    areas: AREAS,
  });
});
router.add('POST', '/api/roles', async (c) => {
  requireCan(c.user, 'users');
  const name = reqStr(c.body.name, 'Role name', 40), perms = cleanPerms(c.body.perms);
  if (await c.db.prepare(`SELECT 1 FROM roles WHERE org_id = ? AND name = ?`).bind(c.org.id, name).first()) throw bad(`A role called ${name} already exists.`);
  if ((await c.db.prepare(`SELECT COUNT(*) AS n FROM roles WHERE org_id = ?`).bind(c.org.id).first()).n >= 20) throw bad('At most 20 roles.');
  const [r] = await c.db.batch([c.db.prepare(`INSERT INTO roles (org_id, name, perms, created_at) VALUES (?, ?, ?, ?) RETURNING id`).bind(c.org.id, name, JSON.stringify(perms), nowIso()),
    auditStatement(c, 'add role', `${name}: edit ${perms.edit.join(',')}; view ${perms.view.join(',')}; ${ruleText(cleanRules(c.body.rules || {}))}`.slice(0, 300))]);
  const id = r.results[0].id;
  await c.db.batch([saveRuleStatement(c, 'c:' + id, { rules: c.body.rules, ui: c.body.ui })]);
  return json({ id, name, perms, rules: cleanRules(c.body.rules || {}), ui: uiOf(c.body.ui) });
});
router.add('PUT', '/api/roles/:id', async (c) => {
  requireCan(c.user, 'users');
  const name = reqStr(c.body.name, 'Role name', 40), perms = cleanPerms(c.body.perms);
  if (await c.db.prepare(`SELECT 1 FROM roles WHERE org_id = ? AND name = ? AND id != ?`).bind(c.org.id, name, +c.params.id).first()) throw bad(`A role called ${name} already exists.`);
  const [r] = await c.db.batch([c.db.prepare(`UPDATE roles SET name = ?, perms = ? WHERE id = ? AND org_id = ?`).bind(name, JSON.stringify(perms), +c.params.id, c.org.id),
    auditStatement(c, 'edit role', `${name}: edit ${perms.edit.join(',')}; view ${perms.view.join(',')}; ${ruleText(cleanRules(c.body.rules || {}))}`.slice(0, 300))]);
  if (!r.meta.changes) throw notFound('Role not found.');
  await c.db.batch([saveRuleStatement(c, 'c:' + +c.params.id, { rules: c.body.rules, ui: c.body.ui })]);
  return json({ id: +c.params.id, name, perms, rules: cleanRules(c.body.rules || {}), ui: uiOf(c.body.ui) });
});
router.add('DELETE', '/api/roles/:id', async (c) => {
  requireCan(c.user, 'users');
  if (await c.db.prepare(`SELECT 1 FROM users WHERE org_id = ? AND role_id = ?`).bind(c.org.id, +c.params.id).first()) throw bad('Some users have this role. Give them another role first.');
  const [r] = await c.db.batch([c.db.prepare(`DELETE FROM roles WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id),
    c.db.prepare(`DELETE FROM role_rules WHERE org_id = ? AND role_key = ?`).bind(c.org.id, 'c:' + +c.params.id)]);
  if (!r.meta.changes) throw notFound('Role not found.');
  return json({ ok: true });
});
/* a built-in role made to measure: perms (null = its standard rights), rules, ui; only the owner changes the admin role */
const builtinKey = (c) => {
  requireCan(c.user, 'users');
  const key = oneOf(c.params.key, BUILT_IN, 'Role');
  if (key === 'admin' && c.user.role !== 'owner') throw forbidden('Only the owner changes the admin role.');
  return key;
};
router.add('PUT', '/api/roles/builtin/:key', async (c) => {
  const key = builtinKey(c), perms = c.body.perms ? cleanPerms(c.body.perms) : null;
  await c.db.batch([saveRuleStatement(c, key, { perms, rules: c.body.rules, ui: c.body.ui }),
    auditStatement(c, 'edit role', `${key}: ${perms ? `edit ${perms.edit.join(',')}; view ${perms.view.join(',')}` : 'standard rights'}; ${ruleText(cleanRules(c.body.rules || {}))}`.slice(0, 300))]);
  return json({ ok: true, key, perms: perms || standardPerms(key), changed: !!perms, rules: cleanRules(c.body.rules || {}), ui: uiOf(c.body.ui) });
});
router.add('DELETE', '/api/roles/builtin/:key', async (c) => {
  const key = builtinKey(c);
  await c.db.batch([c.db.prepare(`DELETE FROM role_rules WHERE org_id = ? AND role_key = ?`).bind(c.org.id, key), auditStatement(c, 'edit role', `${key}: back to standard`)]);
  return json({ ok: true });
});

/* 'admin' | 'accountant' | 'store' | 'sales', or 'c:<id>' for a custom role of this business */
async function roleOf(c, v) {
  const m = String(v || '').match(/^c:(\d+)$/);
  if (!m) return { role: oneOf(v, ROLES.filter((r) => r !== 'owner'), 'Role'), role_id: null };
  const r = await c.db.prepare(`SELECT id FROM roles WHERE id = ? AND org_id = ?`).bind(+m[1], c.org.id).first();
  if (!r) throw bad('Unknown role.');
  return { role: 'custom', role_id: r.id };
}
router.add('POST', '/api/users', async (c) => {
  requireCan(c.user, 'users');
  const email = reqStr(c.body.email, 'Email', 120).toLowerCase();
  const { role, role_id } = await roleOf(c, c.body.role);
  const prob = passwordProblem(c.body.password);
  if (prob) throw bad(prob);
  if (role === 'admin') await stepUp(c);             // a new admin: the person adding them confirms with their own password
  await rateLimit(c.env, 'adduser:' + c.org.id, 30, 3600);
  if (await c.db.prepare(`SELECT 1 FROM users WHERE email = ?`).bind(email).first()) throw bad('This email cannot be used. Please use a different email address.');
  await checkCount(c.db, c.org, 'users');
  const salt = randomHex(16), max = planOf(c.org).users;
  // the insert checks the plan's user limit itself, so two requests at once cannot both take the last seat
  const [ins] = await c.db.batch([c.db.prepare(`INSERT INTO users (org_id, email, name, role, role_id, pw_hash, salt, pw_changed_at, created_at)
      SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9 WHERE (SELECT COUNT(*) FROM users WHERE org_id = ?1 AND active = 1) < ?10`)
    .bind(c.org.id, email, reqStr(c.body.name, 'Name', 80), role, role_id, await hashPassword(c.body.password, salt), salt, Date.now(), nowIso(), Number.isFinite(max) ? max : 1e9),
  c.db.prepare(`INSERT INTO audit (org_id, user_id, at, action, detail) SELECT ?, ?, ?, 'add user', ? WHERE changes() > 0`)
    .bind(c.org.id, c.user.id, nowIso(), `${email} ${role}${role_id ? ' ' + role_id : ''}`.slice(0, 300))]);
  if (!ins.meta.changes) throw countError(c.org, 'users');
  return json({ ok: true });
});
router.add('PUT', '/api/users/:id', async (c) => {
  requireCan(c.user, 'users');
  const u = await c.db.prepare(`SELECT * FROM users WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!u) throw notFound('User not found.');
  if (u.role === 'owner') throw bad('The owner cannot be changed here.');
  const { role, role_id } = c.body.role ? await roleOf(c, c.body.role) : { role: u.role, role_id: u.role_id };
  if (role === 'admin' && u.role !== 'admin') await stepUp(c);   // promoting someone to admin
  if (c.body.password !== undefined) {   // owner/admin sets a new password for a staff member who forgot theirs
    const prob = passwordProblem(c.body.password);
    if (prob) throw bad(prob);
    await stepUp(c);
    const salt = randomHex(16);
    await c.db.batch([c.db.prepare(`UPDATE users SET pw_hash = ?, salt = ?, pw_changed_at = MAX(pw_changed_at + 1, ?) WHERE id = ?`).bind(await hashPassword(c.body.password, salt), salt, Date.now(), u.id),
      auditStatement(c, 'reset password', u.email)]);
    return json({ ok: true });
  }
  const active = c.body.active === undefined ? u.active : (c.body.active ? 1 : 0);
  const max = planOf(c.org).users;
  if (active && !u.active) await checkCount(c.db, c.org, 'users');
  // switching a user off (or back on) moves their password version, so every token they hold stops working at once;
  // switching on also re-checks the plan's user limit inside the statement
  const [upd] = await c.db.batch([c.db.prepare(`UPDATE users SET role = ?1, role_id = ?2, active = ?3, pw_changed_at = CASE WHEN ?3 != active THEN MAX(pw_changed_at + 1, ?4) ELSE pw_changed_at END
      WHERE id = ?5 AND org_id = ?6 AND (?3 = 0 OR active = 1 OR (SELECT COUNT(*) FROM users WHERE org_id = ?6 AND active = 1) < ?7)`)
    .bind(role, role_id, active, Date.now(), u.id, c.org.id, Number.isFinite(max) ? max : 1e9),
  c.db.prepare(`INSERT INTO audit (org_id, user_id, at, action, detail) SELECT ?, ?, ?, 'edit user', ? WHERE changes() > 0`)
    .bind(c.org.id, c.user.id, nowIso(), `${u.email} ${role}${role_id ? ' ' + role_id : ''} ${active ? 'on' : 'off'}`.slice(0, 300))]);
  if (!upd.meta.changes) throw countError(c.org, 'users');
  return json({ ok: true });
});

/* A user's own menu: job, screens, start screen (src/auth.js uiOf). The owner's menu is the owner's to change. */
router.add('PUT', '/api/users/:id/ui', async (c) => {
  requireCan(c.user, 'users');
  const u = await c.db.prepare(`SELECT id, email, role FROM users WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!u) throw notFound('User not found.');
  if (u.role === 'owner' && u.id !== c.user.id) throw bad("Only the owner changes the owner's menu.");
  const ui = uiOf(c.body);
  const empty = !ui.job && !ui.screens && !ui.home;
  await c.db.batch([c.db.prepare(`UPDATE users SET ui = ? WHERE id = ?`).bind(empty ? null : JSON.stringify(ui), u.id),
    auditStatement(c, 'user menu', `${u.email}: ${ui.job || (ui.screens ? ui.screens.length + ' screens' : 'by role')}${ui.home ? ' → ' + ui.home : ''}`.slice(0, 300))]);
  return json({ ok: true, ui });
});

/* ======================================================================= parties */
const partyFields = (b, c) => ({
  extra: b.extra === undefined ? null : cleanExtra(fieldsOf(c.org), 'party', b.extra),
  name: reqStr(b.name, 'Name', 120), kind: oneOf(b.kind || 'customer', ['customer', 'supplier', 'both'], 'Type'),
  phone: str(b.phone, 20), email: str(b.email, 120), gstin: str(b.gstin, 15).toUpperCase(), state: str(b.state, 60), address: str(b.address, 300),
  credit_limit: toPaise(num(b.credit_limit, 'Credit limit', { min: 0, def: 0 })), credit_days: int(b.credit_days, 'Credit days', { min: 0, max: 365, def: 0 }),
  city: str(b.city, 60), pincode: str(b.pincode, 6).replace(/\D/g, ''), country: b.country === undefined ? null : str(b.country, 40),
  price_level: b.price_level === undefined ? null : b.price_level === 'wholesale' ? 'wholesale' : '',
  lang: b.lang === undefined ? null : LANGS.includes(b.lang) ? b.lang : '', vip: b.vip === undefined ? null : b.vip === true || b.vip === 1 || b.vip === '1' || b.vip === 'on' ? 1 : 0,
});
router.add('GET', '/api/parties', async (c) => {
  const q = c.url.searchParams;
  const kind = q.get('kind'), cf = extraFilter(fieldsOf(c.org), 'party', q, 'extra');
  // a custom role sees the kinds of party its areas deal with, and balances only when it handles money (masters, finance, khata, reports)
  const u = c.user, money = ['masters', 'finance', 'khata', 'reports'].some((a) => canView(u, a));
  const custs = money || canView(u, 'sales'), supps = money || canView(u, 'purchase');
  if (!custs && !supps) throw forbidden('Your role cannot see this. Ask the owner.');
  // the list shows when each party last bought, sold or paid, and (to those who handle money) what is late on their bills
  const [bal, [{ results }, docs, pays]] = await Promise.all([money ? rep.partyBalances(c.db, c.org.id) : {}, c.db.batch([
    c.db.prepare(`SELECT * FROM parties WHERE org_id = ? ${kind === 'customer' ? "AND kind IN ('customer','both')" : kind === 'supplier' ? "AND kind IN ('supplier','both')" : ''}
      ${custs && supps ? '' : custs ? "AND kind != 'supplier'" : "AND kind != 'customer'"}
      AND (? = '' OR name LIKE ? OR phone LIKE ?)${cf.sql} ORDER BY name LIMIT 1000`).bind(c.org.id, q.get('q') || '', `%${q.get('q') || ''}%`, `%${q.get('q') || ''}%`, ...cf.args),
    c.db.prepare(`SELECT party_id AS id, MAX(date) AS last, COALESCE(SUM(CASE WHEN type = 'INV' AND status IN ('unpaid','partial') AND COALESCE(due_date, date) < ?1 THEN total - paid END), 0) AS late
      FROM docs WHERE org_id = ?2 AND party_id IS NOT NULL AND status != 'cancelled' GROUP BY party_id`).bind(today(), c.org.id),
    c.db.prepare(`SELECT party_id AS id, MAX(date) AS last FROM payments WHERE org_id = ? AND party_id IS NOT NULL GROUP BY party_id`).bind(c.org.id)])]);
  const act = new Map(docs.results.map((r) => [r.id, r]));
  for (const r of pays.results) { const a = act.get(r.id); if (!a) act.set(r.id, { last: r.last, late: 0 }); else if (r.last > a.last) a.last = r.last; }
  return json({ rows: results.map((p) => {
    const b = bal[p.id] || 0, a = act.get(p.id) || {}, o = { ...p, extra: extraOf(p.extra), credit_limit: R(p.credit_limit), last_date: a.last || null };
    return money ? { ...o, balance: R(b), late: R(a.late || 0), over_limit: p.credit_limit > 0 && b > p.credit_limit } : o;
  }) });
});
router.add('POST', '/api/parties', async (c) => {
  requireCan(c.user, 'masters');
  const f = partyFields(c.body, c);
  if (await c.db.prepare(`SELECT 1 FROM parties WHERE org_id = ? AND name = ?`).bind(c.org.id, f.name).first()) throw bad(`A party called ${f.name} already exists.`);
  const r = await c.db.prepare(`INSERT INTO parties (org_id, name, kind, phone, email, gstin, state, address, credit_limit, credit_days, city, pincode, extra, lang, vip, price_level, country, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`).bind(c.org.id, f.name, f.kind, f.phone, f.email, f.gstin, f.state, f.address, f.credit_limit, f.credit_days, f.city, f.pincode,
    f.extra ?? cleanExtra(fieldsOf(c.org), 'party', {}), f.lang ?? '', f.vip ?? 0, f.price_level ?? '', f.country ?? '', nowIso()).first();
  return json({ ...r, extra: extraOf(r.extra), credit_limit: R(r.credit_limit) });
});
router.add('PUT', '/api/parties/:id', async (c) => {
  requireCan(c.user, 'masters');
  const f = partyFields(c.body, c);
  const dup = await c.db.prepare(`SELECT id FROM parties WHERE org_id = ? AND name = ? AND id != ?`).bind(c.org.id, f.name, +c.params.id).first();
  if (dup) throw bad(`A party called ${f.name} already exists.`);
  const r = await c.db.prepare(`UPDATE parties SET name = ?, kind = ?, phone = ?, email = ?, gstin = ?, state = ?, address = ?, credit_limit = ?, credit_days = ?, city = ?, pincode = ?,
      extra = COALESCE(?, extra), lang = COALESCE(?, lang), vip = COALESCE(?, vip), price_level = COALESCE(?, price_level), country = COALESCE(?, country) WHERE id = ? AND org_id = ?`)
    .bind(f.name, f.kind, f.phone, f.email, f.gstin, f.state, f.address, f.credit_limit, f.credit_days, f.city, f.pincode, f.extra, f.lang, f.vip, f.price_level, f.country, +c.params.id, c.org.id).run();
  if (!r.meta.changes) throw notFound('Party not found.');
  return json({ ok: true });
});
router.add('DELETE', '/api/parties/:id', async (c) => {
  requireCan(c.user, 'masters');
  const id = +c.params.id;
  // another business's party: not found (it was never deleted, but "ok" said otherwise, and its khata told whether it had entries)
  if (!(await c.db.prepare(`SELECT 1 FROM parties WHERE id = ? AND org_id = ?`).bind(id, c.org.id).first())) throw notFound('Party not found.');
  const used = await c.db.prepare(`SELECT EXISTS (SELECT 1 FROM docs WHERE org_id = ?1 AND party_id = ?2) + EXISTS (SELECT 1 FROM journal_lines WHERE org_id = ?1 AND party_id = ?2)
      + EXISTS (SELECT 1 FROM khata WHERE org_id = ?1 AND party_id = ?2) + EXISTS (SELECT 1 FROM payments WHERE org_id = ?1 AND party_id = ?2)
      + EXISTS (SELECT 1 FROM vaade WHERE org_id = ?1 AND party_id = ?2) AS n`).bind(c.org.id, id).first();
  if (used.n) throw bad('This party has transactions and cannot be deleted.');
  await c.db.prepare(`DELETE FROM parties WHERE id = ? AND org_id = ?`).bind(id, c.org.id).run();
  return json({ ok: true });
});
router.add('POST', '/api/parties/:id/opening', async (c) => json(await partyOpening(c, +c.params.id, c.body)));
router.add('GET', '/api/parties/:id/ledger', async (c) => json(await rep.partyLedger(c.db, c.org, +c.params.id, c.url.searchParams)));

/* ======================================================================= bins (racks / shelves) and batches: src/lots.js */
router.add('GET', '/api/bins', async (c) => json(await listBins(c, +c.url.searchParams.get('warehouse_id') || 0)));
router.add('GET', '/api/bins/putaway', async (c) => json(await putawayPlan(c, +c.url.searchParams.get('warehouse_id') || 0)));
router.add('POST', '/api/bins/auto', async (c) => json(await autoBins(c, c.body)));
router.add('GET', '/api/receive', async (c) => json(await receivePending(c)));
router.add('GET', '/api/picklist', async (c) => json(await wavePick(c, String(c.url.searchParams.get('ids') || '').split(','))));
router.add('POST', '/api/bins', async (c) => json(await addBins(c, c.body)));
router.add('POST', '/api/bins/move', async (c) => json(await moveInBins(c, c.body)));
router.add('GET', '/api/bins/:id', async (c) => json(await binContents(c, +c.params.id)));
router.add('DELETE', '/api/bins/:id', async (c) => json(await deleteBin(c, +c.params.id)));
router.add('GET', '/api/items/:id/lots', async (c) => json(await itemLots(c, +c.params.id, +c.url.searchParams.get('warehouse_id') || 0)));
router.add('GET', '/api/serials', async (c) => json(await serialLookup(c, c.url.searchParams.get('q') || '')));   // IMEI / serial: where, sold to whom, warranty

/* ======================================================================= manufacturing: src/mfg.js */
router.add('GET', '/api/items/:id/bom', async (c) => json(await getBom(c, +c.params.id, +c.url.searchParams.get('warehouse_id') || 0)));
router.add('PUT', '/api/items/:id/bom', async (c) => json(await saveBom(c, +c.params.id, c.body)));
router.add('GET', '/api/productions', async (c) => json(await listProductions(c)));
router.add('POST', '/api/productions', async (c) => json(await createProduction(c, c.body)));
router.add('POST', '/api/productions/:id/cancel', async (c) => json(await cancelProduction(c, +c.params.id)));

/* ======================================================================= marketplace orders and stock file: src/channels.js */
router.add('POST', '/api/channels/import', async (c) => json(await importOrders(c, c.body)), { bodyMax: 3000000 });
router.add('POST', '/api/channels/settlement', async (c) => json(await readSettlement(c, c.body)), { bodyMax: 8000000 });
router.add('POST', '/api/channels/settlement/post', async (c) => json(await postSettlement(c, c.body)), { bodyMax: 8000000 });
router.add('GET', '/api/channels/settlements', async (c) => json({ rows: await listSettlements(c) }));

/* ======================================================================= bank reconciliation: src/bankrec.js */
router.add('POST', '/api/bank/check', async (c) => json(await checkStatement(c, c.body)), { bodyMax: 6000000 });
router.add('POST', '/api/bank/clear', async (c) => json(await clearLines(c, c.body)));
router.add('POST', '/api/bank/unclear/:id', async (c) => json(await unclearLine(c, +c.params.id)));
router.add('GET', '/api/bank/brs', async (c) => json(await brs(c, c.url.searchParams)));

/* ======================================================================= fixed assets & depreciation: src/assets.js; TDS: src/tds.js */
router.add('GET', '/api/assets', async (c) => json(await listAssets(c)));
router.add('POST', '/api/assets', async (c) => json(await addAsset(c, c.body)));
router.add('GET', '/api/assets/depreciation', async (c) => json(await previewDep(c, c.url.searchParams.get('fy'))));
router.add('POST', '/api/assets/depreciation', async (c) => json(await bookDep(c, c.body.fy)));
router.add('POST', '/api/assets/depreciation/undo', async (c) => json(await undoDep(c, c.body.fy)));
router.add('POST', '/api/assets/:id/dispose', async (c) => json(await disposeAsset(c, +c.params.id, c.body)));
router.add('GET', '/api/tds', async (c) => json(await tdsReport(c, c.url.searchParams)));
router.add('POST', '/api/tds/challan', async (c) => json(await payChallan(c, c.body)));
router.add('GET', '/api/channels/stock', async (c) => download(`stock-${today()}.csv`, await stockFile(c, +c.url.searchParams.get('warehouse_id') || 0), 'text/csv'));

/* ======================================================================= staff, attendance and salary: src/payroll.js */
router.add('GET', '/api/staff', async (c) => json(await listStaff(c, c.url.searchParams.get('month'))));
router.add('POST', '/api/staff', async (c) => json(await saveStaff(c, 0, c.body)));
router.add('PUT', '/api/staff/:id', async (c) => json(await saveStaff(c, +c.params.id, c.body)));
router.add('POST', '/api/staff/attendance', async (c) => json(await markAttendance(c, c.body)));
router.add('GET', '/api/staff/:id', async (c) => json(await staffDetail(c, +c.params.id, c.url.searchParams.get('month'))));
router.add('POST', '/api/staff/:id/advance', async (c) => json(await giveAdvance(c, +c.params.id, c.body)));
router.add('POST', '/api/staff/:id/salary', async (c) => json(await paySalary(c, +c.params.id, c.body)));
router.add('POST', '/api/staff/txns/:id/cancel', async (c) => json(await cancelStaffTxn(c, +c.params.id)));
router.add('GET', '/api/staff/payslip/:id', async (c) => json(await payslip(c, +c.params.id)));
/* PF / ESI / professional tax: the month's return, the EPFO ECR text, the ESI upload sheet, challans paid */
router.add('GET', '/api/payroll/statutory', async (c) => json(await statutoryMonth(c, c.url.searchParams.get('month'))));
router.add('GET', '/api/payroll/ecr', async (c) => new Response(await ecrFile(c, c.url.searchParams.get('month')), {
  headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="ECR-${(c.url.searchParams.get('month') || '').replace(/[^0-9-]/g, '')}.txt"`, 'Cache-Control': 'no-store' } }));
router.add('GET', '/api/payroll/esi', async (c) => new Response(await esiFile(c, c.url.searchParams.get('month')), {
  headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="ESI-${(c.url.searchParams.get('month') || '').replace(/[^0-9-]/g, '')}.csv"`, 'Cache-Control': 'no-store' } }));
router.add('POST', '/api/payroll/challan', async (c) => json(await payStatChallan(c, c.body)));
router.add('POST', '/api/payroll/challan/:id/cancel', async (c) => json(await cancelStatChallan(c, +c.params.id)));
router.add('GET', '/api/payroll/rates', async (c) => { requireCan(c.user, 'finance'); return json({ rates: ratesOf(c.org), pt_states: ptStates(), state: c.org.state || '' }); });
router.add('GET', '/api/payroll/tds-statement/:id', async (c) => json(await salaryTdsStatement(c, +c.params.id, c.url.searchParams.get('year'))));

/* ======================================================================= WhatsApp bot: src/wabot.js */
router.add('GET', '/api/wa/webhook', async (c) => verifyWebhook(c), { public: true });
router.add('POST', '/api/wa/webhook', async (c) => json(await receiveWebhook(c)), { public: true, webhook: true, rawOk: true });
router.add('PUT', '/api/settings/wa-bot', async (c) => json(await setBot(c, !!c.body.on)));
router.add('GET', '/api/wa/inbox', async (c) => json(await inbox(c)));
router.add('GET', '/api/wa/inbox/:phone', async (c) => json(await thread(c, c.params.phone)));
router.add('POST', '/api/wa/inbox/:phone/reply', async (c) => json(await waReply(c, c.params.phone, c.body)));
router.add('POST', '/api/wa/inbox/:phone/done', async (c) => json(await markDone(c, c.params.phone)));

/* ======================================================================= automatic WhatsApp reminders: src/autowa.js */
router.add('PUT', '/api/settings/auto-wa', async (c) => {
  requireCan(c.user, 'settings');
  const on = !!c.body.on;
  if (on) {
    if (!waConfigured(c.env)) throw new HttpError(501, 'Automatic WhatsApp is not set up on this server yet.');
    requireFeature(c.org, 'autowa');
  }
  await c.db.batch([c.db.prepare(`UPDATE orgs SET auto_wa = ? WHERE id = ?`).bind(on ? 1 : 0, c.org.id), auditStatement(c, 'auto WhatsApp reminders', on ? 'on' : 'off')]);
  return json({ ok: true, on });
});
/* send today's due reminders now (owner / admin), instead of waiting for the morning run */
router.add('POST', '/api/settings/auto-wa/run', async (c) => {
  requireCan(c.user, 'settings');
  if (!c.org.auto_wa) throw bad('Turn on automatic reminders first.');
  requireFeature(c.org, 'autowa');
  await rateLimit(c.env, 'autowa-run:' + c.org.id, 5, 86400);
  const r = await remindOrg(c.env, c.org);
  return json({ sent: r.sent, free: r.free, failed: r.failed, skipped: r.skipped, errors: r.errors });
});

/* ======================================================================= live orders from web stores: src/hooks.js */
router.add('GET', '/api/hooks', async (c) => json(await listHooks(c)));
router.add('POST', '/api/hooks', async (c) => json(await addHook(c, c.body)));
router.add('DELETE', '/api/hooks/:id', async (c) => json(await deleteHook(c, +c.params.id)));
router.add('POST', '/api/hooks/:token', async (c) => {
  await rateLimit(c.env, 'hook:' + String(c.params.token).slice(0, 64), 600, 3600);
  return json(await receiveHook(c, c.params.token));
}, { public: true, webhook: true, rawOk: true });

/* ======================================================================= today: what needs doing, one tap each */
router.add('GET', '/api/today', async (c) => {
  const { db } = c, o = c.org.id, t = today(), u = c.user;
  const want = [];
  const sees = (area) => (u.role === 'custom' ? canView(u, area) : can(u, area));    // built-in roles: what they work on, not everything they may read
  const add = (key, area, sql, ...args) => { if (sees(area)) want.push([key, db.prepare(sql).bind(...args)]); };
  add('overdue', 'sales', `SELECT COUNT(*) AS n, COALESCE(SUM(total - paid), 0) AS v FROM docs WHERE org_id = ? AND type = 'INV' AND status IN ('unpaid','partial') AND due_date < ?`, o, t);
  add('promises', 'khata', `SELECT COUNT(*) AS n, COALESCE(SUM(amount), 0) AS v FROM vaada_kisht WHERE org_id = ? AND outcome IS NULL AND due <= ?`, o, t);
  add('bills_due', 'finance', `SELECT COUNT(*) AS n, COALESCE(SUM(total - paid), 0) AS v FROM docs WHERE org_id = ? AND type = 'BILL' AND status IN ('unpaid','partial') AND due_date <= ?`, o, addDays(t, 7));
  add('approve', 'settings', `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS v FROM docs WHERE org_id = ? AND type = 'PO' AND status = 'pending'`, o);
  add('to_deliver', 'sales', `SELECT COUNT(*) AS n, 0 AS v FROM docs WHERE org_id = ? AND type = 'SO' AND status IN ('open','partial')`, o);
  if (workflowOf(c.org).dispatch) {        // orders & dispatch: the godown sees what to pack and what to hand to the courier
    if (!can(u, 'sales')) add('to_pack', 'items', `SELECT COUNT(*) AS n, 0 AS v FROM docs WHERE org_id = ? AND type = 'SO' AND status IN ('open','partial')`, o);
    add('to_ship', 'items', `SELECT COUNT(*) AS n, 0 AS v FROM docs WHERE org_id = ? AND type = 'DN' AND status != 'cancelled' AND ship = ''`, o);
  }
  add('jobs_ready', 'sales', `SELECT COUNT(*) AS n, 0 AS v FROM job_cards WHERE org_id = ? AND status = 'ready'`, o);
  add('jobs_late', 'sales', `SELECT COUNT(*) AS n, 0 AS v FROM job_cards WHERE org_id = ? AND status IN ('received','checking','waiting') AND promised != '' AND promised < ?`, o, t);
  add('to_receive', 'purchase', `SELECT COUNT(*) AS n, 0 AS v FROM docs WHERE org_id = ? AND type = 'PO' AND status IN ('open','partial')`, o);
  add('at_gate', 'purchase', `SELECT COUNT(*) AS n, 0 AS v FROM gate_entries WHERE org_id = ? AND kind = 'in' AND status = 'open'`, o);
  add('in_transit', 'purchase', `SELECT COUNT(*) AS n, COALESCE(SUM(total), 0) AS v FROM docs WHERE org_id = ? AND type = 'BILL' AND transit = 1 AND status != 'cancelled'`, o);
  add('wa_asks', 'sales', `SELECT COUNT(DISTINCT phone) AS n, 0 AS v FROM wa_messages WHERE org_id = ? AND dir = 'in' AND kind = 'ask' AND handled = 0`, o);
  add('claims', 'finance', `SELECT COUNT(*) AS n, COALESCE(SUM(value + cgst + sgst + igst - received - closed), 0) AS v FROM write_offs
    WHERE org_id = ? AND mode = 'claim' AND status = 'done' AND value + cgst + sgst + igst > received + closed AND (follow_up = '' OR follow_up <= ?)`, o, t);
  add('low_stock', 'items', `SELECT COUNT(*) AS n, 0 AS v FROM items WHERE org_id = ? AND is_service = 0 AND reorder_level > 0 AND qty_on_hand <= reorder_level`, o);
  add('expired', 'items', `SELECT COUNT(*) AS n, COALESCE(SUM(b.qty * i.avg_cost), 0) AS v FROM batches b JOIN items i ON i.id = b.item_id
    WHERE b.org_id = ? AND b.qty > 0.0005 AND b.expiry != '' AND b.expiry < ?`, o, t);
  add('expiring', 'items', `SELECT COUNT(*) AS n, COALESCE(SUM(b.qty * i.avg_cost), 0) AS v FROM batches b JOIN items i ON i.id = b.item_id
    WHERE b.org_id = ? AND b.qty > 0.0005 AND b.expiry != '' AND b.expiry BETWEEN ? AND ?`, o, t, addDays(t, 30));
  add('put_away', 'items', `SELECT COUNT(*) AS n, 0 AS v FROM (SELECT s.item_id FROM stock s WHERE s.org_id = ? AND s.qty > 0.0005
    AND s.warehouse_id IN (SELECT DISTINCT warehouse_id FROM bins WHERE org_id = ?)
    AND s.qty - COALESCE((SELECT SUM(qty) FROM bin_stock b WHERE b.item_id = s.item_id AND b.warehouse_id = s.warehouse_id), 0) > 0.0005)`, o, o);
  add('disputed', 'finance', `SELECT COUNT(*) AS n, 0 AS v FROM confirmations WHERE org_id = ? AND status = 'disputed' AND answered_at >= ?`, o, addDays(t, -30));
  add('recurring', 'sales', `SELECT COUNT(*) AS n, 0 AS v FROM recurring WHERE org_id = ? AND active = 1 AND COALESCE(last_error, '') != ''`, o);
  add('recurring_send', 'sales', `SELECT COUNT(*) AS n, 0 AS v FROM recurring WHERE org_id = ? AND sent = 0 AND last_doc_id IS NOT NULL`, o);
  // TDS kept back from suppliers and not yet paid to the government (due by the 7th); only a business that uses TDS has the account
  add('tds_due', 'finance', `SELECT CASE WHEN SUM(cr - dr) > 0 THEN 1 ELSE 0 END AS n, COALESCE(SUM(cr - dr), 0) AS v FROM acct_month
    WHERE org_id = ? AND account_id = (SELECT id FROM accounts WHERE org_id = ? AND sys = 'tds_payable')`, o, o);
  // Munim ji: what the books say needs a look, worked out from the business's own records (no AI, nothing leaves the business)
  const wk = addDays(t, -7), m5 = addDays(t, -35);
  add('sales_drop', 'sales', `SELECT CASE WHEN avg >= 500000 AND cur < avg * 0.7 THEN CAST(ROUND((1 - cur * 1.0 / avg) * 100) AS INTEGER) ELSE 0 END AS n, cur AS v
    FROM (SELECT COALESCE(SUM(CASE WHEN date > ?2 THEN total ELSE 0 END), 0) AS cur, COALESCE(SUM(CASE WHEN date <= ?2 THEN total ELSE 0 END), 0) / 4.0 AS avg
      FROM docs WHERE org_id = ?1 AND type = 'INV' AND status != 'cancelled' AND date > ?3 AND date <= ?4)`, o, wk, m5, t);
  add('lost_customers', 'sales', `SELECT COUNT(*) AS n, 0 AS v, GROUP_CONCAT(name, '|') AS names FROM (SELECT p.name FROM docs d JOIN parties p ON p.id = d.party_id
    WHERE d.org_id = ?1 AND d.type = 'INV' AND d.status != 'cancelled' AND d.date > ?2 AND p.name != 'Walk-in Customer' GROUP BY d.party_id
    HAVING SUM(CASE WHEN d.date <= ?3 THEN 1 ELSE 0 END) >= 3 AND SUM(CASE WHEN d.date > ?3 THEN 1 ELSE 0 END) = 0 LIMIT 50)`, o, addDays(t, -120), addDays(t, -30));
  // this week's invoice lines are read once for both checks: sold below cost, and 20% or more discount
  const wantBelow = seesCosts(u) && sees('sales'), wantDisc = ['owner', 'admin'].includes(u.role) && sees('sales');
  if (wantBelow || wantDisc) want.push(['lines7', db.prepare(`SELECT
      COUNT(DISTINCT CASE WHEN l.item_id IS NOT NULL AND l.cost > l.taxable THEN d.id END) AS below_n,
      COALESCE(SUM(CASE WHEN l.item_id IS NOT NULL AND l.cost > l.taxable THEN l.cost - l.taxable ELSE 0 END), 0) AS below_v,
      COUNT(DISTINCT CASE WHEN l.discount_pct >= 20 THEN d.id END) AS disc_n
    FROM doc_lines l JOIN docs d ON d.id = l.doc_id WHERE d.org_id = ? AND d.type = 'INV' AND d.status != 'cancelled' AND d.date > ?`).bind(o, wk)]);
  add('cash_short', 'finance', `SELECT CASE WHEN due > 0 AND due > cash THEN 1 ELSE 0 END AS n, due - cash AS v FROM (
    SELECT (SELECT COALESCE(SUM(total - paid), 0) FROM docs WHERE org_id = ?1 AND type = 'BILL' AND status IN ('unpaid','partial') AND due_date <= ?2) AS due,
      (SELECT COALESCE(SUM(dr - cr), 0) FROM acct_month WHERE org_id = ?1 AND account_id IN (SELECT id FROM accounts WHERE org_id = ?1 AND is_cash = 1)) AS cash)`, o, addDays(t, 7));
  if (sees('finance')) want.push(...todayStaffQueries(db, o));
  // the owner's data is safe somewhere: a download (also to a folder: orgs.backup_at), or Google Drive
  if (u.role === 'owner') want.push(['backup', db.prepare(`SELECT (SELECT last_backup_at FROM drive_links WHERE org_id = ?) AS d,
    (SELECT last_error FROM drive_links WHERE org_id = ?) AS e, EXISTS (SELECT 1 FROM docs WHERE org_id = ?) AS docs`).bind(o, o, o)]);
  const rs = want.length ? await db.batch(want.map(([, q]) => q)) : [];
  const costs = seesCosts(u), rows = [];
  // the discount card keeps its place: after the cash card when there is one, otherwise after the below-cost card
  let discRow = null;
  const hasCash = want.some(([k]) => k === 'cash_short');
  want.forEach(([key], i) => {
    if (key === 'backup') { const b = backupHealth({ ...rs[i].results[0], a: c.org.backup_at, since: c.org.created_at }); if (b) rows.push(b); return; }
    if (key === 'lines7') {
      const r = rs[i].results[0] || {};
      if (wantBelow && r.below_n) rows.push({ key: 'below_cost', n: r.below_n, value: costs ? R(r.below_v) : null });
      if (wantDisc && r.disc_n) discRow = { key: 'big_discount', n: r.disc_n, value: costs ? R(0) : null };
      if (discRow && !hasCash) { rows.push(discRow); discRow = null; }
      return;
    }
    if (key === 'cash_short' && discRow) { const r0 = rs[i].results[0] || { n: 0 }; if (r0.n) rows.push({ key, n: r0.n, value: R(r0.v) }); rows.push(discRow); discRow = null; return; }
    const r = rs[i].results[0] || { n: 0, v: 0 };
    if (!r.n) return;
    const money = ['overdue', 'promises', 'bills_due', 'approve', 'claims', 'tds_due', 'sales_drop', 'cash_short'].includes(key) || costs;
    rows.push({ key, n: r.n, value: money ? R(r.v) : null, ...(r.names ? { names: String(r.names).split('|').slice(0, 3) } : {}) });
  });
  return json({ date: t, rows });
});

/* ======================================================================= items & warehouses */
const yes = (v) => v === true || v === 1 || v === '1' || v === 'on' || v === 'true';
/* price_incl: the sale price is typed with GST in it (MRP); it is kept before GST, to a hundredth of a paisa (lib.js ratePaise) */
const itemFields = (b, c) => itemPrice(b, {
  extra: b.extra === undefined ? null : cleanExtra(fieldsOf(c.org), 'item', b.extra),
  name: reqStr(b.name, 'Item name', 120), sku: str(b.sku, 40), category: str(b.category, 60), unit: str(b.unit, 12) || 'Pcs', hsn: str(b.hsn, 10),
  gst_rate: num(b.gst_rate, 'GST rate', { min: 0, max: 100, def: 0 }),
  purchase_price: b.purchase_price === undefined ? null : toPaise(num(b.purchase_price, 'Purchase price', { min: 0, def: 0 })), sale_price: 0, price_incl: yes(b.price_incl) ? 1 : 0,
  reorder_level: num(b.reorder_level, 'Reorder level', { min: 0, def: 0 }), is_service: b.is_service ? 1 : 0,
  barcode: str(b.barcode, 48).replace(/\s+/g, ''), location: str(b.location, 30).toUpperCase(),
  track_batch: b.track_batch === undefined ? null : b.track_batch === true || b.track_batch === 1 || b.track_batch === '1' || b.track_batch === 'on' ? 1 : 0,
  track_serial: b.track_serial === undefined ? null : b.track_serial === true || b.track_serial === 1 || b.track_serial === '1' || b.track_serial === 'on' ? 1 : 0,
  warranty_months: b.warranty_months === undefined ? null : Math.round(num(b.warranty_months, 'Warranty months', { min: 0, max: 240, def: 0 })),
  ...altUnit(b),
});
/* a second unit to buy and sell in (1 Box = 12 Pcs): stock stays in the item's own unit; left out = unchanged */
function altUnit(b) {
  if (b.alt_unit === undefined) return { alt_unit: null, alt_factor: null };
  const u = str(b.alt_unit, 12), unit = str(b.unit, 12) || 'Pcs';
  if (!u) return { alt_unit: '', alt_factor: 0 };
  const f = num(b.alt_factor, `How many ${unit} in 1 ${u}`, { min: 0, max: 100000, def: 0 });
  if (!(f > 0) || f === 1) throw bad(`Type how many ${unit} make 1 ${u} (more than 1).`);
  if (u.toLowerCase() === unit.toLowerCase()) throw bad('The second unit must differ from the item\'s unit.');
  return { alt_unit: u, alt_factor: Math.round(f * 1000) / 1000 };
}
const altStatement = (c, id, f) => (f.alt_unit === null ? null : c.db.prepare(`UPDATE items SET alt_unit = ?, alt_factor = ? WHERE id = ? AND org_id = ?`).bind(f.alt_unit, f.alt_factor, id, c.org.id));
function itemPrice(b, f) {
  const typed = ratePaise(num(b.sale_price, 'Sale price', { min: 0, def: 0 }));
  f.sale_price = f.price_incl ? exclOfGst(typed, f.gst_rate) : Math.round(typed);
  // the wholesale price, typed the same way as the sale price (with GST in it for an MRP item); left out = unchanged
  if (b.wholesale_price === undefined || b.wholesale_price === null) f.wholesale_price = null;
  else { const w = ratePaise(num(b.wholesale_price, 'Wholesale price', { min: 0, def: 0 })); f.wholesale_price = f.price_incl ? exclOfGst(w, f.gst_rate) : Math.round(w); }
  f.wholesale_min = b.wholesale_min === undefined || b.wholesale_min === null ? null : num(b.wholesale_min, 'Wholesale from quantity', { min: 0, max: 1e9, def: 0 });
  f.shop_hide = b.shop_show === undefined ? null : yes(b.shop_show) ? 0 : 1;
  return f;
}
async function barcodeTaken(c, code, exceptId = 0) {
  if (!code) return;
  const hit = await c.db.prepare(`SELECT name FROM items WHERE org_id = ? AND id != ? AND (barcode = ? OR (sku != '' AND sku = ?))
      UNION ALL SELECT i.name FROM item_codes x JOIN items i ON i.id = x.item_id WHERE x.org_id = ? AND x.code = ? AND x.item_id != ? LIMIT 1`)
    .bind(c.org.id, exceptId, code, code, c.org.id, code, exceptId).first();
  if (hit) throw bad(`Barcode ${code} is already used by ${hit.name}.`);
}
const itemOut = (i, c) => {
  const o = { ...i, extra: extraOf(i.extra), purchase_price: R(i.purchase_price), sale_price: R(i.sale_price), avg_cost: R(i.avg_cost), stock_value: R(Math.max(0, i.qty_on_hand) * i.avg_cost),
    // the price with GST (what an MRP item is sold at); bills send it back with incl: true
    sale_price_incl: R(i.sale_price * (100 + (i.gst_rate || 0)) / 100), price_incl: i.price_incl ? 1 : 0,
    wholesale_price: R(i.wholesale_price || 0), wholesale_price_incl: R((i.wholesale_price || 0) * (100 + (i.gst_rate || 0)) / 100), wholesale_min: i.wholesale_min || 0 };
  if (c && !seesCosts(c.user)) { delete o.purchase_price; delete o.avg_cost; delete o.stock_value; }
  return o;
};
/* Online catalogue: the business's rate list on a public link of its own (opt-in). Customers pick items and the order goes to
   the shop's WhatsApp as a message; nothing is written from the public page. It shows names, units and prices with GST, and, if the
   shop wants, in stock or not; never quantities, costs, wholesale prices or anything about other customers. */
const shopOut = (c, o) => ({ ...shopOf(o), link: o.shop_token ? `${new URL(c.request.url).origin}/s/${o.shop_token}` : '' });
router.add('GET', '/api/settings/shop', async (c) => {
  const n = await c.db.prepare(`SELECT COUNT(*) AS n FROM items WHERE org_id = ? AND shop_hide = 0 AND sale_price > 0`).bind(c.org.id).first();
  return json({ ...shopOut(c, c.org), items: n.n });
});
router.add('PUT', '/api/settings/shop', async (c) => {
  requireCan(c.user, 'settings');
  const wa = str(c.body.wa, 15).replace(/\D/g, '');
  if (wa && !/^(91)?\d{10}$/.test(wa)) throw bad('The WhatsApp number for orders must be a 10-digit mobile number.');
  const s = { on: c.body.on === true, stock: c.body.stock !== false, wa, note: str(c.body.note, 200) };
  const token = c.org.shop_token || (s.on ? randomHex(12) : null);
  await c.db.batch([c.db.prepare(`UPDATE orgs SET shop = ?, shop_token = ? WHERE id = ?`).bind(JSON.stringify(s), token, c.org.id), auditStatement(c, 'online catalogue', s.on ? 'on' : 'off')]);
  return json(shopOut(c, { ...c.org, shop: JSON.stringify(s), shop_token: token }));
});
/* a new link: the old one stops working at once */
router.add('POST', '/api/settings/shop/new-link', async (c) => {
  requireCan(c.user, 'settings');
  const token = randomHex(12);
  await c.db.batch([c.db.prepare(`UPDATE orgs SET shop_token = ? WHERE id = ?`).bind(token, c.org.id), auditStatement(c, 'online catalogue', 'new link')]);
  return json(shopOut(c, { ...c.org, shop_token: token }));
});
router.add('PUT', '/api/items/:id/shop', async (c) => {
  requireCan(c.user, 'items');
  const r = await c.db.prepare(`UPDATE items SET shop_hide = ? WHERE id = ? AND org_id = ?`).bind(c.body.show === false ? 1 : 0, +c.params.id, c.org.id).run();
  if (!r.meta.changes) throw notFound('Item not found.');
  return json({ ok: true });
});
router.add('GET', '/api/public/shop/:token', async (c) => json(await publicShop(c, c.params.token), 200, { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' }), { public: true });
router.add('GET', '/api/public/shop/:token/photo/:key', async (c) => publicPhoto(c, c.params.token, decodeURIComponent(c.params.key)), { public: true });
router.add('POST', '/api/public/shop/:token/order', async (c) => json(await placeOrder(c, c.params.token, c.body), 200, { 'Cache-Control': 'no-store' }), { public: true });
router.add('GET', '/api/shop/products', async (c) => json(await shopProducts(c)));
router.add('PUT', '/api/shop/products/show', async (c) => json(await showProduct(c, c.body)));
router.add('GET', '/api/shop/photo', async (c) => ownerPhoto(c, c.url.searchParams.get('key')));
router.add('PUT', '/api/shop/photo', async (c) => json(await savePhoto(c, c.body)), { bodyMax: 600000 });
router.add('DELETE', '/api/shop/photo', async (c) => json(await deletePhoto(c, c.url.searchParams.get('key'))));
router.add('GET', '/api/shop/orders', async (c) => json(await shopOrders(c, c.url.searchParams.get('status'))));
router.add('POST', '/api/shop/orders/:id/accept', async (c) => json(await acceptOrder(c, +c.params.id)));
router.add('POST', '/api/shop/orders/:id/decline', async (c) => json(await declineOrder(c, +c.params.id, c.body)));
/* Loyalty points: src/loyalty.js. The rules (owner/admin), the members list, one customer's points, and the owner's own change. */
router.add('GET', '/api/settings/loyalty', async (c) => json(loyaltyOf(c.org)));
router.add('PUT', '/api/settings/loyalty', async (c) => {
  requireCan(c.user, 'settings');
  const s = cleanLoyalty(c.body);
  await c.db.batch([c.db.prepare(`UPDATE orgs SET loyalty = ? WHERE id = ?`).bind(JSON.stringify(s), c.org.id),
    auditStatement(c, 'loyalty points', s.on ? `on: 1 point per ₹${s.earn_per}, 1 point = ₹${s.point_value}, up to ${s.max_pct}% of a bill` : 'off')]);
  return json(loyaltyOf({ loyalty: JSON.stringify(s) }));
});
router.add('GET', '/api/loyalty', async (c) => json(await loyaltyMembers(c)));
router.add('GET', '/api/loyalty/:party', async (c) => json(await partyPoints(c, +c.params.party)));
router.add('POST', '/api/loyalty/adjust', async (c) => {
  requireCan(c.user, 'settings');
  const a = await adjustPoints(c, c.body);
  await c.db.batch([a.statement, auditStatement(c, 'loyalty points', `${a.party.name} ${a.points > 0 ? '+' : ''}${a.points}`)]);
  return json(await partyPoints(c, a.party.id));
});
/* Dashboards: src/widgets.js. Widget answers follow the viewer's own role; dashboards are saved per user. */
router.add('GET', '/api/dash/widgets', async (c) => json(await widgetData(c, c.url.searchParams.get('ids'), c.url.searchParams)));
router.add('GET', '/api/dashboards', async (c) => json(await listDashboards(c)));
router.add('POST', '/api/dashboards', async (c) => json(await saveDashboard(c, 0, c.body)));
router.add('PUT', '/api/dashboards/:id', async (c) => json(await saveDashboard(c, +c.params.id, c.body)));
router.add('DELETE', '/api/dashboards/:id', async (c) => json(await deleteDashboard(c, +c.params.id)));
router.add('PUT', '/api/dashboards-default', async (c) => json(await pickDefault(c, +c.body.id || 0)));
/* Restaurant tables and KOT: src/dine.js */
router.add('GET', '/api/dine', async (c) => json(await dineBoard(c)));
router.add('POST', '/api/dine/tables', async (c) => json(await addTables(c, c.body)));
router.add('DELETE', '/api/dine/tables/:id', async (c) => json(await removeTable(c, +c.params.id)));
router.add('GET', '/api/dine/tables/:id', async (c) => json(await tableDetail(c, +c.params.id)));
router.add('POST', '/api/dine/tables/:id/kot', async (c) => json(await sendKot(c, +c.params.id, c.body)));
router.add('POST', '/api/dine/tables/:id/move', async (c) => json(await moveOrder(c, +c.params.id, c.body)));
router.add('POST', '/api/dine/tables/:id/bill', async (c) => json(await docDetail(c, (await billOrder(c, +c.params.id, c.body)).doc_id)));
router.add('POST', '/api/dine/tables/:id/void', async (c) => json(await voidOrder(c, +c.params.id, c.body)));
router.add('POST', '/api/dine/lines/:id/void', async (c) => json(await voidLine(c, +c.params.id, c.body)));
router.add('GET', '/api/dine/kots', async (c) => json(await kotLog(c, c.url.searchParams.get('day'))));
/* QR table ordering: guests (no login) see the menu, send an order or call for help and follow their own requests;
   the staff accept an order into a KOT or turn it down, and the kitchen screen moves each KOT on */
const noStore = { 'X-Robots-Tag': 'noindex', 'Cache-Control': 'no-store' };
router.add('GET', '/api/public/dine/:token', async (c) => json(await guestMenu(c, c.params.token), 200, noStore), { public: true });
router.add('POST', '/api/public/dine/:token', async (c) => json(await guestSend(c, c.params.token, c.body), 200, noStore), { public: true });
router.add('GET', '/api/public/dine/:token/bill', async (c) => json(await guestBill(c, c.params.token), 200, noStore), { public: true });
router.add('GET', '/api/public/dine/:token/status', async (c) => json(await guestStatus(c, c.params.token, c.url.searchParams.get('r')), 200, noStore), { public: true });
router.add('GET', '/api/dine/requests', async (c) => json(await dineRequests(c)));
router.add('POST', '/api/dine/requests/:id/accept', async (c) => json(await acceptRequest(c, +c.params.id)));
router.add('POST', '/api/dine/requests/:id/reject', async (c) => json(await answerRequest(c, +c.params.id, c.body, 'rejected')));
router.add('POST', '/api/dine/requests/:id/settle', async (c) => json(await docDetail(c, (await settleRequest(c, +c.params.id)).doc_id)));
router.add('POST', '/api/dine/requests/:id/done', async (c) => json(await answerRequest(c, +c.params.id, c.body, 'done')));
router.add('GET', '/api/dine/today', async (c) => json(await dineToday(c)));
router.add('GET', '/api/dine/razorpay', async (c) => json(await rzpSettings(c)));
router.add('PUT', '/api/dine/razorpay', async (c) => json(await rzpSave(c)));
router.add('DELETE', '/api/dine/razorpay', async (c) => json(await rzpOff(c)));
router.add('POST', '/api/public/dine/:token/pay-online', async (c) => json(await guestPayOnline(c, c.params.token, c.body), 200, noStore), { public: true });
router.add('POST', '/api/public/pg/razorpay/:tok', async (c) => json(await rzpWebhook(c, c.params.tok)), { public: true, webhook: true });
router.add('GET', '/api/dine/menu', async (c) => json(await dineMenu(c)));
router.add('POST', '/api/dine/menu/:id/sold-out', async (c) => json(await dineSoldOut(c, +c.params.id, c.body)));
router.add('POST', '/api/dine/menu/:id/food', async (c) => json(await dineFood(c, +c.params.id, c.body)));
router.add('GET', '/api/public/kitchen/:token/menu', async (c) => json(await kitchenMenu(c, c.params.token), 200, noStore), { public: true });
router.add('POST', '/api/public/kitchen/:token/menu/:id', async (c) => json(await kitchenSoldOut(c, c.params.token, +c.params.id, c.body), 200, noStore), { public: true });
router.add('POST', '/api/dine/kitchen-link', async (c) => json(await kitchenLink(c, true)));
router.add('DELETE', '/api/dine/kitchen-link', async (c) => json(await kitchenLink(c, false)));
router.add('GET', '/api/public/kitchen/:token', async (c) => json(await kitchenDisplay(c, c.params.token), 200, noStore), { public: true });
router.add('POST', '/api/public/kitchen/:token/kots/:id', async (c) => json(await kitchenDisplaySet(c, c.params.token, +c.params.id, c.body), 200, noStore), { public: true });
router.add('GET', '/api/dine/kitchen', async (c) => json(await kitchen(c)));
router.add('POST', '/api/dine/kots/:id/status', async (c) => json(await kotStatus(c, +c.params.id, c.body)));
router.add('GET', '/api/dine/qr', async (c) => json(await dineQr(c)));
router.add('PUT', '/api/dine/qr', async (c) => json(await saveDineSettings(c, c.body)));
router.add('POST', '/api/dine/tables/:id/new-qr', async (c) => json(await newTableQr(c, +c.params.id)));
/* What this customer paid last for each item (their bills of the last year): the bill editor offers it next to the rate */
router.add('GET', '/api/rates', async (c) => {
  const pid = +c.url.searchParams.get('party_id') || 0;
  const { results } = await c.db.prepare(`SELECT l.item_id, l.rate, l.discount_pct, d.date, d.number FROM doc_lines l JOIN docs d ON d.id = l.doc_id
      WHERE d.org_id = ? AND d.party_id = ? AND d.type = 'INV' AND d.status != 'cancelled' AND l.item_id IS NOT NULL AND d.date >= ?
      ORDER BY d.date DESC, d.id DESC LIMIT 1000`).bind(c.org.id, pid, addDays(today(), -365)).all();
  const rates = {};
  for (const r of results) if (!rates[r.item_id]) rates[r.item_id] = { rate: r.rate / 100, discount_pct: r.discount_pct, date: r.date, number: r.number };
  return json({ rates });
});
router.add('GET', '/api/items', async (c) => {
  const q = c.url.searchParams.get('q') || '', cf = extraFilter(fieldsOf(c.org), 'item', c.url.searchParams, 'extra');
  const [items, res, pr] = await c.db.batch([c.db.prepare(`SELECT * FROM items WHERE org_id = ? AND (? = '' OR name LIKE ? OR sku LIKE ?)${cf.sql} ORDER BY name LIMIT 2000`)
    .bind(c.org.id, q, `%${q}%`, `%${q}%`, ...cf.args), reservedStatement(c.db, c.org.id), photoRows(c)]);
  // reserved: still to go out on open sales orders; available = in stock − reserved (what a new order can promise)
  const r = new Map(res.results.map((x) => [x.item_id, x.qty])), ph = await photoOf(c, items.results, pr.results);
  return json({ rows: items.results.map((i) => ({ ...withReserved(itemOut(i, c), r.get(i.id)), photo: ph.get(i.id) || null })) });
});
router.add('POST', '/api/items', async (c) => {
  requireCan(c.user, 'items');
  const f = itemFields(c.body, c);
  if (await c.db.prepare(`SELECT 1 FROM items WHERE org_id = ? AND name = ?`).bind(c.org.id, f.name).first()) throw bad(`An item called ${f.name} already exists.`);
  await barcodeTaken(c, f.barcode);
  const r = await c.db.prepare(`INSERT INTO items (org_id, sku, name, category, unit, hsn, gst_rate, purchase_price, sale_price, reorder_level, is_service, avg_cost, barcode, location, extra,
      track_batch, track_serial, warranty_months, price_incl, wholesale_price, wholesale_min, shop_hide, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
    .bind(c.org.id, f.sku, f.name, f.category, f.unit, f.hsn, f.gst_rate, f.purchase_price ?? 0, f.sale_price, f.reorder_level, f.is_service, f.purchase_price ?? 0, f.barcode, f.location,
      f.extra ?? cleanExtra(fieldsOf(c.org), 'item', {}), f.is_service ? 0 : f.track_batch ?? 0, f.is_service ? 0 : f.track_serial ?? 0, f.warranty_months ?? 0, f.price_incl,
      f.wholesale_price ?? 0, f.wholesale_min ?? 0, f.shop_hide ?? 0, nowIso()).first();
  if (altStatement(c, r.id, f)) await altStatement(c, r.id, f).run();
  if (c.body.opening_qty && +c.body.opening_qty > 0 && !f.is_service) {
    await stockAdjust(c, { item_id: r.id, qty: c.body.opening_qty, rate: c.body.opening_rate === undefined || c.body.opening_rate === '' ? R(f.purchase_price ?? 0) : c.body.opening_rate, reason: 'opening',
      warehouse_id: c.body.warehouse_id, batch_no: c.body.opening_batch, expiry: c.body.opening_expiry, serials: c.body.opening_serials });
  }
  return json(itemOut(await c.db.prepare(`SELECT * FROM items WHERE id = ?`).bind(r.id).first(), c));
});
router.add('PUT', '/api/items/:id', async (c) => {
  requireCan(c.user, 'items');
  const f = itemFields(c.body, c);
  const dup = await c.db.prepare(`SELECT id FROM items WHERE org_id = ? AND name = ? AND id != ?`).bind(c.org.id, f.name, +c.params.id).first();
  if (dup) throw bad(`An item called ${f.name} already exists.`);
  await barcodeTaken(c, f.barcode, +c.params.id);
  const r = await c.db.prepare(`UPDATE items SET sku = ?, name = ?, category = ?, unit = ?, hsn = ?, gst_rate = ?, purchase_price = COALESCE(?, purchase_price), sale_price = ?, price_incl = ?, reorder_level = ?, barcode = ?, location = ?,
      extra = COALESCE(?, extra), track_batch = CASE WHEN is_service = 1 THEN 0 ELSE COALESCE(?, track_batch) END,
      track_serial = CASE WHEN is_service = 1 THEN 0 ELSE COALESCE(?, track_serial) END, warranty_months = COALESCE(?, warranty_months),
      wholesale_price = COALESCE(?, wholesale_price), wholesale_min = COALESCE(?, wholesale_min), shop_hide = COALESCE(?, shop_hide) WHERE id = ? AND org_id = ?`)
    .bind(f.sku, f.name, f.category, f.unit, f.hsn, f.gst_rate, f.purchase_price, f.sale_price, f.price_incl, f.reorder_level, f.barcode, f.location, f.extra, f.track_batch,
      f.track_serial, f.warranty_months, f.wholesale_price, f.wholesale_min, f.shop_hide, +c.params.id, c.org.id).run();
  if (!r.meta.changes) throw notFound('Item not found.');
  if (altStatement(c, +c.params.id, f)) await altStatement(c, +c.params.id, f).run();
  return json({ ok: true });
});
router.add('DELETE', '/api/items/:id', async (c) => {
  requireCan(c.user, 'items');
  const id = +c.params.id;
  // another business's item: not found; and the "has transactions" check only ever looks at this business's bills,
  // so the answer can never tell anyone whether someone else's item was sold
  if (!(await c.db.prepare(`SELECT 1 FROM items WHERE id = ? AND org_id = ?`).bind(id, c.org.id).first())) throw notFound('Item not found.');
  const used = await c.db.prepare(`SELECT EXISTS (SELECT 1 FROM doc_lines l JOIN docs d ON d.id = l.doc_id WHERE l.item_id = ?2 AND d.org_id = ?1)
      + EXISTS (SELECT 1 FROM stock_moves WHERE org_id = ?1 AND item_id = ?2) AS n`).bind(c.org.id, id).first();
  if (used.n) throw bad('This item has transactions and cannot be deleted.');
  await c.db.batch([c.db.prepare(`DELETE FROM items WHERE id = ? AND org_id = ?`).bind(id, c.org.id),
    c.db.prepare(`DELETE FROM item_codes WHERE item_id = ? AND org_id = ?`).bind(id, c.org.id)]);
  return json({ ok: true });
});
/* Bulk import from a spreadsheet (Items → Import, Customers & Suppliers → Import). The app reads the CSV or Excel file and
   sends up to 200 rows at a time. Each row is checked like the form; a name that is already here (any letter case) is skipped,
   or, when asked, the columns the file fills are updated on it. New rows, their opening stock and opening balances go in with
   one database batch, so a request never leaves half a row behind. */
const IMPORT_MAX = 200;
function importRows(b) {
  const rows = Array.isArray(b.rows) ? b.rows.filter((r) => r && typeof r === 'object' && !Array.isArray(r)) : [];
  if (!rows.length) throw bad('The file has no rows to import.');
  if (rows.length > IMPORT_MAX) throw bad(`Send at most ${IMPORT_MAX} rows at a time.`);
  return rows.map((r, i) => ({ r, n: Number.isInteger(r._row) && r._row > 0 ? r._row : i + 1 }));
}
const filled = (r, k) => r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '';
const rowError = (out, n, e) => { if (!(e instanceof HttpError)) throw e; out.errors.push({ row: n, error: e.message }); };
router.add('POST', '/api/import/items', async (c) => {
  requireCan(c.user, 'items');
  const rows = importRows(c.body), update = c.body.update === true, d = today();
  const [have, learnt] = await c.db.batch([c.db.prepare(`SELECT id, name, barcode, sku FROM items WHERE org_id = ?`).bind(c.org.id),
    c.db.prepare(`SELECT code FROM item_codes WHERE org_id = ?`).bind(c.org.id)]);
  const byName = new Map(have.results.map((i) => [i.name.toLowerCase(), i]));
  const codes = new Set([...have.results.flatMap((i) => [i.barcode, i.sku]), ...learnt.results.map((x) => x.code)].filter(Boolean));
  const out = { added: 0, updated: 0, skipped: [], errors: [] }, add = [], upd = [], seen = new Set();
  for (const { r, n } of rows) {
    try {
      const f = itemFields(r, c), key = f.name.toLowerCase();
      if (seen.has(key)) { out.skipped.push({ row: n, name: f.name, why: 'twice in this file' }); continue; }
      seen.add(key);
      const old = byName.get(key);
      if (old) {
        if (!update) { out.skipped.push({ row: n, name: f.name, why: 'already in your items' }); continue; }
        const sets = [], vals = [];
        for (const k of ['sale_price', 'purchase_price', 'gst_rate', 'hsn', 'unit', 'category', 'reorder_level', 'wholesale_price', 'wholesale_min']) if (filled(r, k)) { sets.push(`${k} = ?`); vals.push(f[k]); }
        if (filled(r, 'sale_price')) { sets.push('price_incl = ?'); vals.push(f.price_incl); }
        if (sets.length) upd.push(c.db.prepare(`UPDATE items SET ${sets.join(', ')} WHERE id = ? AND org_id = ?`).bind(...vals, old.id, c.org.id));
        out.updated++;
        continue;
      }
      for (const code of [f.barcode, f.sku].filter(Boolean)) if (codes.has(code)) throw bad(`Barcode or code ${code} is already used by another item.`);
      const openQty = f.is_service || !filled(r, 'opening_qty') ? 0 : num(r.opening_qty, 'Opening stock', { min: 0, max: 1e9 });
      const openRate = filled(r, 'opening_rate') ? toPaise(num(r.opening_rate, 'Opening stock rate', { min: 0 })) : f.purchase_price ?? 0;
      [f.barcode, f.sku].filter(Boolean).forEach((x) => codes.add(x));
      add.push({ f, openQty, openRate });
    } catch (e) { rowError(out, n, e); }
  }
  if (add.length) {
    const ins = await c.db.batch(add.map(({ f }) => c.db.prepare(`INSERT INTO items (org_id, sku, name, category, unit, hsn, gst_rate, purchase_price, sale_price, reorder_level, is_service, avg_cost, barcode,
        location, extra, track_batch, track_serial, warranty_months, price_incl, wholesale_price, wholesale_min, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?, ?, ?, ?) RETURNING *`)
      .bind(c.org.id, f.sku, f.name, f.category, f.unit, f.hsn, f.gst_rate, f.purchase_price ?? 0, f.sale_price, f.reorder_level, f.is_service, f.purchase_price ?? 0, f.barcode, f.location,
        f.extra ?? cleanExtra(fieldsOf(c.org), 'item', {}), f.price_incl, f.wholesale_price ?? 0, f.wholesale_min ?? 0, nowIso())));
    const opening = add.map((a, i) => ({ item: ins[i].results[0], qty: roundQ(a.openQty), value: Math.round(roundQ(a.openQty) * a.openRate) })).filter((x) => x.qty > 0);
    const wh = opening.length ? await warehouseOf(c, +c.body.warehouse_id || 0) : null;
    const st = opening.length ? await openingStockStatements(c, wh, opening, d) : [];
    await c.db.batch([...st, ...upd, auditStatement(c, 'items imported', `${add.length} new${upd.length ? `, ${upd.length} updated` : ''}`)]);
    out.added = add.length;
    out.opening = opening.length;
  } else if (upd.length) await c.db.batch([...upd, auditStatement(c, 'items imported', `${upd.length} updated`)]);
  return json(out);
});
router.add('POST', '/api/import/parties', async (c) => {
  requireCan(c.user, 'masters');
  const rows = importRows(c.body), update = c.body.update === true, d = today(), money = can(c.user, 'finance');
  const { results: have } = await c.db.prepare(`SELECT id, name FROM parties WHERE org_id = ?`).bind(c.org.id).all();
  const byName = new Map(have.map((p) => [p.name.toLowerCase(), p]));
  const out = { added: 0, updated: 0, skipped: [], errors: [] }, add = [], upd = [], seen = new Set();
  for (const { r, n } of rows) {
    try {
      const f = partyFields({ ...r, kind: kindOf(r.kind) }, c), key = f.name.toLowerCase();
      if (seen.has(key)) { out.skipped.push({ row: n, name: f.name, why: 'twice in this file' }); continue; }
      seen.add(key);
      const old = byName.get(key);
      if (old) {
        if (!update) { out.skipped.push({ row: n, name: f.name, why: 'already in your contacts' }); continue; }
        const sets = [], vals = [];
        for (const k of ['phone', 'email', 'gstin', 'state', 'address', 'city', 'pincode', 'credit_limit', 'credit_days']) if (filled(r, k)) { sets.push(`${k} = ?`); vals.push(f[k]); }
        if (sets.length) upd.push(c.db.prepare(`UPDATE parties SET ${sets.join(', ')} WHERE id = ? AND org_id = ?`).bind(...vals, old.id, c.org.id));
        out.updated++;
        continue;
      }
      const bal = filled(r, 'opening_balance') ? toPaise(num(r.opening_balance, 'Opening balance', { min: -1e12, max: 1e12 })) : 0;
      if (bal && !money) throw bad('Opening balances need the accounts (finance) right. Ask the owner, or leave that column empty.');
      add.push({ f, bal });
    } catch (e) { rowError(out, n, e); }
  }
  if (add.length) {
    const ins = await c.db.batch(add.map(({ f }) => c.db.prepare(`INSERT INTO parties (org_id, name, kind, phone, email, gstin, state, address, credit_limit, credit_days, city, pincode, extra, lang, vip, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?) RETURNING id, name`).bind(c.org.id, f.name, f.kind, f.phone, f.email, f.gstin, f.state, f.address, f.credit_limit, f.credit_days, f.city, f.pincode,
      f.extra ?? cleanExtra(fieldsOf(c.org), 'party', {}), f.lang ?? '', nowIso())));
    const st = add.flatMap((a, i) => (a.bal ? partyOpeningStatements(c, ins[i].results[0], a.bal, d) : []));
    await c.db.batch([...st, ...upd, auditStatement(c, 'contacts imported', `${add.length} new${upd.length ? `, ${upd.length} updated` : ''}`)]);
    out.added = add.length;
    out.opening = add.filter((a) => a.bal).length;
  } else if (upd.length) await c.db.batch([...upd, auditStatement(c, 'contacts imported', `${upd.length} updated`)]);
  return json(out);
});
/* customer / supplier / both from what people write in that column (also Hindi words); empty = customer */
function kindOf(v) {
  const t = String(v ?? '').trim().toLowerCase();
  if (!t) return 'customer';
  if (/both|dono|दोनों/.test(t)) return 'both';
  if (/supp|vendor|seller|creditor|party.*purchase|विक्रेता|सप्लायर/.test(t)) return 'supplier';
  if (/cust|buyer|client|debtor|grahak|ग्राहक/.test(t)) return 'customer';
  return t;
}
const roundQ = (q) => Math.round((+q || 0) * 1000) / 1000;
router.add('POST', '/api/items/:id/codes', async (c) => json(await learnCode(c, +c.params.id, c.body)));
/* Scanner lookup: barcode, SKU, the printed label code ST<id>, or a code learnt while receiving */
router.add('GET', '/api/items/lookup', async (c) => {
  const code = String(c.url.searchParams.get('code') || '').trim();
  if (!code) throw bad('Scan or type a code.');
  // the app's code, a learnt code, or a QR with the product written in it (src/codes.js)
  const f = await findItem(c, code);
  if (!f.item) throw new HttpError(404, `No item matches “${code.slice(0, 80)}”.`, { candidates: f.candidates, code: codeKey(code) });
  const rv = await reservedStatement(c.db, c.org.id, f.item.id).first();
  return json({ ...withReserved(itemOut(f.item, c), rv && rv.qty), pack_qty: f.pack, matched_by: f.how });
});
router.add('GET', '/api/items/:id/moves', async (c) => {
  const rows = await rep.itemMoves(c.db, c.org, +c.params.id);
  return json({ rows: seesCosts(c.user) ? rows : rows.map((r) => noCosts({ ...r }, ['unit_cost', 'value'])) });
});

router.add('GET', '/api/warehouses', async (c) => {
  const { results } = await c.db.prepare(`SELECT w.*, COALESCE((SELECT SUM(s.qty * i.avg_cost) FROM stock s JOIN items i ON i.id = s.item_id WHERE s.org_id = w.org_id AND s.warehouse_id = w.id AND s.qty > 0), 0) AS value
      FROM warehouses w WHERE w.org_id = ? ORDER BY w.id`).bind(c.org.id).all();
  const costs = seesCosts(c.user);
  return json({ rows: results.map(({ value, ...w }) => (costs ? { ...w, value: R(value) } : w)) });
});
router.add('POST', '/api/warehouses', async (c) => {
  requireCan(c.user, 'stock');
  const name = reqStr(c.body.name, 'Warehouse name', 80);
  if (await c.db.prepare(`SELECT 1 FROM warehouses WHERE org_id = ? AND name = ?`).bind(c.org.id, name).first()) throw bad('That warehouse already exists.');
  await checkCount(c.db, c.org, 'warehouses');
  const max = planOf(c.org).warehouses;
  const row = await c.db.prepare(`INSERT INTO warehouses (org_id, name) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM warehouses WHERE org_id = ?1) < ?3 RETURNING *`)
    .bind(c.org.id, name, Number.isFinite(max) ? max : 1e9).first();
  if (!row) throw countError(c.org, 'warehouses');
  return json(row);
});

/* ======================================================================= accounts */
router.add('GET', '/api/accounts', async (c) => {
  const rows = await rep.accountBalances(c.db, c.org.id, '0001-01-01', '9999-12-31');
  const full = canView(c.user, 'finance') || canView(c.user, 'reports');
  if (!full) {      // a role that sees neither finance nor reports gets the cash/bank/UPI accounts only (the dashboard shows those balances anyway)
    return json({ rows: rows.filter((a) => a.is_cash).map((a) => ({ id: a.id, code: a.code, name: a.name, type: a.type, sys: a.sys, is_cash: a.is_cash, balance: R(a.dr - a.cr) })) });
  }
  return json({ rows: rows.map((a) => ({ ...a, bal: a.dr - a.cr, balance: R(['asset', 'expense'].includes(a.type) ? a.dr - a.cr : a.cr - a.dr) })) });
});
router.add('POST', '/api/accounts', async (c) => {
  requireCan(c.user, 'finance');
  const code = reqStr(c.body.code, 'Code', 10), name = reqStr(c.body.name, 'Name', 80);
  const type = oneOf(c.body.type, ['asset', 'liability', 'equity', 'income', 'expense'], 'Type');
  if (await c.db.prepare(`SELECT 1 FROM accounts WHERE org_id = ? AND code = ?`).bind(c.org.id, code).first()) throw bad('That account code is in use.');
  return json(await c.db.prepare(`INSERT INTO accounts (org_id, code, name, type, is_cash) VALUES (?, ?, ?, ?, ?) RETURNING *`)
    .bind(c.org.id, code, name, type, type === 'asset' && c.body.is_cash ? 1 : 0).first());
});
router.add('GET', '/api/accounts/:id/ledger', async (c) => json(await rep.accountLedger(c.db, c.org, +c.params.id, c.url.searchParams)));

/* ======================================================================= documents */
router.add('GET', '/api/docs', async (c) => {
  const q = c.url.searchParams;
  const where = ['d.org_id = ?'], args = [c.org.id];
  if (q.get('type')) { where.push('d.type = ?'); args.push(q.get('type').toUpperCase()); }
  // "due" is every bill with money still to come (unpaid or part-paid); late=1 keeps those past their due date
  if (q.get('status') === 'due') where.push("d.status IN ('unpaid','partial')");
  else if (q.get('status')) { where.push('d.status = ?'); args.push(q.get('status')); }
  if (q.get('late')) { where.push("d.status IN ('unpaid','partial') AND COALESCE(d.due_date, d.date) < ?"); args.push(today()); }
  if (q.get('party_id')) { where.push('d.party_id = ?'); args.push(+q.get('party_id')); }
  if (q.get('from')) { where.push('d.date >= ?'); args.push(date(q.get('from'))); }
  if (q.get('to')) { where.push('d.date <= ?'); args.push(date(q.get('to'))); }
  if (q.get('q')) { where.push('(d.number LIKE ? OR p.name LIKE ?)'); args.push(`%${q.get('q')}%`, `%${q.get('q')}%`); }
  const cf = extraFilter(fieldsOf(c.org), 'doc', q, 'd.extra');
  if (limitedView(c.user)) {      // custom (or changed) role: only the sides it may see
    const types = Object.keys(DOC_TYPES).filter((t) => canView(c.user, DOC_TYPES[t].side));
    where.push(`d.type IN (${types.map((t) => `'${t}'`).join(',') || "''"})`);
  }
  const limit = Math.min(500, +q.get('limit') || 100), offset = Math.max(0, +q.get('offset') || 0);
  const { results } = await c.db.prepare(`SELECT d.id, d.type, d.number, d.date, d.due_date, d.status, d.total, d.paid, d.taxable, d.ref_id, d.extra, d.party_id, p.name AS party
      FROM docs d LEFT JOIN parties p ON p.id = d.party_id WHERE ${where.join(' AND ')}${cf.sql} ORDER BY d.date DESC, d.id DESC LIMIT ? OFFSET ?`)
    .bind(...args, ...cf.args, limit, offset).all();
  return json({ rows: results.map((r) => ({ ...r, extra: extraOf(r.extra), total: R(r.total), paid: R(r.paid), taxable: R(r.taxable), balance: R(r.total - r.paid) })) });
});

/* the strip over a bill list: money still to come (or to pay), the late part, and this month's bills */
router.add('GET', '/api/docs-summary', async (c) => {
  const type = String(c.url.searchParams.get('type') || '').toUpperCase();
  if (!Object.hasOwn(DOC_TYPES, type)) throw bad('Which kind of document?');
  if (!canView(c.user, DOC_TYPES[type].side)) throw forbidden('Your role cannot see this.');
  const t = today();
  const r = await c.db.prepare(`SELECT COUNT(CASE WHEN status IN ('unpaid','partial') THEN 1 END) AS due_n, COALESCE(SUM(CASE WHEN status IN ('unpaid','partial') THEN total - paid END), 0) AS due,
      COUNT(CASE WHEN status IN ('unpaid','partial') AND COALESCE(due_date, date) < ?2 THEN 1 END) AS late_n,
      COALESCE(SUM(CASE WHEN status IN ('unpaid','partial') AND COALESCE(due_date, date) < ?2 THEN total - paid END), 0) AS late,
      COUNT(CASE WHEN date >= ?3 AND status != 'cancelled' THEN 1 END) AS month_n, COALESCE(SUM(CASE WHEN date >= ?3 AND status != 'cancelled' THEN total END), 0) AS month,
      COUNT(CASE WHEN status = 'paid' THEN 1 END) AS paid_n, COUNT(CASE WHEN status != 'cancelled' THEN 1 END) AS all_n
    FROM docs WHERE org_id = ?1 AND type = ?4`).bind(c.org.id, t, t.slice(0, 8) + '01', type).first();
  return json({ due: R(r.due), due_n: r.due_n, late: R(r.late), late_n: r.late_n, month: R(r.month), month_n: r.month_n, paid_n: r.paid_n, all_n: r.all_n });
});
async function docDetail(c, id) {
  const d = await c.db.prepare(`SELECT d.*, w.name AS warehouse FROM docs d LEFT JOIN warehouses w ON w.id = d.warehouse_id WHERE d.id = ? AND d.org_id = ?`).bind(id, c.org.id).first();
  if (!d) throw notFound('Document not found.');
  if (c.user && !canView(c.user, DOC_TYPES[d.type].side)) throw forbidden('Your role cannot see this document.');
  // everything else about the document in one D1 call (it was seven separate calls)
  const st = [
    c.db.prepare(`SELECT l.*, i.name AS item, i.unit, i.hsn, i.is_service, i.location, i.track_batch, i.track_serial, i.extra AS item_extra FROM doc_lines l LEFT JOIN items i ON i.id = l.item_id WHERE l.doc_id = ? ORDER BY l.id`).bind(id),
    c.db.prepare(`SELECT * FROM parties WHERE id = ?`).bind(d.party_id),
    c.db.prepare(`SELECT id, type, number, date, status, total FROM docs WHERE ref_id = ? AND org_id = ? ORDER BY id`).bind(id, c.org.id),
    c.db.prepare(`SELECT pa.amount, pa.note_id, p.id, p.number, p.date, p.kind, n.number AS note_number FROM payment_allocs pa
        LEFT JOIN payments p ON p.id = pa.payment_id LEFT JOIN docs n ON n.id = pa.note_id WHERE pa.doc_id = ?`).bind(id),
  ];
  const at = {};
  if (d.ref_id) at.parent = st.push(c.db.prepare(`SELECT id, type, number, date, status FROM docs WHERE id = ?`).bind(d.ref_id)) - 1;
  // goods of a bill-first bill written off (damaged / lost on the way)
  if (d.type === 'BILL' && d.transit) at.wos = st.push(c.db.prepare(`SELECT * FROM write_offs WHERE bill_id = ? AND org_id = ? ORDER BY id`).bind(id, c.org.id)) - 1;
  // loyalty points this invoice earned and used, and the customer's balance now (printed on the bill)
  if (['INV', 'SRET'].includes(d.type)) at.pts = st.push(c.db.prepare(`SELECT SUM(CASE WHEN kind = 'earn' THEN points ELSE 0 END) AS earned,
        -SUM(CASE WHEN kind IN ('redeem', 'unredeem') THEN points ELSE 0 END) AS used, SUM(CASE WHEN kind = 'return' THEN -points ELSE 0 END) AS taken,
        (SELECT COALESCE(SUM(points), 0) FROM loyalty_points WHERE org_id = ?1 AND party_id = ?3) AS balance, COUNT(*) AS n
      FROM loyalty_points WHERE org_id = ?1 AND doc_id = ?2`).bind(c.org.id, id, d.party_id)) - 1;
  const rs = await c.db.batch(st), one = (k) => (k === undefined ? null : rs[k].results[0] ?? null);
  const [lines, partyRes, children, pays] = rs, party = partyRes.results[0] ?? null;
  const parent = one(at.parent), wos = at.wos === undefined ? { results: [] } : rs[at.wos], pts = one(at.pts);
  const money = (x) => R(x), defs = fieldsOf(c.org), side = DOC_TYPES[d.type].side;
  return {
    ...d, extra: extraOf(d.extra), print_fields: [...printExtra(defs, 'doc', d.extra, side), ...printExtra(defs, 'party', party && party.extra)], taxable: money(d.taxable), cgst: money(d.cgst), sgst: money(d.sgst), igst: money(d.igst), round_off: money(d.round_off),
    total: money(d.total), paid: money(d.paid), balance: money(d.total - d.paid), label: DOC_TYPES[d.type].label, side: DOC_TYPES[d.type].side,
    needs_ewb: needsEwb({ ...d, total: money(d.total) }), ewb_limit: EWB_LIMIT,
    party: party && { ...party, extra: extraOf(party.extra) }, parent, children: children.results.map((x) => ({ ...x, total: money(x.total) })),
    settlements: pays.results.map((p) => ({ ...p, amount: money(p.amount), number: p.number || p.note_number })), write_offs: wos.results.map(writeOffOut),
    lines: lines.results.map(({ item_extra, ...l }) => ({ ...l, print_extra: printExtra(defs, 'item', item_extra).map((x) => `${x.label}: ${x.value}`).join(' · '), rate: l.rate / 100, taxable: money(l.taxable), cgst: money(l.cgst), sgst: money(l.sgst), igst: money(l.igst),
      total: money(l.total), cost: c.user && !seesCosts(c.user) ? undefined : money(l.cost),
      // a bill booked before its goods came: returns only from what came, receipts from what has not
      remaining: Math.round((d.transit && d.type === 'BILL' ? l.recv_qty - l.done_qty : l.qty - l.done_qty) * 1000) / 1000,
      to_receive: d.transit && d.type === 'BILL' && l.item_id && !l.is_service ? Math.round((l.qty - l.recv_qty - l.short_qty) * 1000) / 1000 : 0 })),
    org: orgOut(c.org), ...fileUrls(printOf(c.org), '/api/org/files'),
    points: pts && pts.n ? { earned: pts.earned, used: pts.used, taken: pts.taken, balance: pts.balance } : null,
  };
}
router.add('GET', '/api/docs/:id', async (c) => json(await docDetail(c, +c.params.id)));
router.add('POST', '/api/docs', async (c) => json(await docDetail(c, (await createDoc(c, c.body)).id)));
router.add('POST', '/api/docs/:id/cancel', async (c) => { await cancelDoc(c, +c.params.id); return json(await docDetail(c, +c.params.id)); });
router.add('POST', '/api/docs/:id/approve', async (c) => { await approveDoc(c, +c.params.id); return json(await docDetail(c, +c.params.id)); });
router.add('POST', '/api/docs/:id/write-off', async (c) => json(await writeOff(c, +c.params.id, c.body)));
router.add('POST', '/api/write-offs/:id/cancel', async (c) => json(await cancelWriteOff(c, +c.params.id)));
/* transit claims followed up: src/claims.js */
router.add('GET', '/api/claims', async (c) => json(await listClaims(c, c.url.searchParams.get('status') || 'open')));
router.add('GET', '/api/claims/:id', async (c) => json(await claimDetail(c, +c.params.id)));
router.add('PUT', '/api/claims/:id', async (c) => json(await saveClaim(c, +c.params.id, c.body)));
router.add('POST', '/api/claims/:id/receive', async (c) => json(await claimReceipt(c, +c.params.id, c.body)));
router.add('POST', '/api/claims/:id/close', async (c) => json(await closeClaim(c, +c.params.id, c.body)));
router.add('POST', '/api/claim-entries/:id/cancel', async (c) => json(await cancelClaimEntry(c, +c.params.id)));

/* A ready-to-post draft of the next document in the chain, with the quantities still open. */
router.add('GET', '/api/docs/:id/convert', async (c) => {
  const src = await docDetail(c, +c.params.id);
  const to = (c.url.searchParams.get('to') || '').toUpperCase();
  const T = own(DOC_TYPES, to);
  if (!T || !T.from.includes(src.type)) throw bad(`Cannot make a ${to} from a ${src.type}.`);
  if (src.status === 'pending') throw bad(`${src.number} is waiting for approval by the owner or an admin.`);
  const receiving = to === 'GRN' && src.type === 'BILL', short = to === 'DNOTE' && c.url.searchParams.get('short') === '1';
  if ((receiving || short) && src.transit !== 1) throw bad(`${src.number} has no goods left to receive.`);
  if (short) {      // shortage note: what has not come, at the bill's price
    const lines = src.lines.filter((l) => l.to_receive > 0.0005).map((l) => ({ item_id: l.item_id, item: l.item, unit: l.unit, description: l.description, qty: l.to_receive,
      rate: l.rate, discount_pct: l.discount_pct, gst_rate: l.gst_rate, src_line_id: l.id }));
    return json({ type: to, short: true, party_id: src.party_id, ref_id: src.id, ref_number: src.number, ref_type: src.type, warehouse_id: src.warehouse_id, date: today(),
      notes: `Goods short received against ${src.party_ref ? 'bill ' + src.party_ref + ' / ' : ''}${src.number}`, lines });
  }
  if (T.note) {     // value note: every line of the bill/invoice, the user types the rate difference per unit
    return json({ type: to, party_id: src.party_id, ref_id: src.id, ref_number: src.number, warehouse_id: src.warehouse_id, date: today(), extra: src.extra,
      export_type: src.export_type || '', currency: src.currency || '', fx_rate: src.fx_rate || 0,
      lines: src.lines.map((l) => ({ item_id: l.item_id, item: l.item, unit: l.unit, description: l.description || l.item, qty: l.qty, rate: '', discount_pct: 0, gst_rate: l.gst_rate, orig_rate: l.rate })) });
  }
  const left = (l) => (receiving ? l.to_receive : l.remaining);
  const lines = src.lines.filter((l) => left(l) > 0.0005).map((l) => ({
    item_id: l.item_id, item: l.item, unit: l.unit, description: l.description, qty: left(l), rate: l.rate,
    discount_pct: l.discount_pct, gst_rate: l.gst_rate, src_line_id: l.id, batch_no: l.batch_no || '', expiry: l.expiry || '',
    serials: l.serials && Math.abs(left(l) - l.qty) < 0.0005 ? l.serials : '', src_serials: l.serials || '',
    track_batch: l.track_batch, track_serial: l.track_serial, location: l.location, is_service: l.is_service ? 1 : 0,
    uom: l.uom || '', uom_factor: l.uom_factor || 0,
  }));
  if (!lines.length) throw bad(`Nothing left to ${['SRET', 'PRET'].includes(to) ? 'return' : receiving ? 'receive' : 'process'} on ${src.number}.`);
  return json({ type: to, party_id: src.party_id, ref_id: src.id, ref_number: src.number, ref_type: src.type, warehouse_id: src.warehouse_id, date: today(), extra: src.extra,
    party_ref: src.party_ref || '', export_type: src.export_type || '', currency: src.currency || '', fx_rate: src.fx_rate || 0, lines });
});

/* Print design of one document (presentation only, so it can change after saving; '' goes back to the business default) */
router.add('PUT', '/api/docs/:id/design', async (c) => {
  const d = await c.db.prepare(`SELECT id, type, number FROM docs WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!d) throw notFound('Document not found.');
  requireCan(c.user, DOC_TYPES[d.type].side === 'sales' ? 'sales' : 'purchase');
  const design = String(c.body.design || '');
  if (design && !LAYOUTS.includes(design)) throw bad(`Design must be one of: ${LAYOUTS.join(', ')}.`);
  await c.db.batch([c.db.prepare(`UPDATE docs SET design = ? WHERE id = ?`).bind(design || null, d.id), auditStatement(c, 'design', `${d.number}: ${design || 'default'}`)]);
  return json({ ok: true, design: design || null });
});

/* Recurring: the document is made again by itself every week / month / quarter / year (src/recurring.js) */
router.add('POST', '/api/docs/:id/recurring', async (c) => json(await createRecurring(c, +c.params.id)));
router.add('GET', '/api/recurring', async (c) => json({ rows: await listRecurring(c) }));
router.add('GET', '/api/recurring/:id', async (c) => json(await getRecurring(c, +c.params.id)));
router.add('PUT', '/api/recurring/:id', async (c) => json(await updateRecurring(c, +c.params.id)));
router.add('POST', '/api/recurring/:id/copy', async (c) => json(await copyRecurring(c, +c.params.id)));
router.add('POST', '/api/recurring/:id/skip', async (c) => json(await skipRecurring(c, +c.params.id)));
router.add('POST', '/api/recurring/sent', async (c) => { requireCan(c.user, 'sales'); return json({ marked: await markSent(c, c.body.ids) }); });
router.add('POST', '/api/recurring/:id/stop', async (c) => { await stopRecurring(c, +c.params.id); return json({ ok: true }); });
router.add('POST', '/api/recurring/:id/resume', async (c) => { await resumeRecurring(c, +c.params.id); return json({ ok: true }); });
router.add('POST', '/api/recurring/run', async (c) => {
  if (c.user.role !== 'owner') throw forbidden('Only the business owner can do this.');
  return json(await runDue(c.env, c.org.id));
});

/* Repeat: a new draft of the same type, party and lines as an earlier document, dated today (monthly bills,
   regular orders). It is only a draft for the new-document form; nothing is saved or linked to the original. */
const REPEATABLE = ['INV', 'BILL', 'QUOTE', 'SO', 'PO'];
router.add('GET', '/api/docs/:id/copy', async (c) => {
  const src = await docDetail(c, +c.params.id);
  if (!REPEATABLE.includes(src.type)) throw bad(`A ${src.type} cannot be repeated.`);
  return json({ type: src.type, party_id: src.party_id, warehouse_id: src.warehouse_id, date: today(), extra: src.extra, notes: src.notes || '', design: src.design || '',
    lines: src.lines.map((l) => ({ item_id: l.item_id, item: l.item, unit: l.unit, description: l.description, qty: l.qty, rate: l.rate, discount_pct: l.discount_pct, gst_rate: l.gst_rate })) });
});

/* GST portal files: e-invoice (IRP) and e-way bill JSON, and the numbers the portal gives back */
const download = (name, body, type = 'application/json') => new Response(body, { headers: {
  'Content-Type': type + '; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"`, 'Cache-Control': 'no-store' } });
router.add('GET', '/api/docs/:id/einvoice', async (c) => {
  requireFeature(c.org, 'einvoice');
  const d = await docDetail(c, +c.params.id);
  return download(`einvoice-${d.number}.json`, JSON.stringify([einvoiceJson(d)], null, 2));
});
router.add('GET', '/api/docs/:id/ewaybill', async (c) => {
  requireFeature(c.org, 'einvoice');
  const d = await docDetail(c, +c.params.id);
  return download(`ewaybill-${d.number}.json`, JSON.stringify(ewaybillJson(d, Object.fromEntries(c.url.searchParams)), null, 2));
});
/* E-way bills to act on: goods over Rs 50,000 moved without one (last 60 days), and ones that run out within 2 days or ran out
   in the last 7. Only for document kinds this role may see. */
router.add('GET', '/api/ewaybills', async (c) => {
  const types = EWB_TYPES.filter((t) => canView(c.user, DOC_TYPES[t].side));
  if (!types.length) throw forbidden();
  const q = types.map(() => '?').join(','), t0 = today(), soon = addDays(t0, 2), from = addDays(t0, -60), since = addDays(t0, -7);
  const sel = `SELECT d.id, d.type, d.number, d.date, d.total, d.ewb_no, d.ewb_date, d.ewb_valid, p.name AS party FROM docs d LEFT JOIN parties p ON p.id = d.party_id`;
  const [miss, exp] = await c.db.batch([
    c.db.prepare(`${sel} WHERE d.org_id = ? AND d.type IN (${q}) AND d.status != 'cancelled' AND d.ewb_no = '' AND d.total > ? AND d.date >= ? ORDER BY d.date DESC, d.id DESC LIMIT 200`)
      .bind(c.org.id, ...types, EWB_LIMIT * 100, from),
    c.db.prepare(`${sel} WHERE d.org_id = ? AND d.type IN (${q}) AND d.status != 'cancelled' AND d.ewb_no != '' AND d.ewb_valid != '' AND d.ewb_valid BETWEEN ? AND ? ORDER BY d.ewb_valid, d.id LIMIT 200`)
      .bind(c.org.id, ...types, since, soon),
  ]);
  const out = (r) => ({ ...r, total: R(r.total), label: DOC_TYPES[r.type].label });
  return json({ limit: EWB_LIMIT, today: t0, missing: miss.results.map(out), expiring: exp.results.map((r) => ({ ...out(r), expired: r.ewb_valid < t0 })) });
});
router.add('PUT', '/api/docs/:id/gst-refs', async (c) => {
  requireCan(c.user, 'sales');
  const b = c.body;
  // an export's shipping bill comes after the invoice: port code, shipping bill number and date (left as they are when not sent)
  const keep = (k, v) => (b[k] === undefined ? null : v);
  // e-way bill validity: typed in, or worked out from the bill's date and the distance (1 day per 200 km)
  const ewbNo = str(b.ewb_no, 20).replace(/\s+/g, ''), ewbKm = Math.max(0, Math.min(4000, Math.round(+b.ewb_km || 0)));
  if (ewbNo && !/^\d{12}$/.test(ewbNo)) throw bad('An e-way bill number has 12 digits.');
  const ewbValid = !ewbNo ? '' : b.ewb_valid ? date(b.ewb_valid, 'Valid until') : ewbValidUntil(b.ewb_date, ewbKm);
  const r = await c.db.prepare(`UPDATE docs SET irn = ?, ack_no = ?, ack_date = ?, ewb_no = ?, ewb_date = ?, ewb_km = ?, ewb_valid = ?,
      port_code = COALESCE(?, port_code), sb_no = COALESCE(?, sb_no), sb_date = COALESCE(?, sb_date) WHERE id = ? AND org_id = ?`)
    .bind(str(b.irn, 64), str(b.ack_no, 20), str(b.ack_date, 30), ewbNo, ewbNo ? str(b.ewb_date, 30) : '', ewbNo ? ewbKm : 0, ewbValid,
      keep('port_code', str(b.port_code, 10).toUpperCase().replace(/[^A-Z0-9]/g, '')), keep('sb_no', str(b.sb_no, 20).replace(/[^0-9A-Za-z]/g, '')),
      keep('sb_date', b.sb_date ? date(b.sb_date, 'Shipping bill date') : ''), +c.params.id, c.org.id).run();
  if (!r.meta.changes) throw notFound('Document not found.');
  return json({ ok: true });
});
/* Customer link for a document: view, print/download and pay by UPI. Shared on WhatsApp with a banner card.
   Only roles that may sell can create one; anyone with the link can read the document until the link is revoked. */
async function shareToken(c, docId) {
  const d = await c.db.prepare(`SELECT share_token FROM docs WHERE id = ? AND org_id = ?`).bind(docId, c.org.id).first();
  if (!d) throw notFound('Document not found.');
  if (d.share_token) return d.share_token;
  requireCan(c.user, 'sales');
  await c.db.prepare(`UPDATE docs SET share_token = ? WHERE id = ? AND org_id = ? AND share_token IS NULL`).bind(randomHex(12), docId, c.org.id).run();
  return (await c.db.prepare(`SELECT share_token FROM docs WHERE id = ? AND org_id = ?`).bind(docId, c.org.id).first()).share_token;
}
/* The customer's language: ?lang= (then remembered on the contact), else the contact's, else the business default */
async function langFor(c, p) {
  const want = c.url.searchParams.get('lang');
  if (LANGS.includes(want)) {
    if (p && p.id && p.lang !== want && (can(c.user, 'sales') || can(c.user, 'khata'))) await c.db.prepare(`UPDATE parties SET lang = ? WHERE id = ? AND org_id = ?`).bind(want, p.id, c.org.id).run();
    return want;
  }
  return cleanLang(p && p.lang, cleanLang(c.org.msg_lang));
}
router.add('GET', '/api/docs/:id/share', async (c) => {
  requireCan(c.user, 'sales');
  const d = await docDetail(c, +c.params.id);
  const p = d.party || {}, paise = (x) => Math.round(x * 100);
  const lang = await langFor(c, p), L = phrases(lang);
  const url = withLang(`${c.url.origin}/i/${await shareToken(c, d.id)}`, lang);
  const owes = d.type === 'INV' && d.balance > 0, upi = owes && c.org.upi_id, label = L.docLabel(d.type, d.label);
  const status = d.type === 'INV' ? (d.balance <= 0 ? L.paid : `${L.due}: *${inrW(paise(d.balance))}*`) : '';
  const wa = [`*${c.org.name}*`, `${label} *${d.number}* · ${fd(d.date)}`, '', L.hello(p.name || ''), `${L.amount}: *${inrW(paise(d.total))}*`,
    ...(status ? [status] : []), ...(upi ? [`UPI: ${c.org.upi_id}`] : []), '', upi ? L.viewDocPay : L.viewDoc, url, '', L.sentVia(BRAND)].join('\n');
  const sms = `${L.smsDoc(c.org.name, label, d.number, fd(d.date), rs(paise(d.total)), owes ? rs(paise(d.balance)) : '', url)} -${BRAND}`;
  return json({ url, lang, file_name: `${d.number.replace(/[^\w.-]+/g, '-')}.pdf`, ...sendLinks(p.phone, wa, sms) });
});
/* Stop sharing one document: its link stops working at once, and sharing it again makes a new link. */
router.add('POST', '/api/docs/:id/share/revoke', async (c) => {
  requireCan(c.user, 'sales');
  const r = await c.db.prepare(`UPDATE docs SET share_token = NULL WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).run();
  if (!r.meta.changes) throw notFound('Document not found.');
  await c.db.batch([auditStatement(c, 'revoke document link', String(+c.params.id))]);
  return json({ ok: true });
});
/* Stop sharing one party's khata statement link. */
router.add('POST', '/api/khata/:party/revoke-link', async (c) => {
  requireCan(c.user, 'khata');
  const r = await c.db.prepare(`UPDATE parties SET khata_token = NULL WHERE id = ? AND org_id = ?`).bind(+c.params.party, c.org.id).run();
  if (!r.meta.changes) throw notFound('Contact not found.');
  await c.db.batch([auditStatement(c, 'revoke khata link', String(+c.params.party))]);
  return json({ ok: true });
});
/* Owner/admin panic button: every customer link of this business (invoices and khata statements) stops working. */
router.add('POST', '/api/org/revoke-links', async (c) => {
  requireCan(c.user, 'settings');
  const [d, k] = await c.db.batch([c.db.prepare(`UPDATE docs SET share_token = NULL WHERE org_id = ? AND share_token IS NOT NULL`).bind(c.org.id),
    c.db.prepare(`UPDATE parties SET khata_token = NULL WHERE org_id = ? AND khata_token IS NOT NULL`).bind(c.org.id),
    auditStatement(c, 'revoke all customer links')]);
  return json({ ok: true, invoices: d.meta.changes, khata: k.meta.changes });
});
const PUBLIC_DOCS = ['INV', 'SRET', 'CNOTE', 'QUOTE', 'SO', 'DN'];
router.add('GET', '/api/public/doc/:token', async (c) => {
  await rateLimit(c.env, 'dview:' + (clientIp(c)), 120, 600);
  const t = String(c.params.token || '');
  const row = /^[0-9a-f]{24}$/.test(t) ? await c.db.prepare(`SELECT id, org_id, party_id FROM docs WHERE share_token = ?`).bind(t).first() : null;
  if (!row) throw notFound('This link is not valid.');
  c.org = await c.db.prepare(`SELECT * FROM orgs WHERE id = ?`).bind(row.org_id).first();
  const d = await docDetail(c, row.id);
  if (!PUBLIC_DOCS.includes(d.type) || d.status === 'cancelled') throw notFound('This link is not valid.');
  const o = d.org, p = d.party || {};
  const vaada = d.type === 'INV' && d.status !== 'cancelled' && row.party_id ? await publicVaada(c, c.org, row.party_id, 'inv') : null;
  return json({ vaada,   // only what is printed on the document: no costs, margins, links to other records or internal ids
    type: d.type, label: d.label, side: d.side, number: d.number, date: d.date, due_date: d.due_date, status: d.status, place_of_supply: d.place_of_supply,
    inter_state: d.inter_state, taxable: d.taxable, cgst: d.cgst, sgst: d.sgst, igst: d.igst, round_off: d.round_off, total: d.total, paid: d.paid, balance: d.balance,
    notes: d.notes, print_fields: d.print_fields, irn: d.irn, ack_no: d.ack_no, ack_date: d.ack_date, ewb_no: d.ewb_no, ewb_date: d.ewb_date, warehouse: '',
    parent: d.parent && ['SRET', 'CNOTE'].includes(d.type) ? { number: d.parent.number, date: d.parent.date } : null,
    org: { name: o.name, gstin: o.gstin, state: o.state, address: o.address, phone: o.phone, upi_id: o.upi_id, email: o.email, print: o.print, ref: c.org.ref_code || '' },
    ...fileUrls(o.print, `/api/public/doc/${t}/file`),
    party: { name: p.name, gstin: p.gstin, address: p.address, phone: p.phone, state: p.state },
    lines: d.lines.map((l) => ({ item: l.item, description: l.description, hsn: l.hsn, unit: l.unit, qty: l.qty, rate: l.rate, discount_pct: l.discount_pct,
      gst_rate: l.gst_rate, taxable: l.taxable, cgst: l.cgst, sgst: l.sgst, igst: l.igst, total: l.total, print_extra: l.print_extra })),
  });
}, { public: true });

/* logo / signature on the customer's link: only for a business that has a shared document with this token */
router.add('GET', '/api/public/doc/:token/file/:kind', async (c) => {
  await rateLimit(c.env, 'dfile:' + clientIp(c), 300, 600);      // a shared bill loads its logo and signature: a few per view
  const t = String(c.params.token || ''), kind = oneOf(c.params.kind, FILE_KINDS, 'File');
  const row = /^[0-9a-f]{24}$/.test(t) ? await c.db.prepare(`SELECT f.mime, f.data FROM docs d JOIN org_files f ON f.org_id = d.org_id AND f.kind = ?
      WHERE d.share_token = ? AND d.status != 'cancelled' AND d.type IN ('${PUBLIC_DOCS.join("','")}')`).bind(kind, t).first() : null;
  if (!row) throw notFound('No image.');
  return imageResponse(row);
}, { public: true });

router.add('GET', '/api/export/tally', async (c) => {
  requireFeature(c.org, 'tally');
  const t = await tallyXml(c.db, c.org, c.url.searchParams);
  return download(`tally-${t.from}-to-${t.to}.xml`, t.xml, 'application/xml');
});

const toFolder = (c) => c.url.searchParams.get('to') === 'folder';      // the app's automatic backup to a folder (public/app.js folderBackup)
const backedUp = (c) => c.db.prepare(`UPDATE orgs SET backup_at = ? WHERE id = ?`).bind(nowIso(), c.org.id);   // for the Today reminder
/* Full backup: every record of this business in one JSON file, so the owner's data is never locked in here (owner only).
   The same file goes to the owner's Google Drive when it is connected (src/gdrive.js). */
router.add('GET', '/api/export/backup', async (c) => {
  if (c.user.role !== 'owner') throw forbidden('Only the business owner can download a full backup.');
  const b = await buildBackup(c.db, c.org.id);
  await c.db.batch([auditStatement(c, 'backup', `${b.records} records${toFolder(c) ? ', to a folder on a computer' : ''}`), backedUp(c)]);
  return download(`smarttrader-backup-${today()}.json`, b.json);
});
driveRoutes(router);

/* The same records as a readable Excel workbook (owner only): one sheet per kind of record, amounts in rupees */
router.add('GET', '/api/export/excel', async (c) => {
  if (c.user.role !== 'owner') throw forbidden('Only the business owner can download a full backup.');
  const x = await excelBackup(c.db, c.org);
  await c.db.batch([auditStatement(c, 'backup excel', `${x.counts.bills} bills${toFolder(c) ? ', to a folder on a computer' : ''}`), backedUp(c)]);
  return new Response(x.bytes, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="smarttrader-${today()}.xlsx"`, 'Cache-Control': 'no-store' } });
});

/* Restore (src/restore.js): only into an empty business, by the owner, from an uploaded backup or from Google Drive */
const ownerOnly = (c) => { if (c.user.role !== 'owner') throw forbidden('Only the business owner can restore a backup.'); };
router.add('GET', '/api/restore/check', async (c) => json({ empty: await isEmptyOrg(c.db, c.org.id) }));
router.add('POST', '/api/restore', async (c) => { ownerOnly(c); return json(await restoreBackup(c, c.body)); }, { bodyMax: 30e6 });
router.add('GET', '/api/gdrive/backups', async (c) => { ownerOnly(c); return json({ files: await listDriveBackups(c.env, c.org.id) }); });
router.add('POST', '/api/restore/drive', async (c) => {
  ownerOnly(c);
  if (!(await isEmptyOrg(c.db, c.org.id))) throw bad('Restore works only in a new, empty business. Make a new SmartTrader account, then restore the backup there.');
  return json(await restoreBackup(c, await readDriveBackup(c.env, c.org.id, c.body.file_id)));
});

/* ======================================================================= plan & billing (SaaS) */
router.add('GET', '/api/plan', async (c) => json({
  plan: planOut(c.org), usage: await usage(c.db, c.org),
  plans: Object.entries(PLANS).map(([k, p]) => ({ key: k, ...p, invoices_per_month: k === 'free' ? freeInvoices(c.org) : p.invoices_per_month === Infinity ? null : p.invoices_per_month,
    users: p.users === Infinity ? null : p.users, warehouses: p.warehouses === Infinity ? null : p.warehouses, pay: p.price ? payPaise(k, c.org) / 100 : 0, pay_full: p.price ? grossPaise(k) / 100 : 0 })),
  billing: billingMode(c.env), razorpay: razorpayMode(c.env), history: canView(c.user, 'settings') ? await billingHistory(c) : [], support_whatsapp: c.env.SUPPORT_WHATSAPP || '',
  test_pay: testPayOk(c.env, c.user.email),
}));
/* Try the demo, no sign-up: a throwaway business filled with a month of sample sales, stock, khata and expenses, made
   through the app's own API (so it behaves exactly like a real one). It has no real phone numbers or e-mail, gets no
   trial e-mails, can buy nothing, and is deleted a day later (scheduled job). */
const DEMO_HOURS = 24;
const REQ_CTX = new WeakMap();   // request -> its execution context, for work that may finish after the answer (the demo's sample data)
router.add('POST', '/api/demo', async (c) => {
  const ip = clientIp(c);
  await rateLimit(c.env, 'demo-ip:' + ip, 4, 3600);
  await rateLimit(c.env, 'demo-all', 300, 86400);
  const salt = randomHex(16), hash = await hashPassword(randomHex(24), salt), email = `demo-${randomHex(6)}@demo.invalid`;
  const user = await createBusiness(c, { business: 'Sharma General Store (demo)', name: 'Demo owner', email, hash, salt, state: 'Rajasthan', address: 'MI Road, Jaipur' });
  await c.db.prepare(`UPDATE orgs SET demo = 1, trial_end = '', close_after = ?, plan_until = ? WHERE id = ?`)
    .bind(new Date(Date.now() + DEMO_HOURS * 3600e3).toISOString(), addDays(today(), 2), user.org_id).run();
  const token = await issueSession(c.env, user), cookie = sessionCookie(token, c.request).split(';')[0];
  const seed = async () => {
  const call = async (method, path, body) => {
    try {   // one sample record that fails (a rule the sample did not foresee) must not stop the demo
      const r = await handleApi(new Request(new URL(path, c.request.url), { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'SmartTrader', Cookie: cookie, 'CF-Connecting-IP': ip },
        body: body ? JSON.stringify(body) : undefined }), c.env);
      return r.ok ? r.json() : null;
    } catch (e) { return null; }
  };
  const day = (n) => addDays(today(), -n);
  // people and items at once; then bills one after another (each takes stock), the first few before the answer
  const parties = [['Gupta Kirana', 15], ['Mehta Traders', 30], ['Hotel Shree Palace', 15], ['Jain Sweets', 7], ['Raj Caterers', 30], ['Walk-in customers', 0]];
  const items = [['Basmati Rice 25kg', 'Bag', 1800, 2150, 40, 5, 8], ['Mustard Oil 15L', 'Tin', 2100, 2450, 18, 5, 5],
    ['Sugar 50kg', 'Bag', 1900, 2150, 4, 5, 6], ['Toor Dal 30kg', 'Bag', 3300, 3750, 12, 5, 4], ['Tata Salt 1kg', 'Pc', 18, 25, 300, 5, 50],
    ['Surf Excel 1kg', 'Pc', 110, 135, 12, 18, 10], ['Amul Ghee 1L', 'Pc', 520, 590, 30, 12, 10], ['Tea 1kg', 'Pc', 380, 450, 25, 5, 8]];
  const [P, sup, I] = await Promise.all([
    Promise.all(parties.map(([name, credit]) => call('POST', '/api/parties', { name, kind: 'customer', state: 'Rajasthan', credit_days: credit }))),
    call('POST', '/api/parties', { name: 'Agarwal Wholesale', kind: 'supplier', state: 'Rajasthan', credit_days: 30 }),
    Promise.all(items.map(([name, unit, buy, sell, qty, gst, reorder]) => call('POST', '/api/items', { name, unit, purchase_price: buy, sale_price: sell, opening_qty: qty, opening_rate: buy, gst_rate: gst, reorder_level: reorder }))),
  ]);
  const accts = Object.fromEntries((((await call('GET', '/api/accounts')) || {}).rows || []).map((a) => [a.sys || a.code, a]));
  const bills = [[0, 0, [[0, 2], [4, 20]]], [0, 2, [[1, 1], [6, 4]]], [1, 3, [[3, 2], [7, 3]]], [2, 5, [[0, 3], [1, 2]]], [3, 6, [[2, 1], [6, 6]]],
    [4, 8, [[3, 1], [0, 1]]], [5, 9, [[4, 40], [5, 6]]], [1, 12, [[0, 4], [7, 5]]], [0, 15, [[2, 1], [1, 1]]], [2, 18, [[6, 5], [3, 1]]], [3, 21, [[7, 4], [4, 30]]], [4, 26, [[0, 2], [1, 2]]]];
  /* Cloudflare stops work left after the answer at 30 seconds, and one call after another the sample month took longer
     than that on the live server: the khata, the expense, the purchase bill and most receipts never came. So the bills
     go in three lanes (today's three first), then everything else at once. Each receipt names its own bill, so receipts
     for one customer made together cannot settle the same bill twice. */
  const made = [];
  const bill = async (k, [pi, ago, lines]) => {
    if (!P[pi] || lines.some(([ii]) => !I[ii])) return;
    made[k] = [pi, await call('POST', '/api/docs', { type: 'INV', party_id: P[pi].id, date: day(ago), lines: lines.map(([ii, q]) => ({ item_id: I[ii].id, qty: q })) })];
  };
  await Promise.all([0, 1, 2].map(async (lane) => { for (let k = lane; k < bills.length; k += 3) await bill(k, bills[k]); }));
  const cash = accts.cash || accts.upi, upi = accts.upi || accts.cash;
  await Promise.all([
    ...made.map(([pi, d], k) => (d && cash && k % 3 !== 1 ? call('POST', '/api/payments', { kind: 'receipt', party_id: P[pi].id, account_id: (k % 2 ? cash : upi).id,
      amount: d.total, allocations: [{ doc_id: d.id, amount: d.total }] }) : null)),
    sup && I[2] ? call('POST', '/api/docs', { type: 'BILL', party_id: sup.id, date: day(4), lines: [{ item_id: I[2].id, qty: 10, rate: 1900 }, { item_id: I[5].id, qty: 24, rate: 110 }] }) : null,
    accts['6000'] && cash ? call('POST', '/api/expenses', { account_id: accts['6000'].id, paid_from: cash.id, amount: 4000, notes: 'Electricity and staff tea', date: day(10) }) : null,
    ...[['Ramesh (tea stall)', 850, 'Sugar and tea'], ['Sunita ji', 1240, 'Monthly ration']].map(([name, amt, note]) => call('POST', '/api/khata', { name, kind: 'gave', amount: amt, note })),
  ]);
  };
  // the sample month fills in after the answer: the app shows "Opening a demo shop" until the first bills are there
  const ctx = REQ_CTX.get(c.request);
  if (ctx) ctx.waitUntil(seed().catch(() => {})); else await seed();
  return json({ ok: true, user: publicUser(user), demo: true }, 200, { 'Set-Cookie': sessionCookie(token, c.request) });
}, { public: true });
/* Refer & earn: the business's invite link and how it is doing */
/* Dukaan Doctor (src/doctor.js): the shop's problems in rupees, each with the screen that fixes it */
router.add('GET', '/api/doctor', async (c) => {
  const found = await diagnose(c, { costs: seesCosts(c.user), sales: can(c.user, 'sales'), stock: can(c.user, 'items') || can(c.user, 'stock') });
  return json({ rows: found.map((f) => ({ ...f, amount: R(f.amount) })) });
});
/* screen use: the app sends counts now and then ({ "pos": 3, "khata": 1 }); only known-looking screen names are kept */
router.add('POST', '/api/usage', async (c) => {
  const day = today(), body = c.body && typeof c.body.screens === 'object' && c.body.screens ? c.body.screens : {};
  const rows = Object.entries(body).filter(([k, v]) => /^[a-z][a-z0-9/_-]{0,39}$/.test(k) && Number.isFinite(+v) && +v > 0).slice(0, 30);
  if (rows.length) await c.db.batch(rows.map(([k, v]) => c.db.prepare(`INSERT INTO usage_daily (org_id, user_id, screen, day, n) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (org_id, user_id, screen, day) DO UPDATE SET n = n + excluded.n`).bind(c.org.id, c.user.id, k, day, Math.min(200, Math.round(+v)))));
  return json({ ok: true, kept: rows.length });
});
// the business's use of each screen over the last 30 days (owner and admins: settings)
router.add('GET', '/api/usage', async (c) => {
  requireCan(c.user, 'settings');
  const { results } = await c.db.prepare(`SELECT screen, SUM(n) AS n, COUNT(DISTINCT day) AS days, COUNT(DISTINCT user_id) AS people FROM usage_daily
      WHERE org_id = ? AND day >= ? GROUP BY screen ORDER BY n DESC`).bind(c.org.id, addDays(today(), -30)).all();
  return json({ rows: results });
});
router.add('GET', '/api/referral', async (c) => {
  requireCan(c.user, 'settings');
  let code = c.org.ref_code;
  if (!code) { code = randomHex(4); await c.db.prepare(`UPDATE orgs SET ref_code = ? WHERE id = ? AND ref_code IS NULL`).bind(code, c.org.id).run(); code = (await c.db.prepare(`SELECT ref_code FROM orgs WHERE id = ?`).bind(c.org.id).first()).ref_code; }
  const r = await c.db.prepare(`SELECT COUNT(*) AS joined, COALESCE(SUM(ref_rewarded), 0) AS paid FROM orgs WHERE referred_by = ?`).bind(c.org.id).first();
  const origin = mailOrigin(c.env, c.request.url);
  return json({ code, link: `${origin}/?ref=${code}`, joined: r.joined, paid: r.paid, days_earned: r.paid * REF_REWARD_DAYS, extra_days: REF_EXTRA_DAYS, reward_days: REF_REWARD_DAYS });
});
/* the inviting business's name for the sign-up page ("Invited by …"); a code tells nothing else */
router.add('GET', '/api/public/ref/:code', async (c) => {
  await rateLimit(c.env, 'refview:' + clientIp(c), 60, 600);
  const code = cleanRef(c.params.code);
  const o = code ? await c.db.prepare(`SELECT name FROM orgs WHERE ref_code = ?`).bind(code).first() : null;
  return json(o ? { ok: true, name: o.name, extra_days: REF_EXTRA_DAYS } : { ok: false });
}, { public: true });
/* Online payment (DocBrisk Pay UPI; Razorpay optional): see src/billing.js */
router.add('POST', '/api/billing/start', async (c) => { requireCan(c.user, 'settings'); if (c.org.demo) throw bad('This is a demo shop. Create your free account to buy a plan.'); await rateLimit(c.env, 'pay:' + c.org.id, 20, 3600); return json(await billingStart(c)); });
router.add('POST', '/api/billing/verify', async (c) => json(await billingVerify(c)));
router.add('GET', '/api/billing/status', async (c) => json(await billingStatus(c)));
router.add('POST', '/api/billing/webhook', async (c) => json(await billingWebhook(c)), { public: true, webhook: true });
router.add('POST', '/api/billing/upi-callback', async (c) => json(await billingUpiCallback(c)), { public: true, webhook: true });
router.add('POST', '/api/billing/upi-claim', async (c) => { requireCan(c.user, 'settings'); await rateLimit(c.env, 'upiclaim:' + c.org.id, 20, 3600); return json(await billingUpiClaim(c)); });
router.add('POST', '/api/billing/upi-cancel', async (c) => { requireCan(c.user, 'settings'); return json(await billingUpiCancel(c)); });

/* Admin (the person who runs this deployment): header X-Admin-Key must equal the ADMIN_KEY secret. */
async function requireAdmin(c) {
  const key = adminKey(c.env);
  if (!key) throw new HttpError(404, 'Admin is switched off. Add an ADMIN_KEY secret (16+ characters) to the worker to use it.');
  // Only wrong keys are counted (like sign-in): 10 per 15 minutes and 40 per day from one network, then that network is refused.
  const ip = clientIp(c), gate = [['adm-ip:' + ip, 10, 900], ['adm-day:' + ip, 40, 86400]];
  const now = Math.floor(Date.now() / 1000);
  const { results } = await c.db.prepare(`SELECT k, n, reset_at FROM rate_limits WHERE k IN (?, ?)`).bind(gate[0][0], gate[1][0]).all();
  for (const r of results) { const max = gate.find((g) => g[0] === r.k)[1]; if (r.reset_at >= now && r.n >= max) throw new HttpError(429, 'Too many wrong admin keys from this network. Try again later.'); }
  if (!sameText(c.request.headers.get('X-Admin-Key') || '', key)) {
    for (const [k, max, win] of gate) { try { await rateLimit(c.env, k, max + 1000, win); } catch (e) { /* counted */ } }
    throw new HttpError(401, 'Wrong admin key.');
  }
}
/* Every admin change is written to the business's activity log, so a misused key leaves a trace. */
const adminAudit = (c, orgId, action, detail) => c.db.prepare(`INSERT INTO audit (org_id, user_id, at, action, detail) VALUES (?, NULL, ?, ?, ?)`)
  .bind(orgId || 0, new Date().toISOString(), 'admin: ' + action, String(detail || '').slice(0, 300) + ' · from ' + clientIp(c)).run();
router.add('GET', '/api/admin/orgs', async (c) => {
  await requireAdmin(c);
  const { results } = await c.db.prepare(`SELECT o.id, o.name, o.gstin, o.state, o.phone, o.plan, o.plan_until, o.created_at,
      (SELECT email FROM users WHERE org_id = o.id AND role = 'owner' LIMIT 1) AS owner,
      (SELECT COUNT(*) FROM users WHERE org_id = o.id AND active = 1) AS users,
      (SELECT COUNT(*) FROM docs WHERE org_id = o.id AND type = 'INV') AS invoices,
      (SELECT MAX(at) FROM audit WHERE org_id = o.id) AS last_active
    FROM orgs o ORDER BY o.id DESC LIMIT 1000`).all();
  return json({ rows: results.map((o) => ({ ...o, effective: planOut(o).key })), plans: Object.keys(PLANS) });
}, { public: true });
router.add('POST', '/api/admin/orgs/:id/plan', async (c) => {
  await requireAdmin(c);
  const org = await c.db.prepare(`SELECT * FROM orgs WHERE id = ?`).bind(+c.params.id).first();
  if (!org) throw notFound('Business not found.');
  const plan = oneOf(c.body.plan, Object.keys(PLANS), 'Plan');
  const months = int(c.body.months, 'Months', { min: 1, max: 1200, def: 12 });
  const until = await extendPlan(c.db, org, plan, months);
  await adminAudit(c, org.id, 'plan set', `${org.plan || 'free'} → ${plan} for ${months} months, until ${until || '-'}`);
  return json({ ok: true, plan, until });
}, { public: true });
router.add('POST', '/api/admin/purge', async (c) => {
  await requireAdmin(c);
  const purged = await purgeClosed(c.env, { orgId: +c.body.org_id || 0 });
  await adminAudit(c, +c.body.org_id || 0, 'purge closed businesses', JSON.stringify(purged));
  return json({ ok: true, purged });
}, { public: true });
router.add('GET', '/api/admin/payments', async (c) => {
  await requireAdmin(c);
  const { results } = await c.db.prepare(`SELECT b.ref, b.plan, b.paise, b.status, b.payment_id, b.method, b.created_at, b.paid_at, b.plan_until, o.name AS business,
      (SELECT email FROM users WHERE id = b.user_id) AS email FROM billing_orders b JOIN orgs o ON o.id = b.org_id
      WHERE b.status != 'created' ORDER BY b.id DESC LIMIT 300`).all();
  return json({ rows: results.map((r) => ({ ...r, amount: r.paise / 100 })), mode: billingMode(c.env), razorpay: razorpayMode(c.env) });
}, { public: true });

/* Admin: which secrets this deployment has (yes / no only, never a value). Without SESSION_SECRET the signing key
   is kept in the database, so whoever can read the database could sign in as anyone. */
router.add('GET', '/api/admin/config', async (c) => {
  await requireAdmin(c);
  const e = c.env;
  const dbKey = !!(await c.db.prepare(`SELECT 1 AS x FROM meta WHERE k = 'session_secret'`).first());
  const me = await c.db.prepare(`SELECT v FROM meta WHERE k = 'mail_error'`).first();
  let mailError = null; try { mailError = me ? JSON.parse(me.v) : null; } catch (er) { mailError = null; }
  return json({
    session_secret: !!e.SESSION_SECRET, database_key: dbKey, mail_link: hubOn(e), mail_error: mailError,
    email: !!e.RESEND_API_KEY, razorpay: !!(e.RAZORPAY_KEY_ID && e.RAZORPAY_KEY_SECRET), whatsapp: waConfigured(e), google_drive: driveConfigured(e),
  });
}, { public: true });

/* Admin: data checks. The schema has no foreign keys (rebuilding 75 tables to add them would be a risky migration),
   so these queries look for what keys would have stopped: rows whose parent is gone, rows linked to another
   business's party or account, and journals whose debits and credits differ. Every count should be 0. They scan
   whole tables, so they run only when the admin asks. */
const INTEGRITY = [
  ['doc_lines', 'Document lines without their document', `SELECT COUNT(*) AS n FROM doc_lines l WHERE NOT EXISTS (SELECT 1 FROM docs d WHERE d.id = l.doc_id)`],
  // a credit note set against an invoice is kept as payment_id 0 with note_id: then the note must exist instead
  ['payment_allocs', 'Payment links without their payment, credit note or document', `SELECT COUNT(*) AS n FROM payment_allocs pa
     WHERE NOT EXISTS (SELECT 1 FROM docs d WHERE d.id = pa.doc_id)
        OR (pa.note_id IS NULL AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.id = pa.payment_id))
        OR (pa.note_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM docs n WHERE n.id = pa.note_id))
        OR (pa.payment_id != 0 AND NOT EXISTS (SELECT 1 FROM payments p WHERE p.id = pa.payment_id))`],
  ['journal_lines', 'Journal lines without their journal', `SELECT COUNT(*) AS n FROM journal_lines jl WHERE NOT EXISTS (SELECT 1 FROM journals j WHERE j.id = jl.journal_id)`],
  ['journal_org', 'Journal lines of another business than their journal', `SELECT COUNT(*) AS n FROM journal_lines jl JOIN journals j ON j.id = jl.journal_id WHERE j.org_id != jl.org_id`],
  ['journal_account', 'Journal lines on another business\'s account', `SELECT COUNT(*) AS n FROM journal_lines jl JOIN accounts a ON a.id = jl.account_id WHERE a.org_id != jl.org_id`],
  ['unbalanced', 'Journals whose debits and credits differ', `SELECT COUNT(*) AS n FROM (SELECT journal_id FROM journal_lines GROUP BY journal_id HAVING SUM(debit) != SUM(credit))`],
  ['stock', 'Stock rows for a missing or another business\'s item or godown', `SELECT COUNT(*) AS n FROM stock s WHERE NOT EXISTS (SELECT 1 FROM items i WHERE i.id = s.item_id AND i.org_id = s.org_id) OR NOT EXISTS (SELECT 1 FROM warehouses w WHERE w.id = s.warehouse_id AND w.org_id = s.org_id)`],
  ['stock_moves', 'Stock movements for a missing or another business\'s item', `SELECT COUNT(*) AS n FROM stock_moves m WHERE NOT EXISTS (SELECT 1 FROM items i WHERE i.id = m.item_id AND i.org_id = m.org_id)`],
  ['doc_party', 'Documents linked to another business\'s party', `SELECT COUNT(*) AS n FROM docs d JOIN parties p ON p.id = d.party_id WHERE p.org_id != d.org_id`],
  ['payment_party', 'Payments linked to another business\'s party', `SELECT COUNT(*) AS n FROM payments x JOIN parties p ON p.id = x.party_id WHERE p.org_id != x.org_id`],
  ['khata_party', 'Khata entries for a missing or another business\'s party', `SELECT COUNT(*) AS n FROM khata k WHERE NOT EXISTS (SELECT 1 FROM parties p WHERE p.id = k.party_id AND p.org_id = k.org_id)`],
  ['other_lines', 'Recipe, write-off and restaurant lines without their parent', `SELECT (SELECT COUNT(*) FROM bom_lines b WHERE NOT EXISTS (SELECT 1 FROM boms x WHERE x.id = b.bom_id))
     + (SELECT COUNT(*) FROM write_off_lines w WHERE NOT EXISTS (SELECT 1 FROM write_offs x WHERE x.id = w.write_off_id))
     + (SELECT COUNT(*) FROM dine_lines l WHERE NOT EXISTS (SELECT 1 FROM dine_orders x WHERE x.id = l.order_id)) AS n`],
];
router.add('GET', '/api/admin/integrity', async (c) => {
  await requireAdmin(c);
  const rs = await c.db.batch(INTEGRITY.map(([, , q]) => c.db.prepare(q)));
  const checks = INTEGRITY.map(([key, label], i) => ({ key, label, count: Number((rs[i].results[0] || {}).n || 0) }));
  return json({ ok: checks.every((x) => !x.count), checks, at: nowIso() });
}, { public: true });

/* ======================================================================= gate entry (security gate register)
   Inward (GE): every vehicle that arrives is logged before unloading: supplier, vehicle, driver, challan/invoice,
   packages. The goods receipt (GRN) is then made from the gate entry, and the entry closes.
   Outward (GP, gate pass): goods leaving against a delivery note / invoice, with vehicle and exit time. */
const nowTime = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(11, 16);
const geOut = (g) => ({ ...g, value: R(g.value || 0) });      // invoice value read from the e-invoice QR, in rupees
router.add('GET', '/api/gate', async (c) => {
  const q = c.url.searchParams, kind = q.get('kind') === 'out' ? 'out' : 'in';
  const { results } = await c.db.prepare(`SELECT g.*, p.name AS party, r.number AS ref_number, r.type AS ref_type, n.number AS grn_number, b.number AS bill_number
      FROM gate_entries g LEFT JOIN parties p ON p.id = g.party_id LEFT JOIN docs r ON r.id = g.ref_doc_id LEFT JOIN docs n ON n.id = g.grn_id LEFT JOIN docs b ON b.id = g.bill_id AND b.org_id = g.org_id
      WHERE g.org_id = ? AND g.kind = ? AND (? = '' OR g.status = ?) ORDER BY g.date DESC, g.id DESC LIMIT 300`)
    .bind(c.org.id, kind, q.get('status') || '', q.get('status') || '').all();
  return json({ rows: results.map(geOut) });
});
router.add('GET', '/api/gate/:id', async (c) => {
  const g = await c.db.prepare(`SELECT g.*, p.name AS party, r.number AS ref_number, r.type AS ref_type, n.number AS grn_number, b.number AS bill_number FROM gate_entries g
      LEFT JOIN parties p ON p.id = g.party_id LEFT JOIN docs r ON r.id = g.ref_doc_id LEFT JOIN docs n ON n.id = g.grn_id LEFT JOIN docs b ON b.id = g.bill_id AND b.org_id = g.org_id
      WHERE g.id = ? AND g.org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!g) throw notFound('Gate entry not found.');
  return json(geOut(g));
});
const gateWriter = (u) => can(u, 'gate') || can(u, 'stock') || can(u, 'purchase') || can(u, 'sales');
router.add('POST', '/api/gate', async (c) => {
  if (!gateWriter(c.user)) throw forbidden();
  const b = c.body, kind = b.kind === 'out' ? 'out' : 'in';
  let partyId = +b.party_id || null;
  if (partyId && !(await c.db.prepare(`SELECT 1 FROM parties WHERE id = ? AND org_id = ?`).bind(partyId, c.org.id).first())) throw bad('Unknown party.');
  // read from the supplier's e-invoice QR at the gate: the supplier by GSTIN, the IRN (one entry per invoice) and its value
  const gstin = str(b.party_gstin, 15).toUpperCase(), irn = kind === 'in' ? str(b.irn, 64).toLowerCase() : '';
  if (irn && !/^[0-9a-f]{64}$/.test(irn)) throw bad('The IRN read from the QR is not valid.');
  if (!partyId && /^\d{2}[A-Z0-9]{13}$/.test(gstin)) {
    const p = await c.db.prepare(`SELECT id FROM parties WHERE org_id = ? AND UPPER(gstin) = ? AND kind != 'customer' LIMIT 1`).bind(c.org.id, gstin).first();
    if (p) partyId = p.id;
  }
  if (irn) {
    const dup = await c.db.prepare(`SELECT number FROM gate_entries WHERE org_id = ? AND irn = ? AND status != 'rejected' LIMIT 1`).bind(c.org.id, irn).first();
    if (dup) throw bad(`This invoice already came in at the gate: ${dup.number}.`);
  }
  const value = kind === 'in' ? toPaise(num(b.value, 'Invoice value', { min: 0, max: 1e10, def: 0 })) : 0;
  let refId = +b.ref_doc_id || null;
  if (refId) {
    const r = await c.db.prepare(`SELECT type, party_id, status FROM docs WHERE id = ? AND org_id = ?`).bind(refId, c.org.id).first();
    const ok = kind === 'in' ? ['PO'] : ['DN', 'INV', 'PRET'];
    if (!r || !ok.includes(r.type)) throw bad(kind === 'in' ? 'Link a purchase order (optional).' : 'Link a delivery note, invoice or purchase return.');
    if (r.status === 'cancelled') throw bad('That document is cancelled.');
    if (partyId && r.party_id !== partyId) throw bad('The linked document belongs to another party.');
  }
  const vehicle = str(b.vehicle_no, 20).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!vehicle && !b.by_hand) throw bad('Enter the vehicle number (or tick "By hand / courier").');
  const key = kind === 'in' ? 'GE' : 'GP';
  const challan = str(b.challan_no, 40);
  const billId = kind === 'in' && !refId ? await matchBill(c.db, c.org.id, partyId, challan, value) : null;
  const remarks = [str(b.remarks, 300), !partyId && gstin ? `Supplier GSTIN ${gstin}` : ''].filter(Boolean).join(' · ').slice(0, 300);
  await c.db.batch([
    counterStatements(c.db, c.org.id, key),
    c.db.prepare(`INSERT INTO gate_entries (org_id, number, kind, date, time_in, time_out, party_id, ref_doc_id, vehicle_no, driver_name, driver_phone, transporter, lr_no,
        challan_no, challan_date, packages, weight_kg, remarks, status, created_by, created_at, irn, value, bill_id)
      VALUES (?, ${counterValueSql}, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?, ?, ?)`)
      .bind(c.org.id, key + '-%05d', c.org.id, key, kind, date(b.date), str(b.time_in, 5) || nowTime(), kind === 'out' && b.exited ? nowTime() : '', partyId, refId, vehicle || 'BY HAND',
        str(b.driver_name, 60), str(b.driver_phone, 15), str(b.transporter, 80), str(b.lr_no, 30), challan, b.challan_date ? date(b.challan_date) : '',
        int(b.packages, 'Packages', { min: 0, max: 100000, def: 0 }), num(b.weight_kg, 'Weight', { min: 0, max: 1e7, def: 0 }), remarks,
        c.user.id, nowIso(), irn, value, billId),
  ]);
  const g = await c.db.prepare(`SELECT * FROM gate_entries WHERE org_id = ? AND kind = ? ORDER BY id DESC LIMIT 1`).bind(c.org.id, kind).first();
  if (kind === 'out' && b.exited) await c.db.prepare(`UPDATE gate_entries SET status = 'closed' WHERE id = ?`).bind(g.id).run();
  await c.db.batch([auditStatement(c, `gate ${kind}`, `${g.number} ${g.vehicle_no}`)]);
  return json(g);
});
/* exit time, reject at gate (goods sent back unloaded), or close */
router.add('POST', '/api/gate/:id/:action', async (c) => {
  if (!gateWriter(c.user)) throw forbidden();
  const action = oneOf(c.params.action, ['exit', 'reject', 'close'], 'Action');
  const g = await c.db.prepare(`SELECT * FROM gate_entries WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!g) throw notFound('Gate entry not found.');
  if (action === 'exit') {
    await c.db.prepare(`UPDATE gate_entries SET time_out = ?, status = CASE WHEN status = 'open' AND kind = 'out' THEN 'closed' ELSE status END WHERE id = ?`).bind(str(c.body.time, 5) || nowTime(), g.id).run();
  } else {
    if (g.status !== 'open') throw bad(`${g.number} is already ${g.status === 'grn_done' ? 'received' : g.status}.`);
    await c.db.prepare(`UPDATE gate_entries SET status = ?, remarks = TRIM(remarks || ' ' || ?), time_out = CASE WHEN time_out = '' THEN ? ELSE time_out END WHERE id = ?`)
      .bind(action === 'reject' ? 'rejected' : 'closed', str(c.body.reason, 200), nowTime(), g.id).run();
  }
  await c.db.batch([auditStatement(c, `gate ${action}`, g.number)]);
  return json({ ok: true });
});

/* ======================================================================= pending work (what is stuck where) */
router.add('GET', '/api/reports/pending', async (c) => {
  const buy = canView(c.user, 'purchase'), sell = canView(c.user, 'sales');      // purchase side: PO, GRN, gate; sales side: SO, DN, quotes
  const lines = async (type) => (await c.db.prepare(`SELECT d.id, d.number, d.date, d.due_date, p.name AS party, i.name AS item, i.unit, l.qty, l.done_qty, ROUND(l.qty - l.done_qty, 3) AS pending
      FROM docs d JOIN doc_lines l ON l.doc_id = d.id LEFT JOIN items i ON i.id = l.item_id LEFT JOIN parties p ON p.id = d.party_id
      WHERE d.org_id = ? AND d.type = ? AND d.status IN ('open','partial') AND l.qty - l.done_qty > 0.0005 ORDER BY d.date, d.id LIMIT 500`).bind(c.org.id, type).all()).results;
  const docs = async (type) => (await c.db.prepare(`SELECT d.id, d.number, d.date, d.total, p.name AS party FROM docs d LEFT JOIN parties p ON p.id = d.party_id
      WHERE d.org_id = ? AND d.type = ? AND d.status IN ('open','partial') ORDER BY d.date LIMIT 300`).bind(c.org.id, type).all()).results
    .map((r) => ({ ...r, total: R(r.total) }));
  const none = async () => [];
  const [so, po, dn, grn, quotes, gate] = await Promise.all([sell ? lines('SO') : none(), buy ? lines('PO') : none(), sell ? docs('DN') : none(), buy ? docs('GRN') : none(), sell ? docs('QUOTE') : none(),
    buy ? c.db.prepare(`SELECT g.id, g.number, g.date, g.time_in, g.vehicle_no, g.challan_no, p.name AS party FROM gate_entries g LEFT JOIN parties p ON p.id = g.party_id
      WHERE g.org_id = ? AND g.kind = 'in' AND g.status = 'open' ORDER BY g.date, g.id`).bind(c.org.id).all().then((r) => r.results) : none()]);
  return json({ to_deliver: so, to_receive: po, to_invoice: dn, to_bill: grn, open_quotes: quotes, at_gate: gate });
});

/* ======================================================================= vasooli (collections): see src/vasooli.js */
router.add('GET', '/api/vasooli', async (c) => {
  requireCan(c.user, 'sales');
  const money = can(c.user, 'finance');          // the week and who collected what: owner, admin, accountant
  const [rows, sum, conf] = await Promise.all([vasooliQueue(c), money ? vasooliSummary(c) : null, listConfirmations(c)]);
  return json({ today: today(), queue: rows, summary: sum, confirmations: conf, msme: !!c.org.udyam, lang: cleanLang(c.org.msg_lang) });
});
router.add('POST', '/api/vasooli/:party/sent', async (c) => json(await logReminder(c, +c.params.party, c.body)));
router.add('GET', '/api/vasooli/report', async (c) => {
  requireCan(c.user, 'finance');
  const lang = cleanLang(c.url.searchParams.get('lang'), cleanLang(c.org.msg_lang)), s = await vasooliSummary(c);
  return json({ lang, ...sendLinks(c.org.phone, summaryText(c.org, s, lang)), summary: s });
});
/* monthly balance confirmation: the buyer answers on /c/<token> */
router.add('POST', '/api/parties/:id/confirm', async (c) => {
  requireCan(c.user, 'sales');
  const lang = c.url.searchParams.get('lang') || c.body.lang;
  if (LANGS.includes(lang)) await c.db.prepare(`UPDATE parties SET lang = ? WHERE id = ? AND org_id = ?`).bind(lang, +c.params.id, c.org.id).run();
  return json(await makeConfirmation(c, +c.params.id, LANGS.includes(lang) ? lang : ''));
});
router.add('POST', '/api/vasooli/confirm/:id/sent', async (c) => {
  requireCan(c.user, 'sales');
  const r = await c.db.prepare(`UPDATE confirmations SET sent_via = ?, sent_at = ? WHERE id = ? AND org_id = ?`).bind(c.body.via === 'sms' ? 'sms' : 'whatsapp', nowIso(), +c.params.id, c.org.id).run();
  if (!r.meta.changes) throw notFound('Not found.');
  return json({ ok: true });
});
router.add('GET', '/api/public/confirm/:token', async (c) => {
  await rateLimit(c.env, 'cview:' + clientIp(c), 120, 600);
  if (!/^[0-9a-f]{24}$/.test(c.params.token)) throw notFound('This link is not valid any more.');
  return json(await publicConfirmation(c, c.params.token));
}, { public: true });
router.add('POST', '/api/public/confirm/:token', async (c) => {
  await rateLimit(c.env, 'cans:' + clientIp(c), 20, 600);
  if (!/^[0-9a-f]{24}$/.test(c.params.token)) throw notFound('This link is not valid any more.');
  return json(await answerConfirmation(c, c.params.token, c.body));
}, { public: true });
/* the customer's receipt on WhatsApp, right after the payment is saved (by the owner or a salesperson) */
router.add('GET', '/api/payments/:id/message', async (c) => {
  if (!can(c.user, 'sales') && !can(c.user, 'finance')) throw forbidden();
  const lang = c.url.searchParams.get('lang');
  if (LANGS.includes(lang)) await c.db.prepare(`UPDATE parties SET lang = ? WHERE org_id = ? AND id = (SELECT party_id FROM payments WHERE id = ? AND org_id = ?)`)
    .bind(lang, c.org.id, +c.params.id, c.org.id).run();
  return json(await receiptMessage(c, +c.params.id, LANGS.includes(lang) ? lang : ''));
});
/* MSMED interest, notice draft and the evidence for one buyer */
router.add('GET', '/api/parties/:id/recovery', async (c) => {
  requireCan(c.user, 'finance');
  const rate = Number(c.url.searchParams.get('rate'));
  return json(await recoveryFile(c, +c.params.id, Number.isFinite(rate) && rate > 0 && rate < 30 ? rate : 0));
});

/* Payment reminder for invoice dues (the khata has its own): overdue invoices, total and UPI, for WhatsApp/SMS. */
router.add('GET', '/api/parties/:id/reminder', async (c) => {
  const p = await c.db.prepare(`SELECT id, name, phone, lang, vip FROM parties WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!p) throw notFound('Party not found.');
  const { results } = await c.db.prepare(`SELECT id, number, date, COALESCE(due_date, date) AS due_date, total - paid AS bal FROM docs WHERE org_id = ? AND party_id = ? AND type = 'INV'
      AND status IN ('unpaid','partial') ORDER BY due_date, id`).bind(c.org.id, p.id).all();
  const due = results.reduce((t, r) => t + r.bal, 0);
  if (!due) throw bad(`${p.name} has no unpaid invoices.`);
  const lang = await langFor(c, p), L = phrases(lang);
  // how firm: from the oldest bill's lateness (the reminder schedule's step), softer for a VIP buyer
  const late = Math.round((Date.parse(today()) - Date.parse(results[0].due_date)) / 864e5), step = stepFor(late), tone = toneFor(step, p.vip);
  const link = withLang(`${c.url.origin}/i/${await shareToken(c, results[0].id)}`, lang);
  const v = await vaadaReminder(c, p.id, 'inv', L);
  const listW = results.slice(0, 8).map((r) => `• ${r.number} (${fd(r.date)}): ${inrW(r.bal)}`).join('\n') + (results.length > 8 ? `\n${L.more(results.length - 8)}` : '');
  const firm = tone === 'late30' || tone === 'final';
  const wa = [`*${c.org.name}*`, L.remTitle, '', L.hello(p.name), L.tone[tone], listW, '', `${L.totalDue}: *${inrW(due)}*`,
    ...(c.org.upi_id ? [`UPI: ${c.org.upi_id}`] : []), '', ...(firm && c.org.udyam ? [L.msme(c.org.udyam), ''] : []), ...(tone === 'final' ? [L.finalAsk, ''] : []),
    ...(v ? [...v.wa, ''] : []), c.org.upi_id ? L.viewBillPay : L.viewBill, link, '', L.sentVia(BRAND)].join('\n');
  const sms = `${L.smsRem(c.org.name, p.name, results.length, rs(due), link)}${v && v.sms ? ' ' + v.sms : ''} -${BRAND}`;
  return json({ party: p.name, due: R(due), invoices: results.length, lang, step, tone, vip: !!p.vip, ...sendLinks(p.phone, wa, sms) });
});

/* ======================================================================= payments, expenses, journals */
/* The receipts / payments list: the latest 300, narrowed by search, money account and dates, with today's,
   this month's and last month's totals (voided entries left out) read in the same D1 batch. The totals follow the
   money account and the search too, so "Cash in Hand" shows the cash that came in, not every account's. */
router.add('GET', '/api/payments', async (c) => {
  const q = c.url.searchParams, kind = q.get('kind') || '';
  const s = (q.get('q') || '').trim().slice(0, 60), like = `%${s.replace(/[\\%_]/g, (x) => '\\' + x)}%`;
  const from = q.get('from') ? date(q.get('from'), 'From date') : '', to = q.get('to') ? date(q.get('to'), 'To date') : '', acct = +q.get('account_id') || 0;
  const list = c.db.prepare(`SELECT p.*, pt.name AS party, a.name AS account FROM payments p JOIN parties pt ON pt.id = p.party_id
      JOIN accounts a ON a.id = p.account_id WHERE p.org_id = ? AND (? = '' OR p.kind = ?) AND (? = 0 OR p.account_id = ?)
      AND (? = '' OR p.date >= ?) AND (? = '' OR p.date <= ?)
      AND (? = '' OR p.number LIKE ? ESCAPE '\\' OR pt.name LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\')
      ORDER BY p.date DESC, p.id DESC LIMIT 300`)
    .bind(c.org.id, kind, kind, acct, acct, from, from, to, to, s, like, like, like);
  const t = today(), mon = t.slice(0, 8) + '01', last = addDays(mon, -1).slice(0, 8) + '01';
  const sum = ['receipt', 'payment'].includes(kind) ? c.db.prepare(`SELECT
      COALESCE(SUM(CASE WHEN p.date = ? THEN p.amount END), 0) AS today, COUNT(CASE WHEN p.date = ? THEN 1 END) AS today_n,
      COALESCE(SUM(CASE WHEN p.date >= ? THEN p.amount END), 0) AS month, COUNT(CASE WHEN p.date >= ? THEN 1 END) AS month_n,
      COALESCE(SUM(CASE WHEN p.date < ? THEN p.amount END), 0) AS last_month, COUNT(CASE WHEN p.date < ? THEN 1 END) AS last_n
      FROM payments p JOIN parties pt ON pt.id = p.party_id WHERE p.org_id = ? AND p.kind = ? AND p.date >= ? AND p.date <= ? AND COALESCE(p.notes, '') NOT LIKE '[void]%'
      AND (? = 0 OR p.account_id = ?) AND (? = '' OR p.number LIKE ? ESCAPE '\\' OR pt.name LIKE ? ESCAPE '\\' OR p.reference LIKE ? ESCAPE '\\')`)
    .bind(t, t, mon, mon, mon, mon, c.org.id, kind, last, t, acct, acct, s, like, like, like) : null;
  const [r, m] = sum ? await c.db.batch([list, sum]) : [await list.all()];
  const S = m && m.results[0];
  return json({ rows: r.results.map((p) => ({ ...p, amount: R(p.amount), tds: R(p.tds || 0), void: (p.notes || '').startsWith('[void]') })),
    ...(S ? { summary: { today: R(S.today), today_n: S.today_n, month: R(S.month), month_n: S.month_n, last_month: R(S.last_month), last_n: S.last_n,
      day: t, month_from: mon, last_from: last, last_to: addDays(mon, -1) } } : {}) });
});
router.add('GET', '/api/payments/open', async (c) => {
  const q = c.url.searchParams;
  const { results } = await c.db.prepare(`SELECT id, number, date, due_date, total, paid FROM docs WHERE org_id = ? AND party_id = ? AND type = ?
      AND status IN ('unpaid','partial') ORDER BY due_date, id`).bind(c.org.id, +q.get('party_id') || 0, q.get('kind') === 'payment' ? 'BILL' : 'INV').all();
  return json({ rows: results.map((d) => ({ ...d, total: R(d.total), balance: R(d.total - d.paid) })) });
});
router.add('POST', '/api/payments', async (c) => json(await createPayment(c, c.body)));
router.add('POST', '/api/payments/:id/void', async (c) => { await voidPayment(c, +c.params.id); return json({ ok: true }); });
/* the Expenses screen's list: expense entries of the day book, open to whoever may see money (Finance), as the menu's
   Expenses entry is; the day book itself stays a report */
router.add('GET', '/api/expenses', async (c) => { const q = new URLSearchParams(c.url.searchParams); q.set('ref_type', 'EXP'); return json(await rep.dayBook(c.db, c.org, q)); });
router.add('POST', '/api/expenses', async (c) => json(await createExpense(c, c.body)));
router.add('POST', '/api/journals', async (c) => json(await createJournal(c, c.body)));
router.add('POST', '/api/stock/adjust', async (c) => json(await stockAdjust(c, c.body)));
router.add('POST', '/api/stock/count', async (c) => json(await stockCount(c, c.body)));
router.add('POST', '/api/stock/transfer', async (c) => json(await stockTransfer(c, c.body)));

/* ======================================================================= khata (Khatabook-style credit book)
   Trust rules: a new entry stays PENDING and does not count until it has been sent to the customer on
   WhatsApp or SMS. Sent entries can never be edited or deleted, only reversed by a new (also sent) entry.
   Every message carries a private link where the customer sees their full khata and can confirm or dispute
   each entry, so neither side can quietly change the record. */
const KHATA_BAL = `COALESCE(SUM(CASE WHEN k.status = 'sent' THEN (CASE WHEN k.kind = 'gave' THEN k.amount ELSE -k.amount END) ELSE 0 END), 0)`;

async function khataToken(c, partyId, create = true) {
  const p = await c.db.prepare(`SELECT khata_token FROM parties WHERE id = ? AND org_id = ?`).bind(partyId, c.org.id).first();
  if (!p) throw notFound('Contact not found.');
  if (p.khata_token) return p.khata_token;
  if (!create) return '';
  requireCan(c.user, 'khata');          // only roles that may write the khata can publish its link
  const t = randomHex(12);
  await c.db.prepare(`UPDATE parties SET khata_token = ? WHERE id = ? AND org_id = ? AND (khata_token IS NULL OR khata_token = '')`).bind(t, partyId, c.org.id).run();
  return (await c.db.prepare(`SELECT khata_token FROM parties WHERE id = ? AND org_id = ?`).bind(partyId, c.org.id).first()).khata_token;
}
async function khataBalance(c, partyId) {
  return (await c.db.prepare(`SELECT ${KHATA_BAL} AS b FROM khata k WHERE k.party_id = ?`).bind(partyId).first()).b;
}
const khataLink = async (c, partyId, create = true) => { const t = await khataToken(c, partyId, create); return t ? `${c.url.origin}/k/${t}` : ''; };
/* The messages for one entry, with the balance it makes once sent. */
const entrySend = (p, [wa, sms, lang]) => ({ lang, ...sendLinks(p.phone, wa, sms) });
async function entryMessage(c, e, p) {
  const after = (await khataBalance(c, p.id)) + (e.status === 'sent' ? 0 : (e.kind === 'gave' ? e.amount : -e.amount));
  const lang = await langFor(c, p), L = phrases(lang);
  const link = withLang(await khataLink(c, p.id), lang);
  const balW = after > 0 ? `${L.totalDue}: *${inrW(after)}*` : after < 0 ? `${L.advance}: *${inrW(-after)}*` : L.clear;
  const wa = [
    `*${c.org.name}*`,
    `${L.khEntry} · ${fd(e.date)}`,
    '',
    e.kind === 'gave' ? `${L.gave}: *${inrW(e.amount)}*` : `${L.got}: *${inrW(e.amount)}* ✅`,
    ...(e.note ? [`${L.note}: ${e.note}`] : []),
    balW,
    '',
    L.khSee,
    link,
    '',
    L.sentVia(BRAND),
  ].join('\n');
  const balS = after > 0 ? `${L.totalDue} ${rs(after)}` : after < 0 ? `${L.advance} ${rs(-after)}` : L.clear.replace(' ✅', '');
  const sms = `${L.smsKhEntry(c.org.name, e.kind === 'gave' ? L.gave : L.got, rs(e.amount), e.note, fd(e.date), balS, link)} -${BRAND}`;
  return [wa, sms, lang];
}

router.add('GET', '/api/khata', async (c) => {
  const { results } = await c.db.prepare(`SELECT p.id, p.name, p.phone, p.kind, p.lang, ${KHATA_BAL} AS balance,
        MAX(CASE WHEN k.status = 'sent' THEN k.date END) AS last_date, SUM(k.status = 'sent') AS entries, SUM(k.status = 'pending') AS pending,
        SUM(k.ack = 'disputed') AS disputed
      FROM parties p LEFT JOIN khata k ON k.party_id = p.id WHERE p.org_id = ? GROUP BY p.id
      HAVING COUNT(k.id) > 0 OR ? = '1' ORDER BY pending DESC, last_date DESC, p.name`).bind(c.org.id, c.url.searchParams.get('all') ? '1' : '0').all();
  const get = results.filter((r) => r.balance > 0).reduce((s, r) => s + r.balance, 0);
  const give = results.filter((r) => r.balance < 0).reduce((s, r) => s - r.balance, 0);
  return json({ rows: results.map((r) => ({ ...r, balance: R(r.balance) })), you_will_get: R(get), you_will_give: R(give) });
});
/* Creates a PENDING entry and returns the message to send. It counts only after /send. */
router.add('POST', '/api/khata', async (c) => {
  requireCan(c.user, 'khata');
  const b = c.body;
  let partyId = +b.party_id || 0;
  if (!partyId) {                                     // quick add a new contact from the khata screen
    const name = reqStr(b.name, 'Name', 120);
    const ex = await c.db.prepare(`SELECT id FROM parties WHERE org_id = ? AND name = ?`).bind(c.org.id, name).first();
    partyId = ex ? ex.id : (await c.db.prepare(`INSERT INTO parties (org_id, name, kind, phone, created_at) VALUES (?, ?, 'customer', ?, ?) RETURNING id`)
      .bind(c.org.id, name, str(b.phone, 20), nowIso()).first()).id;
    if (ex && b.phone) await c.db.prepare(`UPDATE parties SET phone = ? WHERE id = ? AND phone = ''`).bind(str(b.phone, 20), ex.id).run();
  }
  const p = await c.db.prepare(`SELECT id, name, phone, lang FROM parties WHERE id = ? AND org_id = ?`).bind(partyId, c.org.id).first();
  if (!p) throw bad('Unknown contact.');
  const kind = oneOf(b.kind, ['gave', 'got'], 'Entry type');
  const amount = toPaise(num(b.amount, 'Amount', { min: 0.01 }));
  const e = await c.db.prepare(`INSERT INTO khata (org_id, party_id, date, kind, amount, note, created_by, created_at, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending') RETURNING *`)
    .bind(c.org.id, partyId, date(b.date), kind, amount, str(b.note, 200), c.user.id, nowIso()).first();
  return json({ ok: true, party_id: partyId, entry_id: e.id, phone: p.phone, ...entrySend(p, await entryMessage(c, e, p)) });
});
router.add('GET', '/api/khata/entries/:id/message', async (c) => {
  const e = await c.db.prepare(`SELECT * FROM khata WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!e) throw notFound('Entry not found.');
  const p = await c.db.prepare(`SELECT id, name, phone, lang FROM parties WHERE id = ? AND org_id = ?`).bind(e.party_id, c.org.id).first();
  return json({ entry_id: e.id, status: e.status, phone: p.phone, ...entrySend(p, await entryMessage(c, e, p)) });
});
/* Called when the user taps Send on WhatsApp / SMS: from now on the entry is part of the khata. */
router.add('POST', '/api/khata/entries/:id/send', async (c) => {
  requireCan(c.user, 'khata');
  const via = oneOf(c.body.via, ['whatsapp', 'sms'], 'Sent via');
  const r = await c.db.prepare(`UPDATE khata SET status = 'sent', sent_at = ?, sent_via = ? WHERE id = ? AND org_id = ? AND status = 'pending'`)
    .bind(nowIso(), via, +c.params.id, c.org.id).run();
  if (!r.meta.changes) {
    const e = await c.db.prepare(`SELECT status FROM khata WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
    if (!e) throw notFound('Entry not found.');
  }
  return json({ ok: true });
});
router.add('GET', '/api/khata/:party', async (c) => {
  const p = await c.db.prepare(`SELECT id, name, phone, lang FROM parties WHERE id = ? AND org_id = ?`).bind(+c.params.party, c.org.id).first();
  if (!p) throw notFound('Contact not found.');
  const { results } = await c.db.prepare(`SELECT id, date, kind, amount, note, status, sent_at, sent_via, ack, ack_at, ack_note, reverses
      FROM khata WHERE org_id = ? AND party_id = ? ORDER BY date, id`).bind(c.org.id, p.id).all();
  let bal = 0;
  const rows = results.map((r) => ({ ...r, amount: R(r.amount), balance: R(r.status === 'sent' ? (bal += r.kind === 'gave' ? r.amount : -r.amount) : bal) }));
  return json({ party: p, rows: rows.reverse(), balance: R(bal), statement_url: await khataLink(c, p.id, can(c.user, 'khata')) });
});
/* Pending (never sent) entries can be discarded. Sent entries are permanent: reverse them instead. */
router.add('DELETE', '/api/khata/entries/:id', async (c) => {
  requireCan(c.user, 'khata');
  const e = await c.db.prepare(`SELECT status FROM khata WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!e) throw notFound('Entry not found.');
  if (e.status !== 'pending') throw bad('This entry was already sent to the customer, so it cannot be deleted. Use Reverse to cancel it with a new entry.');
  await c.db.prepare(`DELETE FROM khata WHERE id = ? AND status = 'pending'`).bind(+c.params.id).run();
  return json({ ok: true });
});
router.add('POST', '/api/khata/entries/:id/reverse', async (c) => {
  requireCan(c.user, 'khata');
  requireCancel(c.user);
  const e = await c.db.prepare(`SELECT * FROM khata WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!e) throw notFound('Entry not found.');
  if (e.status !== 'sent') throw bad('Only sent entries can be reversed. A pending entry can simply be discarded.');
  if (await c.db.prepare(`SELECT 1 FROM khata WHERE reverses = ?`).bind(e.id).first()) throw bad('This entry has already been reversed.');
  const p = await c.db.prepare(`SELECT id, name, phone, lang FROM parties WHERE id = ? AND org_id = ?`).bind(e.party_id, c.org.id).first();
  // a second tap (or a second person) at the same moment cannot reverse the entry twice
  const [, ins] = await c.db.batch([onceGuard(c.db, `SELECT 1 FROM khata WHERE reverses = ?`, e.id),
    c.db.prepare(`INSERT INTO khata (org_id, party_id, date, kind, amount, note, created_by, created_at, status, reverses)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?) RETURNING *`)
    .bind(c.org.id, e.party_id, today(), e.kind === 'gave' ? 'got' : 'gave', e.amount, `Correction of entry dated ${fd(e.date)}${c.body.reason ? ': ' + str(c.body.reason, 120) : ''}`,
      c.user.id, nowIso(), e.id)]);
  const r = ins.results[0];
  return json({ ok: true, entry_id: r.id, phone: p.phone, ...entrySend(p, await entryMessage(c, r, p)) });
});
router.add('GET', '/api/khata/:party/reminder', async (c) => {
  const p = await c.db.prepare(`SELECT id, name, phone, lang FROM parties WHERE id = ? AND org_id = ?`).bind(+c.params.party, c.org.id).first();
  if (!p) throw notFound('Contact not found.');
  const bal = await khataBalance(c, p.id), amt = R(bal);
  const lang = await langFor(c, p), L = phrases(lang);
  const link = withLang(await khataLink(c, p.id), lang);
  const upi = c.org.upi_id && amt > 0 ? `upi://pay?pa=${encodeURIComponent(c.org.upi_id).replace(/%40/g, '@')}&pn=${encodeURIComponent(c.org.name)}&am=${amt.toFixed(2)}&cu=INR` : '';
  const v = bal > 0 ? await vaadaReminder(c, p.id, 'khata', L) : null;
  const wa = bal > 0
    ? [`*${c.org.name}*`, L.remTitle, '', L.hello(p.name), `${L.yourDue}: *${inrW(bal)}*`, L.payPlease, ...(c.org.upi_id ? [`UPI: ${c.org.upi_id}`] : []),
      '', ...(v ? [...v.wa, ''] : []), c.org.upi_id ? L.khSeePay : L.khSeeAll, link, '', L.sentVia(BRAND)].join('\n')
    : [`*${c.org.name}*`, '', L.clearHello(p.name), L.thanks, '', link, '', L.sentVia(BRAND)].join('\n');
  const sms = `${bal > 0 ? L.smsKhRem(c.org.name, p.name, rs(bal), link) : L.smsKhClear(c.org.name, p.name, link)}${v && v.sms ? ' ' + v.sms : ''} -${BRAND}`;
  return json({ lang, ...sendLinks(p.phone, wa, sms), upi_url: upi });
});

/* ---------- the customer's side: a private, read-only statement link (no login) ---------- */
async function khataByToken(c) {
  const t = String(c.params.token || '');
  if (!/^[0-9a-f]{24}$/.test(t)) throw notFound('This khata link is not valid.');
  const p = await c.db.prepare(`SELECT p.id, p.name, p.org_id, p.offers_ok, o.name AS org_name, o.phone AS org_phone, o.upi_id, o.address AS org_address,
        o.vaada, o.plan, o.plan_until, o.ref_code FROM parties p JOIN orgs o ON o.id = p.org_id WHERE p.khata_token = ?`).bind(t).first();
  if (!p) throw notFound('This khata link is not valid.');
  return p;
}
router.add('GET', '/api/public/khata/:token', async (c) => {
  await rateLimit(c.env, 'kview:' + (clientIp(c)), 120, 600);
  const p = await khataByToken(c);
  const { results } = await c.db.prepare(`SELECT id, date, kind, amount, note, sent_at, ack, ack_at FROM khata
      WHERE party_id = ? AND status = 'sent' ORDER BY date, id`).bind(p.id).all();
  let bal = 0;
  const rows = results.map((r) => ({ ...r, amount: R(r.amount), balance: R(bal += r.kind === 'gave' ? r.amount : -r.amount) })).reverse();
  const vaada = await publicVaada(c, khataOrg(p), p.id, 'khata');
  return json({ shop: { name: p.org_name, phone: p.org_phone, upi_id: p.upi_id, address: p.org_address, ref: p.ref_code || '' }, customer: p.name, balance: R(bal), rows, vaada, offers_ok: p.offers_ok || 0 });
}, { public: true });
router.add('POST', '/api/public/khata/:token/ack', async (c) => {
  await rateLimit(c.env, 'kack:' + (clientIp(c)), 60, 600);
  const p = await khataByToken(c);
  const ack = oneOf(c.body.ack, ['confirmed', 'disputed'], 'Answer');
  const r = await c.db.prepare(`UPDATE khata SET ack = ?, ack_at = ?, ack_note = ? WHERE id = ? AND party_id = ? AND status = 'sent'`)
    .bind(ack, nowIso(), str(c.body.note, 200), +c.body.entry_id || 0, p.id).run();
  if (!r.meta.changes) throw notFound('Entry not found.');
  return json({ ok: true });
}, { public: true });

/* ======================================================================= Vaada Pakka: payment promises
   The customer picks a pay date or instalments on their own khata / invoice link (or the shop writes down a promise
   made on the phone). Each instalment becomes kept or broken from the receipts when a screen is opened (no cron):
   receipts are never edited silently (void and reverse only), so the record is fair to both sides. Data stays with
   the shop: never shared across businesses, never called a score. Algorithms: src/vaada.js. */
const VAADA_429 = 'Too many tries today. Please try again tomorrow.';
async function limitHi(c, key, max, win, msg = VAADA_429) {
  try { await rateLimit(c.env, key, max, win); } catch (e) { if (e instanceof HttpError && e.status === 429) throw new HttpError(429, msg); throw e; }
}
const dueSql = (book) => book === 'inv'
  ? `SELECT COALESCE(SUM(total - paid), 0) AS due FROM docs WHERE org_id = ? AND party_id = ? AND type = 'INV' AND status IN ('unpaid','partial')`
  : `SELECT ${KHATA_BAL} AS due FROM khata k WHERE k.org_id = ? AND k.party_id = ?`;
const khataOrg = (p) => ({ id: p.org_id, name: p.org_name, phone: p.org_phone, vaada: p.vaada, plan: p.plan, plan_until: p.plan_until });
const bookSeen = (u) => ({ khata: canView(u, 'khata'), inv: canView(u, 'sales') || canView(u, 'finance') });

/* read a set of promises (one D1 call, plus `extra` statements in the same batch), evaluate, write back the changes (≤ 1 call) */
async function vaadaSet(c, orgId, o, extra = []) {
  const res = await c.db.batch([...setStatements(c.db, { orgId, today: o.today, partyId: o.partyId, book: o.book }), ...extra]);
  const ev = evalSet(res.slice(0, 6), o.today, o.s.grace);
  const wb = writeBackStatements(c.db, orgId, o.today, ev.diffs, ev.doneIds);
  if (wb.length) await c.db.batch(wb);
  return { ...ev, extra: res.slice(6) };
}

/* the `vaada` block of the customer's khata / invoice link */
async function publicVaada(c, org, partyId, book) {
  try {
    const s = cleanVaada(org.vaada), t = today();
    if (!s.on) return { enabled: false, book };
    const set = await vaadaSet(c, org.id, { today: t, partyId, book, s }, [
      c.db.prepare(dueSql(book)).bind(org.id, partyId),
      c.db.prepare(`SELECT COUNT(*) AS n FROM vaade WHERE org_id = ? AND status = 'open'`).bind(org.id)]);
    const due = Math.max(0, set.extra[0].results[0].due || 0), openN = set.extra[1].results[0].n;
    const open = set.list.find((p) => p.status === 'open' && p.book === book) || null;
    const feat = hasFeature(org, 'vaada');
    // a gated option is simply not offered: no upgrade text ever reaches the customer
    const enabled = (due > 0 || !!open) && (feat || openN < FREE_OPEN_MAX || !!open);
    return { enabled, book, due: R(due), today: t, open: open ? promiseOut(open) : null,
      options: { max_date: addDays(t, s.max_days), min_amount: R(s.part ? minPart(due, s) : due), part: s.part, plans: feat && due > 0 ? planOptions(due, s, t) : [] } };
  } catch (e) {
    console.error(e && e.stack || e);
    return { enabled: false, book };     // never break the customer's link
  }
}

/* create (or replace) the open promise of a party in one book. by: 'customer' (link) | 'shop' (phone par) */
async function makePromise(c, { org, partyId, partyName, book, docId, by, body }) {
  const s = cleanVaada(org.vaada), t = today(), db = c.db, shop = by === 'shop';
  if (!s.on) throw notFound(shop ? 'Payment promises are off. Turn them on in Settings.' : 'This link is not valid.');
  const kind = body.kind;
  if (kind !== 'date' && kind !== 'plan') throw bad('Choose a date or instalments.');
  const feat = hasFeature(org, 'vaada');
  if (kind === 'plan' && !feat) throw new HttpError(402, shop ? 'Instalments need the Starter plan (Settings → Plan & billing).' : 'Instalments are not available right now. Please talk to the shop.', { upgrade: shop });
  const [dueR, openR, kR, cntR] = await db.batch([
    db.prepare(dueSql(book)).bind(org.id, partyId),
    db.prepare(`SELECT * FROM vaade WHERE org_id = ? AND party_id = ? AND book = ? AND status = 'open'`).bind(org.id, partyId, book),
    db.prepare(`SELECT k.outcome, k.due FROM vaada_kisht k JOIN vaade v ON v.id = k.vaada_id WHERE v.org_id = ? AND v.party_id = ? AND v.book = ? AND v.status = 'open'`).bind(org.id, partyId, book),
    db.prepare(`SELECT COUNT(*) AS n FROM vaade WHERE org_id = ? AND status = 'open'`).bind(org.id)]);
  const due = dueR.results[0].due || 0, old = openR.results[0] || null;
  if (!feat && !old && cntR.results[0].n >= FREE_OPEN_MAX) {
    throw new HttpError(402, shop ? `For more than ${FREE_OPEN_MAX} promises, take the Starter plan.` : 'A promise cannot be made right now. Please talk to the shop.', { upgrade: shop });
  }
  if (due <= 0) throw bad('Nothing is due.');
  if (old && !shop) {      // the customer may change their own promise once, and only before anything is broken
    const brokenAny = kR.results.some((k) => k.outcome === 'broken' || (!k.outcome && addDays(k.due, s.grace) < t));
    if (old.made_by !== 'customer' || old.changes || brokenAny) throw new HttpError(409, 'This promise has already been changed once. Please talk to the shop.');
  }
  let kisht, amount;
  if (kind === 'date') {
    const d = str(body.date, 10), max = addDays(t, s.max_days);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d + 'T00:00:00Z'))) throw bad('Choose a date.');
    if (d < t) throw bad('Choose today or a later date.');
    if (d > max) throw bad(`Choose a date on or before ${fd(max)}.`);
    if (body.amount === undefined || body.amount === null || body.amount === '') amount = due;
    else {
      const a = Number(body.amount);
      if (!Number.isFinite(a) || a <= 0) throw bad('Rakam sahi likhein.');
      amount = toPaise(a);
    }
    const minAmt = s.part ? minPart(due, s) : due;
    if (amount > due) throw bad(`The promise cannot be more than what is due (${inrW(due)}).`);
    if (amount < minAmt) throw bad(s.part ? `Promise at least ${inr0(minAmt)}.` : `Promise the full ${inrW(due)}.`);
    kisht = [{ n: 1, d, a: amount }];
  } else {
    const key = str(body.plan, 4);
    if (!s.plans.includes(key)) throw bad('This instalment plan is not available right now.');
    amount = due;                                   // instalments always cover the full due
    kisht = splitPlan(due, key, t, s.min_kisht);
  }
  const name = str(body.name, 60), note = shop ? str(body.note, 200) : '';
  if (shop) await limitHi(c, 'vshop:' + org.id, 300, 3600, 'Too many promises at once. Please try again in a little while.');
  else await limitHi(c, `vparty:${org.id}:${partyId}`, 3, 86400);
  const txk = uid(), now = nowIso(), last = kisht[kisht.length - 1].d, changes = old && !shop ? (old.changes || 0) + 1 : 0;
  const st = [];
  if (old) st.push(db.prepare(`UPDATE vaade SET status = 'replaced', closed_on = ? WHERE id = ? AND org_id = ? AND status = 'open'`).bind(t, old.id, org.id));
  st.push(db.prepare(`INSERT INTO vaade (org_id, party_id, book, doc_id, kind, amount, due_at_start, made_on, made_by, user_id, cust_name, note, changes, created_at, txk)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(org.id, partyId, book, docId || null, kind, amount, due, t, by, shop ? c.user.id : null, name, note, changes, now, txk));
  st.push(db.prepare(`INSERT INTO vaada_kisht (vaada_id, org_id, party_id, n, due, amount)
      SELECT (SELECT id FROM vaade WHERE txk = ?), ?, ?, CAST(j.key AS INTEGER) + 1, json_extract(j.value, '$.d'), json_extract(j.value, '$.a') FROM json_each(?) j`)
    .bind(txk, org.id, partyId, JSON.stringify(kisht.map((k) => ({ d: k.d, a: k.a })))));
  st.push(db.prepare(`INSERT INTO audit (org_id, user_id, at, action, detail) VALUES (?, ?, ?, ?, ?)`)
    .bind(org.id, shop ? c.user.id : null, now, `vaada by ${by}`, `${partyName} ${amount / 100} ${kind} ${last}`.slice(0, 300)));
  let res;
  try { res = await db.batch(st); } catch (e) {
    if (/UNIQUE constraint failed: vaade\./.test(String(e && e.message))) throw new HttpError(409, 'The promise was just saved. Please refresh the page.');
    throw e;
  }
  let id = ((res[old ? 1 : 0].results || [])[0] || {}).id;
  if (!id) id = (await db.prepare(`SELECT id FROM vaade WHERE txk = ?`).bind(txk).first()).id;
  const p = { id, book, kind, amount, made_on: t, made_by: by, status: 'open', doc_id: docId, cust_name: name, note, changes, paid_since: 0, broken_any: false,
    kisht: kisht.map((k) => ({ n: k.n, due: k.d, amount: k.a, state: t >= k.d ? 'due' : 'upcoming' })) };
  return { vaada: promiseOut(p), kisht, amount, last, due };
}
/* the customer's "tell the shop" WhatsApp link */
function shopWhatsapp(org, r, who, lang = 'hl') {
  const phone = String(org.phone || '').replace(/\D/g, '');
  if (!phone) return '';
  const a = inrW(r.amount), d = fd(r.last), text = {
    en: `Hello, I have promised to pay ${a} to ${org.name} by ${d}. – ${who}`,
    hi: `नमस्ते, मैंने ${org.name} को ${d} तक ${a} देने का वादा किया है। – ${who}`,
  }[lang === 'hi' ? 'hi' : 'en'];
  return `https://wa.me/${phone.length === 10 ? '91' + phone : phone}?text=${encodeURIComponent(text)}`;
}
/* ---------- WhatsApp offers ----------
   The shop's own offers (a sale, a coupon) to customers who agreed to get them. A customer says yes or no on their own
   link (/o/<token>, or their khata page): offers_by 'customer'. The shop may note a yes given at the counter (offers_by
   'shop'), but never over a customer's own no. Messages go from the shop's own WhatsApp, one tap each; one offer a week per
   customer at most, and every message carries the link that stops them. */
const offerRow = async (c, id) => {
  const o = await c.db.prepare(`SELECT * FROM offers WHERE id = ? AND org_id = ?`).bind(id, c.org.id).first();
  if (!o) throw notFound('Offer not found.');
  return o;
};
router.add('GET', '/api/offers', async (c) => {
  requireCan(c.user, 'masters');
  const { results } = await c.db.prepare(`SELECT o.*, (SELECT COUNT(*) FROM offer_sends s WHERE s.offer_id = o.id) AS sent FROM offers o
      WHERE o.org_id = ? ORDER BY o.id DESC LIMIT 50`).bind(c.org.id).all();
  const n = await c.db.prepare(`SELECT COALESCE(SUM(CASE WHEN offers_ok = 1 THEN 1 ELSE 0 END), 0) AS agreed, COALESCE(SUM(CASE WHEN offers_ok = -1 THEN 1 ELSE 0 END), 0) AS said_no,
      COALESCE(SUM(CASE WHEN offers_ok = 0 AND phone != '' THEN 1 ELSE 0 END), 0) AS not_asked FROM parties WHERE org_id = ? AND kind != 'supplier'`).bind(c.org.id).first();
  // automatic sending: SmartTrader's WhatsApp Business number (operator secrets) and the Growth / Business plan
  const autoWhy = !waConfigured(c.env) ? 'SmartTrader\'s WhatsApp Business number is not set up yet, so offers go with one tap each.'
    : !hasFeature(c.org, 'autowa') ? 'Automatic offers come with the Growth and Business plans.' : '';
  return json({ rows: results, agreed: n.agreed, said_no: n.said_no, not_asked: n.not_asked, gap_days: 7, auto_ready: !autoWhy, auto_why: autoWhy,
    cap: Math.max(0, parseInt(c.env.WHATSAPP_OFFER_CAP || '300', 10) || 0) });
});
router.add('POST', '/api/offers', async (c) => {
  requireCan(c.user, 'masters');
  const b = c.body;
  const f = { title: reqStr(b.title, 'Offer title', 80), body: reqStr(b.body, 'Message', 500), code: str(b.code, 30), valid_till: b.valid_till ? date(b.valid_till, 'Last day') : '',
    auto: b.auto === true ? 1 : 0, audience: Object.hasOwn(AUDIENCES, b.audience) ? b.audience : 'all' };
  if (f.valid_till && f.valid_till < today()) throw bad('The last day of the offer has already passed.');
  f.send_on = f.auto ? (b.send_on ? date(b.send_on, 'Start on') : today()) : '';
  if (f.auto) {
    if (!waConfigured(c.env)) throw bad('SmartTrader\'s WhatsApp Business number is not set up yet, so automatic offers cannot go. Send this one with one tap each.');
    requireFeature(c.org, 'autowa');
    if (f.send_on < today()) throw bad('The start day has already passed.');
    if (f.valid_till && f.send_on > f.valid_till) throw bad('The start day is after the last day of the offer.');
  }
  const r = await c.db.prepare(`INSERT INTO offers (org_id, title, body, code, valid_till, created_at, created_by, auto, send_on, audience) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(c.org.id, f.title, f.body, f.code, f.valid_till, nowIso(), c.user.id, f.auto, f.send_on, f.audience).run();
  return json({ id: r.meta.last_row_id, ...f }, 201);
});
/* who gets this offer: customers who agreed, with a mobile, not sent this offer; those sent any offer in the last week wait */
router.add('GET', '/api/offers/:id/queue', async (c) => {
  requireCan(c.user, 'masters');
  const off = await offerRow(c, +c.params.id);
  const results = await offerAudience(c.db, c.org, off);
  const sent = (await c.db.prepare(`SELECT COUNT(*) AS n FROM offer_sends WHERE offer_id = ?`).bind(off.id).first()).n;
  const rows = [];
  for (const p of results) {
    if (p.wait_till) { rows.push({ party_id: p.id, name: p.name, phone: p.phone, wait_till: p.wait_till }); continue; }
    const tok = p.offers_token || await offersToken(c.db, p.id);
    const lang = cleanLang(p.lang || c.org.msg_lang);
    rows.push({ party_id: p.id, name: p.name, phone: p.phone, lang, ...sendLinks(p.phone, offerText(c.org.name, off, p.name, `${c.url.origin}/o/${tok}`, lang)) });
  }
  return json({ offer: off, sent, rows, auto_ready: waConfigured(c.env) && hasFeature(c.org, 'autowa') });
});
router.add('POST', '/api/offers/:id/sent', async (c) => {
  requireCan(c.user, 'masters');
  const off = await offerRow(c, +c.params.id), pid = int(c.body.party_id, 'Customer', { min: 1 });
  const p = await c.db.prepare(`SELECT id FROM parties WHERE id = ? AND org_id = ? AND offers_ok = 1`).bind(pid, c.org.id).first();
  if (!p) throw bad('This customer has not agreed to get offers.');
  const at = nowIso();
  await c.db.batch([c.db.prepare(`INSERT OR IGNORE INTO offer_sends (offer_id, party_id, sent_at) VALUES (?, ?, ?)`).bind(off.id, pid, at),
    c.db.prepare(`UPDATE parties SET offer_sent_at = ? WHERE id = ?`).bind(at, pid)]);
  return json({ ok: true });
});
/* the shop notes the customer's answer given in person; a customer's own "no" stands until they change it themselves */
router.add('PUT', '/api/parties/:id/offers', async (c) => {
  requireCan(c.user, 'masters');
  const p = await c.db.prepare(`SELECT id, offers_ok, offers_by FROM parties WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!p) throw notFound('Contact not found.');
  const ok = c.body.ok === true;
  if (ok && p.offers_ok === -1 && p.offers_by === 'customer') throw bad('This customer said no to offers on their own link. Only they can turn offers back on, from the same link.');
  await c.db.prepare(`UPDATE parties SET offers_ok = ?, offers_at = ?, offers_by = 'shop' WHERE id = ?`).bind(ok ? 1 : -1, nowIso(), p.id).run();
  if (ok) await offersToken(c.db, p.id);
  return json({ offers_ok: ok ? 1 : -1, offers_by: 'shop' });
});
router.add('PUT', '/api/offers/:id/auto', async (c) => {
  requireCan(c.user, 'masters');
  const off = await offerRow(c, +c.params.id), on = c.body.on === true;
  if (on) {
    if (!waConfigured(c.env)) throw bad('SmartTrader\'s WhatsApp Business number is not set up yet.');
    requireFeature(c.org, 'autowa');
    if (off.valid_till && off.valid_till < today()) throw bad('This offer has ended.');
  }
  await c.db.prepare(`UPDATE offers SET auto = ?, send_on = CASE WHEN ? = 1 AND (send_on = '' OR send_on < ?) THEN ? ELSE send_on END WHERE id = ?`)
    .bind(on ? 1 : 0, on ? 1 : 0, today(), today(), off.id).run();
  return json({ auto: on ? 1 : 0 });
});
/* ask the customer on WhatsApp: the message carries their own yes/no link, so the answer is theirs */
router.add('POST', '/api/parties/:id/offers/ask', async (c) => {
  requireCan(c.user, 'masters');
  const p = await c.db.prepare(`SELECT id, name, phone, lang, offers_token FROM parties WHERE id = ? AND org_id = ?`).bind(+c.params.id, c.org.id).first();
  if (!p) throw notFound('Contact not found.');
  const link = `${c.url.origin}/o/${p.offers_token || await offersToken(c.db, p.id)}`, lang = cleanLang(p.lang || c.org.msg_lang), o = c.org.name;
  const text = lang === 'hi' ? `*${o}*\nप्रिय ${p.name},\n\nक्या आप ${o} के ऑफ़र और छूट WhatsApp पर पाना चाहेंगे? हफ़्ते में ज़्यादा से ज़्यादा एक। हाँ या ना, यहाँ एक टैप में बताइए:\n${link}`
    : `*${o}*\nDear ${p.name},\n\nWould you like to get offers and discounts from ${o} on WhatsApp? At most one a week. Tap yes or no here:\n${link}`;
  return json({ lang, ...sendLinks(p.phone, text) });
});
/* the customer's own choice: /o/<token> (and the same switch on their khata page) */
async function offersByToken(c, col) {
  const t = String(c.params.token || '');
  if (!/^[0-9a-f]{24}$/.test(t)) throw notFound('This link is not valid.');
  const p = await c.db.prepare(`SELECT p.id, p.name, p.offers_ok, o.name AS org_name, o.phone AS org_phone FROM parties p JOIN orgs o ON o.id = p.org_id
      WHERE p.${col} = ?`).bind(t).first();
  if (!p) throw notFound('This link is not valid.');
  return p;
}
const setOffersByCustomer = async (c, p) => {
  const ok = c.body.ok === true;
  await c.db.prepare(`UPDATE parties SET offers_ok = ?, offers_at = ?, offers_by = 'customer' WHERE id = ?`).bind(ok ? 1 : -1, nowIso(), p.id).run();
  if (ok) await offersToken(c.db, p.id);
  return json({ offers_ok: ok ? 1 : -1 });
};
router.add('GET', '/api/public/offers/:token', async (c) => {
  await rateLimit(c.env, 'oview:' + clientIp(c), 120, 600);
  const p = await offersByToken(c, 'offers_token');
  return json({ shop: { name: p.org_name, phone: p.org_phone }, customer: p.name, offers_ok: p.offers_ok });
}, { public: true });
router.add('POST', '/api/public/offers/:token', async (c) => {
  await rateLimit(c.env, 'oset:' + clientIp(c), 30, 600);
  return setOffersByCustomer(c, await offersByToken(c, 'offers_token'));
}, { public: true });
router.add('POST', '/api/public/khata/:token/offers', async (c) => {
  await rateLimit(c.env, 'oset:' + clientIp(c), 30, 600);
  return setOffersByCustomer(c, await offersByToken(c, 'khata_token'));
}, { public: true });
router.add('POST', '/api/public/khata/:token/vaada', async (c) => {
  await limitHi(c, 'vpost:' + clientIp(c), 10, 600);
  const p = await khataByToken(c);
  const org = khataOrg(p);
  const r = await makePromise(c, { org, partyId: p.id, partyName: p.name, book: 'khata', docId: null, by: 'customer', body: c.body });
  return json({ ok: true, vaada: r.vaada, shop_whatsapp_url: shopWhatsapp(org, r, str(c.body.name, 60) || p.name, cleanLang(c.body.lang)) });
}, { public: true });
router.add('POST', '/api/public/doc/:token/vaada', async (c) => {
  await limitHi(c, 'vpost:' + clientIp(c), 10, 600);
  const t = String(c.params.token || '');
  const row = /^[0-9a-f]{24}$/.test(t) ? await c.db.prepare(`SELECT d.id AS doc_id, d.type, d.status, d.party_id, d.org_id, p.name AS party,
      o.name AS org_name, o.phone AS org_phone, o.vaada, o.plan, o.plan_until FROM docs d JOIN parties p ON p.id = d.party_id JOIN orgs o ON o.id = d.org_id
      WHERE d.share_token = ?`).bind(t).first() : null;
  if (!row || row.type !== 'INV' || row.status === 'cancelled') throw notFound('This link is not valid.');
  const org = khataOrg(row);
  const r = await makePromise(c, { org, partyId: row.party_id, partyName: row.party, book: 'inv', docId: row.doc_id, by: 'customer', body: c.body });
  return json({ ok: true, vaada: r.vaada, shop_whatsapp_url: shopWhatsapp(org, r, str(c.body.name, 60) || row.party, cleanLang(c.body.lang)) });
}, { public: true });

/* Reminder lines (§5.4): the tone follows the party's open promise in that book. Read-only. */
async function vaadaReminder(c, partyId, book, L = phrases(c.org.msg_lang)) {
  const s = cleanVaada(c.org.vaada);
  if (!s.on) return null;
  try {
    const t = today();
    const res = await c.db.batch([...setStatements(c.db, { orgId: c.org.id, today: t, partyId, book }),
      c.db.prepare(`SELECT COUNT(*) AS n FROM vaada_kisht WHERE org_id = ? AND party_id = ? AND outcome = 'broken' AND due >= ?`).bind(c.org.id, partyId, addDays(t, -90))]);
    const ev = evalSet(res.slice(0, 6), t, s.grace);
    const p = ev.list.find((x) => x.status === 'open');
    if (!p) return { wa: [L.vPick], sms: '' };
    const b90 = res[6].results[0].n + ev.diffs.filter((d) => d.due >= addDays(t, -90)).reduce((n, d) => n + (d.o === 'broken') - (d.from === 'broken'), 0);
    const br = p.kisht.find((k) => k.state === 'broken'), now = p.kisht.find((k) => k.state === 'due'), up = p.kisht.find((k) => k.state === 'upcoming');
    if (br) {
      const firm = L.vFirm(fd(br.due), inrW(br.amount));
      return { wa: b90 >= s.broken_max ? [firm, L.vStop] : [firm], sms: L.vSmsBroken(fd(br.due)) };
    }
    if (now) return { wa: [L.vToday(inrW(now.amount))], sms: L.vSms(fd(now.due), rs(now.amount)) };
    if (up) return { wa: [L.vUp(fd(up.due), inrW(up.amount))], sms: L.vSms(fd(up.due), rs(up.amount)) };
    return null;
  } catch (e) { console.error(e && e.stack || e); return null; }
}

/* ---------- the shop's side ---------- */
async function vaadaList(c) {
  const s = cleanVaada(c.org.vaada), t = today(), seen = bookSeen(c.user);
  const set = await vaadaSet(c, c.org.id, { today: t, s });
  const tabs = { today: [], upcoming: [], broken: [], all: [] }, soon = addDays(t, 7), since = addDays(t, -30);
  for (const p of set.list) {
    if (!seen[p.book]) continue;
    const st = set.stats.get(p.party_id) || { kept: 0, broken: 0 };
    const base = { id: p.id, party_id: p.party_id, name: p.name, phone: p.phone || '', book: p.book, doc_id: p.doc_id, kind: p.kind, made_by: p.made_by,
      status: p.status, amount: R(p.amount), paid_since: R(p.paid_since), of: p.kisht.length, kept: st.kept, broken: st.broken, pct: pctOf(st) };
    let need = 0;
    for (const k of p.kisht) {
      need += k.amount;
      const row = { ...base, n: k.n, due: k.due, state: k.state, kamount: R(k.amount), due_amount: R(Math.max(0, Math.min(k.amount, need - p.paid_since))) };
      if (p.status === 'open' && k.state === 'due') tabs.today.push(row);
      else if (p.status === 'open' && k.state === 'upcoming' && k.due <= soon) tabs.upcoming.push(row);
      else if (k.state === 'broken' && (p.status === 'open' || (k.settled_on && k.settled_on >= since))) tabs.broken.push(row);
    }
    const cur = p.kisht.find((k) => k.state !== 'kept') || p.kisht[p.kisht.length - 1];
    tabs.all.push({ ...base, n: cur.n, due: cur.due, state: p.status === 'done' ? 'done' : cur.state, kamount: R(cur.amount), due_amount: R(Math.max(0, p.amount - p.paid_since)) });
  }
  const asc = (a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : a.id - b.id);
  tabs.today.sort((a, b) => b.due_amount - a.due_amount || asc(a, b));
  tabs.upcoming.sort(asc); tabs.broken.sort(asc);
  tabs.all.sort((a, b) => (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || asc(a, b));
  const openN = set.list.filter((p) => p.status === 'open').length;
  const summary = { today_n: tabs.today.length, today_amount: R(tabs.today.reduce((x, r) => x + Math.round(r.due_amount * 100), 0)), upcoming_n: tabs.upcoming.length,
    broken_n: tabs.broken.length, open_n: openN, free_cap: !hasFeature(c.org, 'vaada') && openN >= FREE_OPEN_MAX };
  return { tabs, summary };
}
router.add('GET', '/api/vaade', async (c) => {
  const v = c.url.searchParams.get('view');
  const view = ['today', 'upcoming', 'broken', 'all'].includes(v) ? v : 'today';
  const L = await vaadaList(c);
  return json({ view, rows: L.tabs[view], counts: { today: L.tabs.today.length, upcoming: L.tabs.upcoming.length, broken: L.tabs.broken.length, all: L.tabs.all.length }, summary: L.summary });
});
router.add('GET', '/api/vaade/summary', async (c) => json((await vaadaList(c)).summary));
router.add('GET', '/api/vaade/party/:id', async (c) => {
  const id = +c.params.id || 0, s = cleanVaada(c.org.vaada), t = today();
  const set = await vaadaSet(c, c.org.id, { today: t, partyId: id, s }, [
    c.db.prepare(`SELECT id, name, phone FROM parties WHERE id = ? AND org_id = ?`).bind(id, c.org.id),
    c.db.prepare(`SELECT ${KHATA_BAL} AS b FROM khata k WHERE k.org_id = ? AND k.party_id = ?`).bind(c.org.id, id),
    c.db.prepare(`SELECT COUNT(*) AS n FROM vaada_kisht WHERE org_id = ? AND party_id = ? AND outcome = 'broken' AND due >= ?`).bind(c.org.id, id, addDays(t, -90))]);
  const party = set.extra[0].results[0];
  if (!party) throw notFound('Contact not found.');
  const seen = bookSeen(c.user), st = set.stats.get(id) || { kept: 0, broken: 0 };
  const due = { khata: Math.max(0, set.extra[1].results[0].b || 0), inv: Math.max(0, set.dueOf.get(id) || 0) };
  const open = {}, plans = {}, feat = hasFeature(c.org, 'vaada');
  for (const b of ['khata', 'inv']) {
    const p = set.list.find((x) => x.book === b && x.status === 'open');
    open[b] = p && seen[b] ? promiseOut(p) : null;
    plans[b] = feat && due[b] > 0 ? planOptions(due[b], s, t) : [];
  }
  const b90 = set.extra[2].results[0].n + set.diffs.filter((d) => d.due >= addDays(t, -90)).reduce((n, d) => n + (d.o === 'broken') - (d.from === 'broken'), 0);
  return json({ party, on: s.on, today: t, max_date: addDays(t, s.max_days), stats: { kept: st.kept, broken: st.broken, pct: pctOf(st), broken90: Math.max(0, b90) },
    open, due: { khata: R(due.khata), inv: R(due.inv) }, plans, can_plan: feat });
});
/* a promise the customer made on the phone, written down by the shop */
router.add('POST', '/api/vaade', async (c) => {
  requireCan(c.user, 'khata');
  const b = c.body, book = b.book === 'inv' ? 'inv' : 'khata';
  const p = await c.db.prepare(`SELECT id, name, phone, lang FROM parties WHERE id = ? AND org_id = ?`).bind(+b.party_id || 0, c.org.id).first();
  if (!p) throw notFound('Contact not found.');
  let docId = null;
  if (book === 'inv') {
    const d = await c.db.prepare(`SELECT id FROM docs WHERE org_id = ? AND party_id = ? AND type = 'INV' AND status IN ('unpaid','partial') ORDER BY due_date, id LIMIT 1`).bind(c.org.id, p.id).first();
    if (!d) throw bad('Nothing is due.');
    docId = d.id;
  }
  const r = await makePromise(c, { org: c.org, partyId: p.id, partyName: p.name, book, docId, by: 'shop', body: b });
  const lang = await langFor(c, p), L = phrases(lang);
  const link = withLang(book === 'inv' ? `${c.url.origin}/i/${await shareToken(c, docId)}` : await khataLink(c, p.id), lang);
  const planLines = r.kisht.length > 1 ? '\n' + r.kisht.map((k) => `• ${fd(k.d)}: ${inrW(k.a)}`).join('\n') : '';
  const wa = `*${c.org.name}*\n${L.vNoted}\n\n${L.hello(p.name)}\n${L.vBy(fd(r.last), inrW(r.amount))}${planLines}\n\n${L.vSee(book)}\n${link}\n\n${L.sentVia(BRAND)}`;
  const sms = `${L.smsVNoted(c.org.name, p.name, fd(r.last), rs(r.amount), link)} -${BRAND}`;
  return json({ ok: true, vaada: r.vaada, phone: p.phone, ...sendLinks(p.phone, wa, sms) });
});
router.add('POST', '/api/vaade/:id/cancel', async (c) => {
  requireCan(c.user, 'khata');
  const id = +c.params.id || 0, reason = str(c.body.reason, 120);
  const [u] = await c.db.batch([
    c.db.prepare(`UPDATE vaade SET status = 'cancelled', closed_on = ?, note = COALESCE(note, '') || ' [radd: ' || ? || ']' WHERE id = ? AND org_id = ? AND status = 'open'`)
      .bind(today(), reason, id, c.org.id),
    c.db.prepare(`INSERT INTO audit (org_id, user_id, at, action, detail) SELECT ?, ?, ?, 'vaada cancel',
        COALESCE((SELECT p.name FROM vaade v JOIN parties p ON p.id = v.party_id WHERE v.id = ? AND v.org_id = ?), '') || ': ' || ? WHERE changes() > 0`)
      .bind(c.org.id, c.user.id, nowIso(), id, c.org.id, reason)]);
  if (!u.meta.changes) {
    if (!(await c.db.prepare(`SELECT 1 AS x FROM vaade WHERE id = ? AND org_id = ?`).bind(id, c.org.id).first())) throw notFound('Vaada nahi mila.');
    throw bad('This promise is not open.');
  }
  return json({ ok: true });
});
/* udhaar check for the billing screens (the same rules createDoc enforces) */
router.add('GET', '/api/vaade/check', async (c) => {
  requireCan(c.user, 'sales');
  const s = cleanVaada(c.org.vaada), t = today(), pid = +c.url.searchParams.get('party_id') || 0;
  const mode = hasFeature(c.org, 'vaada') ? s.credit_check : 'off';
  if (mode === 'off') return json({ risky: false, reasons: [], text: '', mode, can_override: true });
  const res = await c.db.batch([...riskStatements(c.db, c.org.id, pid, t, s.grace), c.db.prepare(`SELECT id, name, credit_limit FROM parties WHERE id = ? AND org_id = ?`).bind(pid, c.org.id)]);
  const party = res[5].results[0];
  if (!party) throw notFound('Contact not found.');
  const r = risk(riskInput(res, party, 0, t), s);
  return json({ risky: r.risky, name: party.name, reasons: r.reasons, text: r.text, mode, can_override: mode === 'warn' || can(c.user, 'settings'), kept_pct: r.kept_pct, broken90: r.broken90 });
});
router.add('PUT', '/api/settings/vaada', async (c) => {
  requireCan(c.user, 'settings');
  const s = cleanVaada({ ...cleanVaada(c.org.vaada), ...(c.body && typeof c.body === 'object' ? c.body : {}) });
  await c.db.batch([c.db.prepare(`UPDATE orgs SET vaada = ? WHERE id = ?`).bind(JSON.stringify(s), c.org.id),
    auditStatement(c, 'vaada settings', `${s.on ? 'on' : 'off'} · udhaar check ${s.credit_check} · plans ${s.plans.join(',') || '-'}`)]);
  return json({ ok: true, vaada: s });
});

/* ---------- Kal ka Cash: the next 4 weeks of cash (§6.4), cached once a day per business ---------- */
const ymBack = (t, n) => { let d = t.slice(0, 8) + '01'; for (let i = 0; i < n; i++) d = addDays(d, -1).slice(0, 8) + '01'; return d.slice(0, 7); };
router.add('GET', '/api/vaade/cash', async (c) => {
  requireFeature(c.org, 'cash');
  if (limitedView(c.user) && !canView(c.user, 'finance') && !canView(c.user, 'reports')) throw forbidden('Your role cannot see this. Ask the owner.');
  const t = today(), o = c.org.id, db = c.db;
  if (c.url.searchParams.get('fresh') === '1') await limitHi(c, 'vcash:' + o, 10, 3600, 'Made again too many times. Please try again in a little while.');
  else {
    const hit = await db.prepare(`SELECT d, data FROM vaada_cache WHERE org_id = ?`).bind(o).first();
    if (hit && hit.d === t) { try { return json({ ...JSON.parse(hit.data), cached: true }); } catch (e) { /* rebuild */ } }
  }
  const res = await db.batch([
    db.prepare(`SELECT d.id, d.party_id, d.date, d.due_date, d.total - d.paid AS bal, p.name, p.phone FROM docs d JOIN parties p ON p.id = d.party_id
        WHERE d.org_id = ? AND d.type = 'INV' AND d.status IN ('unpaid','partial')`).bind(o),
    db.prepare(`SELECT d.id, d.number, d.date, d.due_date, d.total - d.paid AS bal, p.name AS party FROM docs d LEFT JOIN parties p ON p.id = d.party_id
        WHERE d.org_id = ? AND d.type = 'BILL' AND d.status IN ('unpaid','partial')`).bind(o),
    db.prepare(`SELECT d.party_id, p.date, d.due_date FROM payments p JOIN payment_allocs a ON a.payment_id = p.id JOIN docs d ON d.id = a.doc_id
        WHERE p.org_id = ? AND p.kind = 'receipt' AND p.date >= ? AND substr(COALESCE(p.notes, ''), 1, 6) != '[void]' AND d.type = 'INV' ORDER BY p.date DESC LIMIT 5000`).bind(o, addDays(t, -120)),
    db.prepare(`SELECT k.party_id, k.due, k.amount, v.book, p.name, p.phone FROM vaada_kisht k JOIN vaade v ON v.id = k.vaada_id JOIN parties p ON p.id = k.party_id
        WHERE v.org_id = ? AND v.status = 'open' AND k.outcome IS NULL`).bind(o),
    db.prepare(`SELECT party_id, kept, broken FROM vaada_stats WHERE org_id = ? AND party_id IN (SELECT party_id FROM vaade WHERE org_id = ? AND status = 'open')`).bind(o, o),
    db.prepare(`SELECT m.account_id, a.sys, a.type, m.ym, m.dr, m.cr FROM acct_month m JOIN accounts a ON a.id = m.account_id
        WHERE m.org_id = ? AND m.ym >= ? AND (a.type = 'expense' OR a.sys IN ('gst_output','gst_input'))`).bind(o, ymBack(t, 4)),
  ]);
  const bal = await rep.accountBalances(db, o, '0000-01-01', t);
  const f = forecast({ opening: bal.filter((a) => a.is_cash).reduce((x, a) => x + a.dr - a.cr, 0), invs: res[0].results, bills: res[1].results, late: res[2].results,
    kisht: res[3].results, stats: res[4].results, months: res[5].results }, t);
  const out = { today: t, at: nowTime(), low_data: String(c.org.created_at || '').slice(0, 10) > addDays(t, -60), opening: R(f.opening),
    weeks: f.weeks.map((w) => ({ from: w.from, to: w.to, in_exp: R(w.in_exp), in_full: R(w.in_full), out: R(w.out), close_exp: R(w.close_exp), close_full: R(w.close_full) })),
    short_week: f.short_week, short_amount: R(f.short_amount), remind: f.remind.map((r) => ({ ...r, amount: R(r.amount) })), remind_total: R(f.remind_total),
    bills_wait: f.bills_wait.map((b) => ({ ...b, amount: R(b.amount) })), stuck: R(f.stuck), expense_week: R(f.expense_week) };
  await db.prepare(`INSERT INTO vaada_cache (org_id, d, at, data) VALUES (?, ?, ?, ?) ON CONFLICT (org_id) DO UPDATE SET d = excluded.d, at = excluded.at, data = excluded.data`)
    .bind(o, t, nowIso(), JSON.stringify(out)).run();
  return json({ ...out, cached: false });
});

/* ======================================================================= reports */
const noCosts = (o, keys) => { keys.forEach((k) => delete o[k]); return o; };
/* The dashboard mixes every area. A custom role gets the parts its views cover: recent documents only of the sides it may see,
   purchase and profit figures only with purchase/reports, sales figures only with sales/finance/reports, costs only with seesCosts. */
function dashboardFor(user, d) {
  if (!seesCosts(user)) {
    noCosts(d, ['gross_profit_fy', 'net_profit_fy', 'gross_margin', 'stock_value']);
    d.low_stock = d.low_stock.map((r) => noCosts({ ...r }, ['avg_cost', 'value']));
  }
  if (user.role !== 'custom') return d;
  d.recent = d.recent.filter((r) => Object.hasOwn(DOC_TYPES, r.type) && canView(user, DOC_TYPES[r.type].side));
  if (!canView(user, 'purchase') && !canView(user, 'reports') && !canView(user, 'finance')) {
    noCosts(d, ['purchases_fy', 'payable', 'gst_payable']);
    d.monthly = d.monthly.map((m) => noCosts({ ...m }, ['purchases']));
  }
  if (!canView(user, 'sales') && !canView(user, 'reports') && !canView(user, 'finance') && !canView(user, 'khata')) {
    noCosts(d, ['sales_month', 'sales_fy', 'invoices_fy', 'receivable', 'gst_payable']);
    d.overdue = [];
    d.monthly = d.monthly.map((m) => noCosts({ ...m }, ['sales']));
  }
  return d;
}
const REPORTS = {
  dashboard: async (c) => dashboardFor(c.user, await rep.dashboard(c.db, c.org)),
  'trial-balance': (c) => rep.trialBalance(c.db, c.org, c.url.searchParams),
  pnl: (c) => rep.profitLoss(c.db, c.org, c.url.searchParams),
  'balance-sheet': (c) => rep.balanceSheet(c.db, c.org, c.url.searchParams),
  gst: (c) => rep.gstSummary(c.db, c.org, c.url.searchParams),
  ageing: (c) => rep.ageing(c.db, c.org, c.url.searchParams),
  stock: async (c) => { const s = await rep.stockReport(c.db, c.org); if (!seesCosts(c.user)) { s.rows.forEach((r) => noCosts(r, ['avg_cost', 'value'])); delete s.total_value; } return s; },
  daybook: (c) => rep.dayBook(c.db, c.org, c.url.searchParams),
  'stock-ageing': async (c) => {
    const s = await rep.stockAgeing(c.db, c.org, c.url.searchParams);
    if (!seesCosts(c.user)) { s.rows.forEach((r) => { delete r.value; delete r.values; delete r.sales_value; }); delete s.totals; }
    return s;
  },
  expiry: async (c) => {
    const s = await expiryReport(c, +c.url.searchParams.get('days') || 90);
    if (!seesCosts(c.user)) { s.rows.forEach((r) => delete r.value); delete s.expired_value; delete s.soon_value; }
    return s;
  },
  register: (c) => rep.register(c.db, c.org, c.url.searchParams),
};
router.add('GET', '/api/reports/:name', async (c) => {
  // Own keys only: REPORTS['constructor'] is Object(), which would hand back the whole request context (env, secrets).
  const fn = Object.hasOwn(REPORTS, c.params.name) ? REPORTS[c.params.name] : null;
  if (!fn) throw notFound('Unknown report.');
  return json(await fn(c));
});
/* GST returns (src/gstr.js): the GSTR-1 file for the GST portal, the same as a workbook, and GSTR-2B matched against the purchase bills.
   Nothing is filed from here; the user uploads the file on the portal. */
router.add('GET', '/api/gst/gstr1', async (c) => json(await gstr1(c.db, c.org, c.url.searchParams)));
router.add('GET', '/api/gst/gstr1/excel', async (c) => {
  const g = await gstr1(c.db, c.org, c.url.searchParams);
  return new Response(await workbook(gstr1Sheets(g)), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'Content-Disposition': `attachment; filename="GSTR1-${g.gstin || 'business'}-${g.fp}.xlsx"`, 'Cache-Control': 'no-store' } });
});
router.add('POST', '/api/gst/2b-match', async (c) => {
  if (!canView(c.user, 'reports')) throw forbidden('Your role cannot see this. Ask the owner.');
  return json(await match2b(c.db, c.org, c.body));
}, { bodyMax: 6000000 });
/* Search box in the top bar: items, contacts and documents in one D1 call (only what the user's role may see) */
router.add('GET', '/api/search', async (c) => {
  const q = str(c.url.searchParams.get('q'), 60);
  const out = { items: [], parties: [], docs: [] };
  if (q.length < 2) return json(out);
  const like = `%${q.replace(/[%_]/g, '')}%`, db = c.db, st = [], keys = [];
  if (canView(c.user, 'items') || canView(c.user, 'sales') || canView(c.user, 'purchase')) {
    keys.push('items');
    st.push(db.prepare(`SELECT id, name, unit, qty_on_hand, sale_price, is_service FROM items WHERE org_id = ? AND (name LIKE ? OR sku = ? OR barcode = ?) ORDER BY name LIMIT 6`).bind(c.org.id, like, q, q));
  }
  if (canView(c.user, 'masters') || canView(c.user, 'khata')) {
    keys.push('parties');
    st.push(db.prepare(`SELECT id, name, kind, phone FROM parties WHERE org_id = ? AND (name LIKE ? OR phone LIKE ?) ORDER BY name LIMIT 6`).bind(c.org.id, like, like));
  }
  const types = Object.keys(DOC_TYPES).filter((t) => canView(c.user, DOC_TYPES[t].side));
  if (types.length) {
    keys.push('docs');
    // numbers are searched only when the text has a digit; otherwise documents of matching parties (uses the party index)
    st.push(db.prepare(`SELECT d.id, d.type, d.number, d.date, d.total, d.status, p.name AS party FROM docs d LEFT JOIN parties p ON p.id = d.party_id
        WHERE d.org_id = ?1 AND d.type IN (${types.map((t) => `'${t}'`).join(',')})
          AND (${/\d/.test(q) ? 'd.number LIKE ?2 OR ' : ''}d.party_id IN (SELECT id FROM parties WHERE org_id = ?1 AND name LIKE ?2 LIMIT 3))
        ORDER BY d.id DESC LIMIT 6`).bind(c.org.id, like));
  }
  const res = await db.batch(st);
  keys.forEach((k, i) => { out[k] = res[i].results; });
  out.items = out.items.map((i) => ({ ...i, sale_price: R(i.sale_price) }));
  out.docs = out.docs.map((d) => ({ ...d, label: DOC_TYPES[d.type].label, total: R(d.total) }));
  return json(out);
});

router.add('GET', '/api/audit', async (c) => {
  requireCan(c.user, 'users');
  const { results } = await c.db.prepare(`SELECT a.at, a.action, a.detail, u.name AS user FROM audit a LEFT JOIN users u ON u.id = a.user_id
      WHERE a.org_id = ? ORDER BY a.id DESC LIMIT 300`).bind(c.org.id).all();
  return json({ rows: results });
});
router.add('GET', '/api/health', async (c) => json({ ok: true, db: !!c.env.DB, time: nowIso() }), { public: true });

/* ======================================================================= entry point */
/* Local testing only (QUERY_COUNT=1 in .dev.vars): counts D1 calls per request, as Cloudflare does for its
   limit of 50 per request on the free plan (a batch is one call), and reports it in the X-Query-Count header. */
function countingDb(db, counter) {
  const meta = (r) => { if (r && r.meta) { counter.read = (counter.read || 0) + (r.meta.rows_read || 0); counter.written = (counter.written || 0) + (r.meta.rows_written || 0); } return r; };
  const wrap = (st) => ({ __raw: st, bind: (...a) => wrap(st.bind(...a)),
    first: (col) => { counter.n++; return st.all().then((r) => { meta(r); const row = r.results[0] ?? null; return col && row ? row[col] : row; }); },
    all: () => { counter.n++; return st.all().then(meta); },
    run: () => { counter.n++; return st.run().then(meta); }, raw: (...a) => { counter.n++; return st.raw(...a); } });
  return { prepare: (sql) => wrap(db.prepare(sql)), batch: (list) => { counter.n++; return db.batch(list.map((x) => x.__raw || x)).then((rs) => { rs.forEach(meta); return rs; }); }, exec: (q) => db.exec(q) };
}

/* Which area a GET belongs to, for custom roles. A string is that area's view right and a list is any one of them.
   OPEN means every signed-in role may call it and the handler itself narrows what it returns (documents are checked by their
   side in docDetail). Anything not listed is refused for custom roles, so a new endpoint is closed until it is listed here. */
const OPEN = 'open';
const READ_AREAS = [
  [/^\/api\/(me|plan|search|security)\/?$/, OPEN],
  [/^\/api\/settings\/(print|fields)\/?$/, OPEN],
  [/^\/api\/org\/files\/[^/]+\/?$/, OPEN],
  [/^\/api\/(parties|accounts|warehouses)\/?$/, OPEN],
  [/^\/api\/reports\/(dashboard|pending)\/?$/, OPEN],
  [/^\/api\/docs\/\d+(\/(convert|einvoice|ewaybill|share))?\/?$/, OPEN],
  [/^\/api\/vaade\/(cash|check)\/?$/, OPEN],
  [/^\/api\/items(\/lookup)?\/?$/, ['items', 'sales', 'purchase']],
  [/^\/api\/rates\/?$/, 'sales'],
  [/^\/api\/(loyalty(\/\d+)?|settings\/loyalty)\/?$/, 'sales'],
  [/^\/api\/dine\/kitchen\/?$/, 'kitchen'],
  [/^\/api\/dine\/menu\/?$/, 'kitchen'],
  [/^\/api\/dine\/menu\/\d+\/sold-out\/?$/, 'kitchen'],
  [/^\/api\/dine\/menu\/\d+\/food\/?$/, 'items'],
  [/^\/api\/dine\/kots\/\d+\/status\/?$/, 'kitchen'],
  [/^\/api\/dine(\/|$)/, 'sales'],
  [/^\/api\/(dash\/widgets|dashboards)\/?$/, OPEN],
  [/^\/api\/settings\/shop\/?$/, ['sales', 'items', 'settings']],
  [/^\/api\/shop\/products\/?$/, ['sales', 'items', 'settings']],
  [/^\/api\/shop\/orders\/?$/, 'sales'],
  [/^\/api\/items\/\d+\/moves\/?$/, 'items'],
  [/^\/api\/reports\/(stock|stock-ageing|expiry)\/?$/, 'items'],
  [/^\/api\/items\/\d+\/lots\/?$/, ['items', 'sales', 'purchase']],
  [/^\/api\/bins(\/|$)/, 'items'],
  [/^\/api\/picklist\/?$/, 'items'],
  [/^\/api\/serials\/?$/, ['items', 'sales']],
  [/^\/api\/today\/?$/, OPEN],
  [/^\/api\/staff(\/|$)/, 'finance'],
  [/^\/api\/hooks\/?$/, 'settings'],
  [/^\/api\/items\/\d+\/bom\/?$/, 'items'],
  [/^\/api\/productions\/?$/, 'items'],
  [/^\/api\/channels\/stock\/?$/, 'items'],
  [/^\/api\/reports\//, 'reports'],
  [/^\/api\/gst\//, 'reports'],
  [/^\/api\/export\//, 'reports'],
  [/^\/api\/(payments|expenses|accounts\/\d+\/ledger)(\/|$)/, 'finance'],
  [/^\/api\/parties\/\d+\/(ledger|reminder)\/?$/, 'masters'],
  [/^\/api\/khata(\/|$)/, 'khata'],
  [/^\/api\/vaade(\/|$)/, 'khata'],         // coarse gate; rows are filtered per book in the handler
  [/^\/api\/gate(\/|$)/, ['purchase', 'gate']],
  [/^\/api\/receive\/?$/, 'purchase'],
  [/^\/api\/claims(\/\d+)?\/?$/, ['purchase', 'finance']],
  [/^\/api\/wa\/inbox(\/\d+)?\/?$/, ['sales', 'khata', 'finance']],
  [/^\/api\/(audit|users|roles|billing\/status|settings\/series)\/?$/, 'settings'],
];
const TWO_STEP_OPEN = /^\/api\/(me|me\/2fa\/(start|enable)|me\/logout-all|security)\/?$/;
function readArea(url) {
  const p = url.pathname;
  if (p === '/api/docs' || p === '/api/docs/') {
    const t = (url.searchParams.get('type') || '').toUpperCase();
    return Object.hasOwn(DOC_TYPES, t) ? DOC_TYPES[t].side : OPEN;      // without a type the handler lists only the sides the role may see
  }
  const hit = READ_AREAS.find(([re]) => re.test(p));
  return hit ? hit[1] : null;
}

/* the screens that ask every few seconds (tables, kitchen, the kitchen TV): the answer carries a short tag of its content,
   and when the screen sends the same tag back and nothing changed, the answer is an empty 304: no JSON to send or redraw */
const POLLED = /^\/api\/(dine|dine\/requests|dine\/kitchen|dine\/menu|public\/kitchen\/[0-9a-f]{24}(\/menu)?)\/?$/;
async function unchanged(request, res) {
  const body = await res.text();
  const tag = '"' + [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body)))].slice(0, 12).map((b) => b.toString(16).padStart(2, '0')).join('') + '"';
  const headers = new Headers(res.headers); headers.set('ETag', tag);
  if (request.headers.get('If-None-Match') === tag) { headers.delete('Content-Type'); return new Response(null, { status: 304, headers }); }
  return new Response(body, { status: 200, headers });
}
async function handleApi(request, env, counter) {
  const url = new URL(request.url);
  if (!env.DB) throw new HttpError(500, 'Database not connected: bind a D1 database as DB in wrangler.toml.');
  if (!migrated) { await migrate(env.DB); migrated = true; }
  if (counter) env = { ...env, DB: countingDb(env.DB, counter) };
  const m = router.match(request.method, url.pathname);
  if (!m) throw notFound('Unknown API route.');
  if (m.methodNotAllowed) throw new HttpError(405, 'Method not allowed.');
  if (request.method !== 'GET' && !m.route.opts.webhook) {
    // custom header + same origin: a page on another site cannot make these requests with your cookie
    if (request.headers.get('X-Requested-With') !== 'SmartTrader') throw forbidden('Missing request header.');
    const origin = request.headers.get('Origin');
    if (origin && origin !== url.origin) throw forbidden('Cross-site request blocked.');
  }
  const c = { db: env.DB, request, url, params: m.params, body: {} };
  Object.defineProperty(c, 'env', { value: env, enumerable: false, writable: true, configurable: true });   // env holds the secrets: a handler that serialises c must never be able to dump it
  if (m.route.opts.webhook) {       // a server calling us (DocBrisk Pay hub, Razorpay): signed raw body, no cookie, no custom header
    c.raw = await request.text();
    if (c.raw.length > 200000) throw new HttpError(413, 'Request too large.');
    try { c.body = JSON.parse(c.raw || '{}'); } catch (e) { if (!m.route.opts.rawOk) throw bad('Bad body.'); c.body = {}; }
  } else if (request.method !== 'GET') c.body = await readJson(request, m.route.opts.bodyMax);
  if (!m.route.opts.public) {
    const p = await sessionFromRequest(env, request);
    if (!p) throw new HttpError(401, 'Please sign in.');
    // user, business, whether this very session was logged out, and (only for writes) the posting accounts, in one D1 call
    const db = env.DB, write = request.method !== 'GET', st = [db.prepare(USER_SQL).bind(p.u), db.prepare(`SELECT * FROM orgs WHERE id = ?`).bind(p.o)];
    if (p.i) st.push(db.prepare(REVOKED_SQL).bind(String(p.i)));
    if (write) st.push(db.prepare(SYS_SQL).bind(p.o));
    const res = await db.batch(st);
    c.user = res[0].results[0];
    c.org = res[1].results[0];
    if (!sessionValid(c.user, p) || !c.org || (p.i && res[2].results.length)) throw new HttpError(401, 'Please sign in.');
    c.sys = write ? sysMap(res[res.length - 1].results) : null;
    if (seatBlocked(c.org, c.user)) throw seatError(c.org);
    // a business that asks everyone for two-step sign-in: until this user turns it on, only the screens to do that work
    if (c.org.require_2fa && !c.user.totp_on && !TWO_STEP_OPEN.test(url.pathname)) {
      throw new HttpError(403, 'Your business asks everyone to use two-step sign-in. Turn it on first: Settings → Security.', { code: 'need_2fa' });
    }
    notOwnerWhileClosing(c.org, c.user);
    if (limitedView(c.user) && request.method === 'GET') {
      const area = readArea(url);
      if (area === null) throw forbidden('Your role cannot see this. Ask the owner.');
      if (area !== OPEN && !(Array.isArray(area) ? area : [area]).some((a) => canView(c.user, a))) throw forbidden('Your role cannot see this. Ask the owner.');
    }
  }
  const key = request.method === 'POST' && c.user ? request.headers.get('Idempotency-Key') : null;
  if (key) return idempotent(c, key, () => m.route.handler(c));
  return m.route.handler(c);
}

/* A write sent again with the same Idempotency-Key (the app saved it while offline, or the answer was lost on the way)
   gets the first answer back instead of running twice. Only successes are kept: a refused request can be sent again. */
async function idempotent(c, key, run) {
  if (!/^[A-Za-z0-9-]{8,64}$/.test(key)) throw bad('Bad Idempotency-Key.');
  const db = c.db, org = c.org.id;
  const take = () => db.prepare(`INSERT INTO idem_keys (org_id, key, user_id, status, created_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT DO NOTHING`).bind(org, key, c.user.id, nowIso()).run();
  if (!(await take()).meta.changes) {
    const row = await db.prepare(`SELECT status, body, user_id, created_at FROM idem_keys WHERE org_id = ? AND key = ?`).bind(org, key).first();
    if (row && row.user_id !== c.user.id) throw bad('Bad Idempotency-Key.');
    if (row && row.status) return new Response(row.body, { status: row.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Idempotent-Replay': 'true' } });
    // a first attempt that died half-way (nothing was saved: every write is one atomic batch) is cleared after two minutes
    if (!row || Date.now() - Date.parse(row.created_at) < 120000 || !(await db.prepare(`DELETE FROM idem_keys WHERE org_id = ? AND key = ? AND status = 0`).bind(org, key).run()).meta.changes
      || !(await take()).meta.changes) throw new HttpError(409, 'This entry is still being saved. Try again in a moment.');
  }
  const drop = () => db.prepare(`DELETE FROM idem_keys WHERE org_id = ? AND key = ? AND status = 0`).bind(org, key).run();
  let res;
  try { res = await run(); } catch (e) { await drop(); throw e; }
  if (res.status >= 400) { await drop(); return res; }
  const text = await res.clone().text();
  await db.prepare(`UPDATE idem_keys SET status = ?, body = ? WHERE org_id = ? AND key = ?`).bind(res.status, text.length <= 200000 ? text : '{"ok":true}', org, key).run();
  return res;
}

/* /k/<token> (khata) and /i/<token> (invoice): the web app, with Open Graph tags so WhatsApp shows a banner card
   (title, amount, image) for the link. The page itself loads the data through the public API. */
const attr = (v) => String(v ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
async function sharePage(request, env, kind, token) {
  if (!migrated) { await migrate(env.DB); migrated = true; }
  const url = new URL(request.url);
  // the link carries the language the shop picked (?l=en / ?l=hi); no mark = Hinglish, as links always were
  const lang = cleanLang(url.searchParams.get('l')), T = PREVIEW[lang], sfx = '-' + (lang === 'hi' ? 'hi' : 'en');
  let title = 'SmartTrader ERP', desc = 'Billing, stock, GST, accounts and khata for Indian businesses.', image = `/og-invoice${sfx}.png`;
  if (kind === 'k') {
    const p = await env.DB.prepare(`SELECT p.id, p.name, o.name AS org, o.upi_id FROM parties p JOIN orgs o ON o.id = p.org_id WHERE p.khata_token = ?`).bind(token).first();
    if (p) {
      const b = (await env.DB.prepare(`SELECT COALESCE(SUM(CASE WHEN status = 'sent' THEN (CASE WHEN kind = 'gave' THEN amount ELSE -amount END) ELSE 0 END), 0) AS b FROM khata WHERE party_id = ?`).bind(p.id).first()).b;
      title = T.kh(p.name, p.org);
      desc = b > 0 ? T.khDue(inrW(b), !!p.upi_id) : b < 0 ? T.khAdv(inrW(-b)) : T.khClear;
      image = `/og-khata${sfx}.png`;
    }
  } else if (kind === 's') {
    const o = await env.DB.prepare(`SELECT id, name, city, shop FROM orgs WHERE shop_token = ?`).bind(token).first();
    if (o) { title = `${o.name}${o.city ? ', ' + o.city : ''}: rate list`; desc = 'Dekhiye rate, chuniye saaman, aur order WhatsApp par bhejiye.'; }
    // one product's link (?p=Kurti 101): its name and its photo in the preview
    const pk = String(url.searchParams.get('p') || '').slice(0, 120);
    if (o && pk && shopOf(o).on) {
      const ph = await env.DB.prepare(`SELECT v FROM shop_photos WHERE org_id = ? AND gkey = ?`).bind(o.id, pk).first();
      title = `${pk} · ${o.name}`; desc = 'Choose colour and size, and place your order.';
      if (ph) image = `/api/public/shop/${token}/photo/${encodeURIComponent(pk)}?v=${ph.v}`;
    }
  } else if (kind === 'kd') {
    title = 'Kitchen screen'; desc = 'KOTs for the kitchen.';
  } else if (kind === 'o') {
    const p = await env.DB.prepare(`SELECT o.name AS org FROM parties p JOIN orgs o ON o.id = p.org_id WHERE p.offers_token = ?`).bind(token).first();
    if (p) { title = `Offers from ${p.org}`; desc = lang === 'hi' ? 'ऑफ़र पाएँ या बंद करें, एक टैप में।' : 'Get or stop offers on WhatsApp in one tap.'; }
  } else if (kind === 't') {
    const t = await env.DB.prepare(`SELECT t.name, o.name AS org FROM dine_tables t JOIN orgs o ON o.id = t.org_id WHERE t.qr_token = ?`).bind(token).first();
    if (t) { title = `${t.org}: menu, table ${t.name}`; desc = 'Menu dekhiye, order bhejiye, aur staff ko bulaiye. Scan to order.'; }
  } else if (kind === 'c') {
    const f = await env.DB.prepare(`SELECT f.balance, o.name AS org FROM confirmations f JOIN orgs o ON o.id = f.org_id WHERE f.token = ?`).bind(token).first();
    if (f) { title = T.cf(f.org); desc = T.cfDesc(inrW(f.balance)); image = `/og-confirm${sfx}.png`; }
  } else {
    const d = await env.DB.prepare(`SELECT d.type, d.number, d.date, d.total, d.paid, o.name AS org FROM docs d JOIN orgs o ON o.id = d.org_id WHERE d.share_token = ? AND d.status != 'cancelled'`).bind(token).first();
    if (d && Object.hasOwn(DOC_TYPES, d.type)) {
      title = T.doc(phrases(lang).docLabel(d.type, DOC_TYPES[d.type].label), d.number, d.org);
      desc = T.docDesc(inrW(d.total), d.type === 'INV' ? (d.total - d.paid > 0 ? inrW(d.total - d.paid) : '') : null);
    }
  }
  const page = await env.ASSETS.fetch(new Request(url.origin + '/', request));
  let html = await page.text();
  const tags = `<title>${attr(title)}</title>
<meta name="description" content="${attr(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="SmartTrader ERP">
<meta property="og:title" content="${attr(title)}"><meta property="og:description" content="${attr(desc)}">
<meta property="og:url" content="${attr(url.origin + url.pathname + (lang === 'hi' ? '?l=hi' : ''))}">
<meta property="og:image" content="${attr(url.origin + image)}">${image.startsWith('/og-') ? '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">' : ''}
<meta name="twitter:card" content="summary_large_image"><meta name="robots" content="noindex">`;
  html = html.replace(/<title>[\s\S]*?<\/title>/, '').replace(/<meta (name|property)="(description|robots|og:[^"]*|twitter:[^"]*)"[^>]*>/g, '')
    .replace(/<link rel="canonical"[^>]*>/, '').replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '').replace('</head>', tags + '\n</head>');
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
}

/* the static files come from the ASSETS binding; headers are added to everything the Worker sends */
/* RFC 9116: where to report a security problem (renew Expires before it passes) */
const SECURITY_TXT = 'Contact: https://wa.me/919068446139\nContact: https://docbrisk.com/security\nExpires: 2027-10-01T00:00:00.000Z\n' +
  'Preferred-Languages: en, hi\nCanonical: https://erp.docbrisk.com/.well-known/security.txt\nPolicy: https://docbrisk.com/security\n';
/* the how-to videos under /help/: the static files answer a Range request with the whole file, and Safari (iPhone, iPad)
   plays a video only from 206 pieces, so the worker cuts the piece itself */
async function helpMedia(request, env, url) {
  const res = await env.ASSETS.fetch(new Request(url.origin + url.pathname));
  if (!res.ok) return res;
  const h = new Headers(res.headers);
  h.set('Accept-Ranges', 'bytes'); h.set('Cache-Control', 'public, max-age=86400');
  const m = /^bytes=(\d*)-(\d*)$/.exec((request.headers.get('Range') || '').trim());
  if (!m || (m[1] === '' && m[2] === '')) return new Response(request.method === 'HEAD' ? null : res.body, { status: 200, headers: h });
  const buf = new Uint8Array(await res.arrayBuffer()), size = buf.length;
  let a, b;
  if (m[1] === '') { a = Math.max(0, size - Number(m[2])); b = size - 1; }       // bytes=-N: the last N bytes
  else { a = Number(m[1]); b = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (a >= size || a > b) { h.set('Content-Range', `bytes */${size}`); h.delete('Content-Length'); return new Response(null, { status: 416, headers: h }); }
  h.set('Content-Range', `bytes ${a}-${b}/${size}`); h.set('Content-Length', String(b - a + 1));
  return new Response(request.method === 'HEAD' ? null : buf.subarray(a, b + 1), { status: 206, headers: h });
}
async function respond(request, env, url) {
  if (url.pathname === '/.well-known/security.txt') return new Response(SECURITY_TXT, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=86400' } });
  // the Android app (cloud-erp/android, a Trusted Web Activity) opens without an address bar once this lists its key:
  // ANDROID_CERT_SHA256 = the signing certificate fingerprint(s), comma-separated (the upload key and Play's app-signing key)
  if (url.pathname === '/.well-known/assetlinks.json') {
    const fps = String(env.ANDROID_CERT_SHA256 || '').split(/[\s,]+/).map((x) => x.trim().toUpperCase()).filter((x) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(x));
    const pkg = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(env.ANDROID_PACKAGE || '') ? env.ANDROID_PACKAGE : 'com.docbrisk.smarttrader';
    return new Response(JSON.stringify(fps.length ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: fps } }] : []),
      { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600', 'Access-Control-Allow-Origin': '*' } });
  }
  const share = url.pathname.match(/^\/(k|i|c|s|t|kd|o)\/([0-9a-f]{24})\/?$/);
  if (share && env.ASSETS) return sharePage(request, env, share[1], share[2]).catch(() => env.ASSETS.fetch(new Request(url.origin + '/', request)));
  if (url.pathname.startsWith('/help/') && env.ASSETS && (request.method === 'GET' || request.method === 'HEAD')) return helpMedia(request, env, url);
  if (!url.pathname.startsWith('/api/')) {
    return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
  }
  try {
    const counter = env.QUERY_COUNT === '1' ? { n: 0 } : null;
    let res = await handleApi(request, env, counter);
    if (request.method === 'GET' && res.status === 200 && POLLED.test(url.pathname)) res = await unchanged(request, res);
    if (counter) res.headers.set('X-Query-Count', String(counter.n));
    if (counter) res.headers.set('X-Rows', `${counter.read || 0}/${counter.written || 0}`);
    return res;
  } catch (e) {
    // Google sends the browser itself here: answer with the settings page, never with bare JSON. No session means the
    // owner was signed out on the way, or Google opened in another browser (an iPhone home-screen app does that).
    if (url.pathname === '/api/gdrive/callback') {
      if (!(e instanceof HttpError)) console.error(e && e.stack || e);
      return new Response(null, { status: 302, headers: { Location: '/#/settings?drive=' + (e instanceof HttpError && e.status === 401 ? 'signin' : 'fail'), 'Cache-Control': 'no-store' } });
    }
    if (e instanceof HttpError) return json({ error: e.message, ...(e.extra || {}) }, e.status);
    // a save stopped inside its own write because another one changed the same bill or stock at the same moment
    if (/NOT NULL constraint failed: once_guard\.k/.test(String(e && e.message)))
      return json({ error: 'This was already done a moment ago (a second tap, or someone else). Refresh the page to see it.' }, 409);
    if (/NOT NULL constraint failed: (docs\.total|stock\.qty)/.test(String(e && e.message)))
      return json({ error: 'Another entry was saved at the same moment and changed this bill or stock. Check it and save again.' }, 409);
    console.error(e && e.stack || e);          // logged for the owner; the caller only ever sees this fixed text
    return json({ error: 'Something went wrong on the server. Please try again.' }, 500);
  }
}
export default {
  /* Cron (wrangler.toml [triggers]): make the recurring invoices and bills that are due, and the Google Drive backups. */
  async scheduled(event, env, ctx) {
    ctx.waitUntil((async () => {
      if (!migrated) { await migrate(env.DB); migrated = true; }
      const r = await runDue(env);
      if (r.due) console.log('recurring', JSON.stringify(r));
      const g = await runDriveBackups(env);
      if (g.due) console.log('drive backups', JSON.stringify(g));
      await env.DB.prepare(`DELETE FROM idem_keys WHERE created_at < ?`).bind(new Date(Date.now() - 7 * 864e5).toISOString()).run();   // replay window: a week
      // WhatsApp chats are kept six months
      const half = new Date(Date.now() - 183 * 864e5).toISOString();
      await env.DB.batch([env.DB.prepare(`DELETE FROM wa_messages WHERE id IN (SELECT id FROM wa_messages WHERE at < ? LIMIT 2000)`).bind(half),
        env.DB.prepare(`DELETE FROM wa_contacts WHERE updated_at < ?`).bind(half)]);
      await env.DB.prepare(`DELETE FROM usage_daily WHERE day < ?`).bind(addDays(today(), -120)).run();
      const lm = await runLifeMails(env);
      if (lm.due) console.log('life mails', JSON.stringify(lm));
      const tm = await runTrialMails(env);
      if (tm.due) console.log('trial mails', tm.due);
      const w = await runAutoReminders(env);
      if (w.due) console.log('auto whatsapp', JSON.stringify(w));
      const ao = await runAutoOffers(env);
      if (ao.due) console.log('auto offers', JSON.stringify(ao));
      // sign-in history is kept 180 days; businesses whose 7 days to close are over are deleted
      await env.DB.prepare(`DELETE FROM logins WHERE id IN (SELECT id FROM logins WHERE at < ? LIMIT 5000)`).bind(new Date(Date.now() - 180 * 864e5).toISOString()).run();
      // demo shops end after a day; several go each hour so they never pile up
      const demos = (await env.DB.prepare(`SELECT id FROM orgs WHERE demo = 1 AND close_after != '' AND close_after <= ? LIMIT 25`).bind(new Date().toISOString()).all()).results;
      for (const d of demos) await purgeOrg(env.DB, d.id);
      const gone = await purgeClosed(env);
      if (gone.length) console.log('businesses closed', JSON.stringify(gone.map((x) => [x.org_id, x.done])));
    })());
  },
  async fetch(request, env, ctx) {
    if (ctx) REQ_CTX.set(request, ctx);
    const url = new URL(request.url);
    try { return secure(await respond(request, env, url), url.pathname.startsWith('/api/')); } catch (e) {
      console.error(e && e.stack || e);
      return secure(new Response('Something went wrong. Please try again.', { status: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' } }), true);
    }
  },
};
