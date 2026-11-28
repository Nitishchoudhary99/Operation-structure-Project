/* WhatsApp offers: only customers who agreed get them, the customer's own "no" stands, one a week, every message can stop
   them.   node test/offers.mjs http://localhost:8787 */
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) { pass++; console.log('PASS  ' + name); } else { fail++; console.log('FAIL  ' + name + (info ? '  ' + info : '')); } };
const BASE = process.argv[2] || 'http://localhost:8787';
let ck = '';
const ip = '203.0.113.' + (10 + Math.floor(Math.random() * 200));
const rq = async (m, p, b) => {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'SmartTrader', Cookie: ck, 'CF-Connecting-IP': ip }, body: b ? JSON.stringify(b) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc && !ck) ck = sc.split(';')[0];
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const pub = async (m, p, b) => {
  const r = await fetch(BASE + p, { method: m, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'SmartTrader', 'CF-Connecting-IP': ip }, body: b ? JSON.stringify(b) : undefined });
  return { status: r.status, data: await r.json().catch(() => ({})) };
};
const n = Date.now();
await rq('POST', '/api/auth/signup', { business: 'Offer Test Sweets', name: 'Owner', email: `offers${n}@test.in`, password: 'Tenant-pass-1', state: 'Rajasthan' });
const A = (await rq('POST', '/api/parties', { name: 'Asha', phone: '9876500001', kind: 'customer' })).data;
const B = (await rq('POST', '/api/parties', { name: 'Bablu', phone: '9876500002', kind: 'customer' })).data;
const S = (await rq('POST', '/api/parties', { name: 'Supplier Co', phone: '9876500003', kind: 'supplier' })).data;
check('setup: two customers and a supplier', A.id && B.id && S.id);
const st = (await rq('GET', '/api/offers')).data;
check('nobody gets offers before they agree', st.agreed === 0 && st.not_asked === 2, JSON.stringify(st));
const o1 = (await rq('POST', '/api/offers', { title: 'Diwali sale: 10% off', body: 'On all sweets and dry fruits.', code: 'DIWALI10', valid_till: '2099-12-31' })).data;
check('an offer is made', !!o1.id, JSON.stringify(o1));
check('a last day already past is refused', (await rq('POST', '/api/offers', { title: 'x', body: 'y', valid_till: '2020-01-01' })).status === 400);
check('the queue is empty while nobody agreed', (await rq('GET', `/api/offers/${o1.id}/queue`)).data.rows.length === 0);
// ask Asha: the message carries her own yes/no link
const ask = (await rq('POST', `/api/parties/${A.id}/offers/ask`, {})).data;
const tokA = ((ask.text || '').match(/\/o\/([0-9a-f]{24})/) || [])[1];
check('asking sends her own yes/no link on WhatsApp', !!tokA && /api\.whatsapp\.com\/send\?phone=919876500001/.test(ask.whatsapp_url), JSON.stringify(ask).slice(0, 300));
check('her link shows the shop and that she was not asked yet', (await pub('GET', `/api/public/offers/${tokA}`)).data.offers_ok === 0);
check('she says yes on her own link', (await pub('POST', `/api/public/offers/${tokA}`, { ok: true })).data.offers_ok === 1);
// Bablu: the shop notes a yes in person, then he says no on his own link; the shop cannot switch it back
await rq('PUT', `/api/parties/${B.id}/offers`, { ok: true });
const tokB = ((await rq('GET', '/api/parties')).data.rows.find((p) => p.id === B.id) || {}).offers_token;
check('a yes in person is noted, and he gets his own link', !!tokB);
await pub('POST', `/api/public/offers/${tokB}`, { ok: false });
const over = await rq('PUT', `/api/parties/${B.id}/offers`, { ok: true });
check("the customer's own no stands: the shop cannot turn it back on", over.status === 400, JSON.stringify(over));
check('the supplier never gets offers', (await rq('PUT', `/api/parties/${S.id}/offers`, { ok: true })).status === 200
  && !(await rq('GET', `/api/offers/${o1.id}/queue`)).data.rows.some((r) => r.party_id === S.id));
const q1 = (await rq('GET', `/api/offers/${o1.id}/queue`)).data;
const rowA = q1.rows.find((r) => r.party_id === A.id);
check('the queue has only Asha', q1.rows.length === 1 && !!rowA, JSON.stringify(q1.rows.map((r) => r.name)));
check('her message: the offer, the code, the last day and her stop link', rowA && /Diwali sale: 10% off/.test(rowA.text) && /DIWALI10/.test(rowA.text) && /31-12-2099/.test(rowA.text)
  && rowA.text.includes('/o/' + tokA), rowA && rowA.text);
check('a customer who did not agree cannot be marked sent', (await rq('POST', `/api/offers/${o1.id}/sent`, { party_id: B.id })).status === 400);
await rq('POST', `/api/offers/${o1.id}/sent`, { party_id: A.id });
check('once sent, she leaves the queue', (await rq('GET', `/api/offers/${o1.id}/queue`)).data.rows.length === 0);
const o2 = (await rq('POST', '/api/offers', { title: 'Combo offer', body: 'Two boxes for the price of one.' })).data;
const q2 = (await rq('GET', `/api/offers/${o2.id}/queue`)).data.rows;
check('one offer a week: the next one waits', q2.length === 1 && q2[0].wait_till && !q2[0].whatsapp_url, JSON.stringify(q2));
check('she can stop offers from her link any time', (await pub('POST', `/api/public/offers/${tokA}`, { ok: false })).data.offers_ok === -1
  && (await rq('GET', `/api/offers/${o2.id}/queue`)).data.rows.length === 0);
check('a made-up link is a 404', (await pub('GET', '/api/public/offers/' + '0'.repeat(24))).status === 404);
// automatic sending: without SmartTrader's WhatsApp Business number it is refused with the reason, and the screen says so
const ov = (await rq('GET', '/api/offers')).data;
check('the offers screen says why automatic sending is not available', ov.auto_ready === false && /WhatsApp Business number/.test(ov.auto_why), JSON.stringify([ov.auto_ready, ov.auto_why]));
const au = await rq('POST', '/api/offers', { title: 'Auto', body: 'x', auto: true });
check('an automatic offer is refused with the reason, nothing half-made', au.status === 400 && /WhatsApp Business number/.test(au.data.error || ''), JSON.stringify(au));
check('a one-tap offer for customers who have not bought for 30 days is kept', (await rq('POST', '/api/offers', { title: 'Come back', body: '10% off', audience: 'lapsed30' })).status === 201);
const page = await fetch(BASE + '/o/' + tokA);
check('the /o/ link opens the app with a preview naming the shop', page.status === 200 && /Offers from Offer Test Sweets/.test(await page.text()));
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
