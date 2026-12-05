/* Thermal printer: KOTs, sales receipts and shipping labels straight to the printer, without the browser's print dialog
   (which shrinks a 4 x 6 label to fit the phone's idea of a page).
   Two kinds: a receipt printer (58 / 80 mm, ESC/POS: slips as text, or as a picture when they hold Hindi) and a label
   printer (4 inch, 203 dpi, TSPL: Xprinter, TVS LP46, TSC and most courier label printers; the label goes as a picture
   at its exact size).
   Bluetooth (most small kitchen printers; Chrome on Android, Windows, Mac) or USB (Chrome on a computer, or Android with OTG).
   Opt-in: until a printer is connected here, everything prints through the browser as before, and if the printer fails the
   slip falls back to the browser too, so a ticket is never lost.
   Bluetooth: Chrome must be asked again after the page is reloaded (one tap on "Connect"); USB is remembered by Chrome. */

const BT_SERVICES = ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2', '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  '0000ff00-0000-1000-8000-00805f9b34fb', '0000fee7-0000-1000-8000-00805f9b34fb'];
let link = null;          // { kind, name, write(bytes) }
const KEY = 'st:printer';
const pref = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { return null; } };
const savePref = (v) => { try { v ? localStorage.setItem(KEY, JSON.stringify(v)) : localStorage.removeItem(KEY); } catch (e) { /* storage off */ } };

export const supported = () => ({ bluetooth: !!(navigator.bluetooth && navigator.bluetooth.requestDevice), usb: !!(navigator.usb && navigator.usb.requestDevice) });
export const status = () => { const p = pref() || {}; return { connected: !!link, name: link ? link.name : '', kind: link ? link.kind : '', width: p.width || 32, lang: p.lang === 'tspl' ? 'tspl' : 'escpos', flip: !!p.flip, gap: p.gap === undefined ? 2 : p.gap, wanted: !!pref() }; };

async function btLink(device) {
  const server = await device.gatt.connect();
  for (const s of await server.getPrimaryServices()) {
    for (const ch of await s.getCharacteristics()) {
      if (!(ch.properties.write || ch.properties.writeWithoutResponse)) continue;
      const fast = ch.properties.writeWithoutResponse && ch.writeValueWithoutResponse;
      let size = 180;          // small chunks: cheap printers have tiny buffers; some take only 20 bytes a write
      return { kind: 'bluetooth', name: device.name || 'Bluetooth printer', write: async (bytes) => {
        for (let i = 0; i < bytes.length;) {
          const part = bytes.slice(i, i + size);
          try { if (fast) await ch.writeValueWithoutResponse(part); else await ch.writeValue(part); }
          catch (e) { if (size > 20) { size = 20; continue; } throw e; }      // the same bytes again, smaller
          i += part.length;
          if (fast) await new Promise((r) => setTimeout(r, size > 20 ? 15 : 4));
        }
      } };
    }
  }
  throw new Error('This Bluetooth device has no printer channel.');
}
async function usbLink(dev) {
  await dev.open();
  if (dev.configuration === null) await dev.selectConfiguration(1);
  for (const iface of dev.configuration.interfaces) {
    const alt = iface.alternates[0], out = alt.endpoints.find((e) => e.direction === 'out' && e.type === 'bulk');
    if (!out) continue;
    await dev.claimInterface(iface.interfaceNumber);
    return { kind: 'usb', name: dev.productName || 'USB printer', write: async (bytes) => { for (let i = 0; i < bytes.length; i += 4096) await dev.transferOut(out.endpointNumber, bytes.slice(i, i + 4096)); } };
  }
  throw new Error('This USB device has no printer channel.');
}

export async function connect(kind, width = 32, lang = 'escpos') {
  if (kind === 'bluetooth') {
    const d = await navigator.bluetooth.requestDevice({ acceptAllDevices: true, optionalServices: BT_SERVICES });
    link = await btLink(d);
    d.addEventListener('gattserverdisconnected', () => { link = null; });
  } else {
    const d = await navigator.usb.requestDevice({ filters: [] });      // every USB device: many cheap printers do not say they are printers
    link = await usbLink(d);
  }
  savePref({ kind, width, lang: lang === 'tspl' ? 'tspl' : 'escpos' });
  return status();
}
/* a USB printer allowed before comes back by itself after a reload */
export async function reconnect() {
  const p = pref();
  if (link || !p || p.kind !== 'usb' || !navigator.usb) return status();
  try { const [d] = await navigator.usb.getDevices(); if (d) link = await usbLink(d); } catch (e) { link = null; }
  return status();
}
export function forget() { link = null; savePref(null); }
export const setWidth = (w) => { const p = pref(); if (p) savePref({ ...p, width: w === 48 ? 48 : 32 }); };
export const setLang = (l) => { const p = pref(); if (p) savePref({ ...p, lang: l === 'tspl' ? 'tspl' : 'escpos' }); };
/* label printers: turn the print 180 degrees (it comes out upside down on some printers), and the gap between labels
   in mm (0 = a continuous roll) */
export const setLabel = (o) => { const p = pref(); if (p) savePref({ ...p, flip: !!o.flip, gap: [0, 2, 3].includes(+o.gap) ? +o.gap : 2 }); };

/* ---- the slip ---- */
const ESC = 0x1b, GS = 0x1d;
// thermal printers know plain letters only (slips with Hindi go as a picture, below); anything left becomes its nearest Latin form or '?'
const plain = (s) => String(s == null ? '' : s).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/₹/g, 'Rs ').replace(/[–—]/g, '-').replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
  .replace(/×/g, 'x').replace(/·/g, '-').replace(/[^\x20-\x7e\n]/g, '?');
function wrap(text, w) {
  const out = [];
  for (const para of plain(text).split('\n')) {
    let line = '';
    for (const word of para.split(' ')) {
      if ((line + ' ' + word).trim().length > w) { if (line) out.push(line); line = word.length > w ? word.slice(0, w) : word; } else line = (line + ' ' + word).trim();
    }
    out.push(line);
  }
  return out;
}
class Slip {
  constructor(w) { this.w = w; this.b = [ESC, 0x40]; }
  raw(...x) { this.b.push(...x); return this; }
  text(s) { for (const ch of plain(s)) this.b.push(ch.charCodeAt(0)); return this; }
  line(s = '') { return this.text(s).raw(0x0a); }
  align(a) { return this.raw(ESC, 0x61, a === 'center' ? 1 : a === 'right' ? 2 : 0); }
  bold(on) { return this.raw(ESC, 0x45, on ? 1 : 0); }
  big(on) { return this.raw(GS, 0x21, on ? 0x11 : 0); }
  rule() { return this.line('-'.repeat(this.w)); }
  /* an amount row: label left, figure right. Too long for one line → the inner gaps shrink to one space; still too long →
     the label goes on its own line(s) and the figure under it at the right edge. Nothing is cut off ("5%" stays "5%"). */
  pair(l, r) {
    l = plain(l); r = plain(r);
    const fits = (s) => s.length + 1 + r.length <= this.w;
    if (!fits(l)) l = l.replace(/(\S) {2,}/g, '$1 ');
    if (fits(l)) return this.line(l.padEnd(this.w - r.length - 1) + ' ' + r);
    const ind = /^ */.exec(l)[0].length;
    wrap(l.slice(ind), this.w - ind).forEach((t) => this.line(' '.repeat(ind) + t));
    return this.line(r.length >= this.w ? r : r.padStart(this.w));
  }
  end() { return new Uint8Array([...this.b, 0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00]); }
}
const hhmm = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

/* the KOT as lines with their style; printed as text, or as a picture when a dish is written in Hindi (or any script
   the printer has no letters for), so the cook reads it as typed */
function kotLines(k, shop) {
  const L = [{ t: shop, c: 1 }];
  if (k.kind === 'cancel') L.push({ t: '*** CANCEL ***', c: 1, b: 1, g: 1 });
  L.push({ t: `KOT ${k.number}`, c: 1, b: 1, g: 1 }, { t: `Table ${k.table}`, c: 1, b: 1, g: 1 },
    { t: `${String(k.at).slice(0, 10)} ${hhmm(k.at)}${k.user ? ' - ' + k.user : ''}`, c: 1 }, { rule: 1 });
  for (const l of k.lines) { L.push({ t: `${+l.qty} x ${l.name}`, b: 1, q: `${+l.qty} x `.length }); if (l.note) L.push({ t: '  > ' + l.note }); }
  L.push({ rule: 1 });
  return L;
}
const latinOnly = (L) => L.every((l) => !l.t || /^[\x20-\x7e₹×·–—‘’“”]*$/.test(l.t));
export const kotBytes = (k, shop) => slipBytes(kotLines(k, shop));
/* Any slip as lines: { t, c (centre), b (bold), g (big), q (hanging indent) }, { rule }, or { pair: [left, right], b }
   (an amount row: label on the left, figure on the right). Plain letters go as text; anything else as a picture. */
export function slipBytes(L, width) {
  const w = width || status().width;
  if (!latinOnly(L.map((l) => (l.pair ? { t: l.pair.join(' ') } : l))) && typeof document !== 'undefined') return rasterBytes(L, w);
  const s = new Slip(w);
  for (const l of L) {
    if (l.rule) { s.align('left').rule(); continue; }
    if (l.pair) { s.align('left').bold(!!l.b).pair(l.pair[0], l.pair[1]).bold(false); continue; }
    s.align(l.c ? 'center' : 'left').bold(!!l.b).big(!!l.g);
    const cw = l.g ? Math.floor(w / 2) : w, pad = l.q || 0;
    wrap(l.t.slice(pad), cw - pad).forEach((t, i) => s.line((i ? ' '.repeat(pad) : l.t.slice(0, pad)) + t));
    s.big(false).bold(false);
  }
  return s.end();
}
/* GS v 0: the slip drawn on a canvas (58 mm = 384 dots, 80 mm = 576), black and white, sent in bands */
function rasterBytes(L, w) {
  const W = w === 48 ? 576 : 384, cv = document.createElement('canvas'), g = cv.getContext('2d');
  const font = (l) => `${l.b ? 'bold ' : ''}${l.g ? 34 : 22}px "Noto Sans Devanagari", "Noto Sans", Arial, sans-serif`;
  const rows = [];
  for (const l of L) {
    if (l.rule) { rows.push({ rule: 1, h: 14 }); continue; }
    if (l.pair) {
      g.font = font(l);
      // a label and a figure that would run into each other: the label on its own row, the figure under it
      if (g.measureText(l.pair[0]).width + 12 + g.measureText(l.pair[1]).width > W - 8) rows.push({ ...l, t: l.pair[0], pair: undefined, h: 30 }, { ...l, pair: ['', l.pair[1]], h: 30 });
      else rows.push({ ...l, h: 30 });
      continue;
    }
    g.font = font(l);
    let line = '';
    for (const word of String(l.t).split(' ')) {
      const tryL = line ? line + ' ' + word : word;
      if (g.measureText(tryL).width > W - 8 && line) { rows.push({ ...l, t: line, h: l.g ? 42 : 30 }); line = '  ' + word; } else line = tryL;
    }
    rows.push({ ...l, t: line, h: l.g ? 42 : 30 });
  }
  const H = rows.reduce((a, r) => a + r.h, 0) + 8;
  cv.width = W; cv.height = H;
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.fillStyle = '#000'; g.textBaseline = 'top';
  let y = 4;
  for (const r of rows) {
    if (r.rule) { g.fillRect(0, y + 6, W, 2); y += r.h; continue; }
    if (r.pair) { g.font = font(r); g.textAlign = 'left'; g.fillText(r.pair[0], 4, y); g.textAlign = 'right'; g.fillText(r.pair[1], W - 4, y); y += r.h; continue; }
    g.font = font(r); g.textAlign = r.c ? 'center' : 'left';
    g.fillText(r.t, r.c ? W / 2 : 4, y); y += r.h;
  }
  const px = g.getImageData(0, 0, W, H).data, bw = W / 8, out = [ESC, 0x40];
  for (let y0 = 0; y0 < H; y0 += 96) {
    const h = Math.min(96, H - y0);
    out.push(GS, 0x76, 0x30, 0, bw & 255, bw >> 8, h & 255, h >> 8);
    for (let y1 = y0; y1 < y0 + h; y1++) for (let x = 0; x < bw; x++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) { const i = (y1 * W + x * 8 + bit) * 4; if (px[i] + px[i + 1] + px[i + 2] < 384) byte |= 0x80 >> bit; }
      out.push(byte);
    }
  }
  out.push(0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00);
  return new Uint8Array(out);
}

/* ---- pictures (a shipping label, or a slip drawn as it looks on screen) ----
   img: { width, height, data } as getImageData gives it; a dot is black when the pixel is darker than mid-grey. */
const dark = (d, i) => d[i + 3] > 127 && d[i] * 0.3 + d[i + 1] * 0.59 + d[i + 2] * 0.11 < 150;
/* ESC/POS GS v 0 in bands of 96 rows; the picture must already be the printer's width (384 or 576 dots) */
export function escposImage(img) {
  const W = img.width - (img.width % 8), bw = W / 8, out = [ESC, 0x40];
  for (let y0 = 0; y0 < img.height; y0 += 96) {
    const h = Math.min(96, img.height - y0);
    out.push(GS, 0x76, 0x30, 0, bw & 255, bw >> 8, h & 255, h >> 8);
    for (let y = y0; y < y0 + h; y++) for (let x = 0; x < bw; x++) {
      let byte = 0;
      for (let bit = 0; bit < 8; bit++) if (dark(img.data, (y * img.width + x * 8 + bit) * 4)) byte |= 0x80 >> bit;
      out.push(byte);
    }
  }
  out.push(0x0a, 0x0a, 0x0a, GS, 0x56, 0x42, 0x00);
  return new Uint8Array(out);
}
/* TSPL: one label of wmm x hmm with the picture at its top-left, 203 dpi (8 dots a mm). In a TSPL bitmap a 0 bit prints. */
export function tsplImage(img, wmm, hmm, gapmm = 2, flip = false) {
  const bw = Math.ceil(img.width / 8), enc = (s) => Array.from(s, (ch) => ch.charCodeAt(0));
  const out = enc(`SIZE ${wmm} mm,${hmm} mm\r\nGAP ${gapmm} mm,0 mm\r\nDIRECTION ${flip ? 1 : 0}\r\nCLS\r\nBITMAP 0,0,${bw},${img.height},0,`);
  for (let y = 0; y < img.height; y++) for (let x = 0; x < bw; x++) {
    let byte = 0xff;
    for (let bit = 0; bit < 8; bit++) { const px = x * 8 + bit; if (px < img.width && dark(img.data, (y * img.width + px) * 4)) byte &= ~(0x80 >> bit); }
    out.push(byte);
  }
  out.push(...enc('\r\nPRINT 1,1\r\n'));
  return new Uint8Array(out);
}
/* the dots a label (or slip) picture should be drawn at for the connected printer */
export function labelDots(wmm) { const st = status(); return st.lang === 'tspl' ? Math.round(wmm * 8) : (st.width === 48 ? 576 : 384); }
export const labelBytes = (img, wmm, hmm) => { const st = status(); return st.lang === 'tspl' ? tsplImage(img, wmm, hmm, st.gap, st.flip) : escposImage(img); };

/* sends the bytes; false means "print it through the browser instead" */
export async function send(bytes) {
  if (!link) await reconnect();
  if (!link) return false;
  try { await link.write(bytes); return true; } catch (e) { link = null; return false; }
}
export const test = (shop, label) => send(status().lang === 'tspl' ? testLabel(shop, label || [101.6, 152.4])
  : new Slip(status().width).align('center').bold(true).line(shop).bold(false).line('Printer connected').line(new Date().toLocaleString('en-IN')).rule().end());
/* a test label at the label's size: a border, the shop, and an arrow at the top, so a label printed upside down or
   cut across two labels is seen at once */
function testLabel(shop, [wmm, hmm]) {
  const W = Math.round(wmm * 8), H = Math.round(hmm * 8), cv = document.createElement('canvas'), g = cv.getContext('2d');
  cv.width = W - (W % 8); cv.height = H;
  g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, H); g.fillStyle = '#000'; g.strokeStyle = '#000'; g.lineWidth = 6;
  g.strokeRect(8, 8, cv.width - 16, H - 16);
  const s = Math.min(cv.width, H) / 10;
  g.beginPath(); g.moveTo(cv.width / 2, 24); g.lineTo(cv.width / 2 - s, 24 + s); g.lineTo(cv.width / 2 + s, 24 + s); g.closePath(); g.fill();
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `bold ${Math.round(s * 0.55)}px Arial, sans-serif`; g.fillText('TOP', cv.width / 2, 40 + s * 1.5);
  g.fillText(String(shop || 'SmartTrader').slice(0, 30), cv.width / 2, H / 2);
  g.font = `${Math.round(s * 0.4)}px Arial, sans-serif`; g.fillText('Test label: the arrow should point to the top', cv.width / 2, H / 2 + s);
  const st = status();
  return tsplImage(g.getImageData(0, 0, cv.width, H), Math.round(wmm), Math.round(hmm), st.gap, st.flip);
}
