/* The thermal printer's bytes (public/escpos.js), no server needed:  node test/escpos.mjs
   A receipt as an ESC/POS slip, a label as a TSPL bitmap (a 0 bit prints) and as an ESC/POS picture (a 1 bit prints). */
import { slipBytes, tsplImage, escposImage, kotBytes, connect, send } from '../public/escpos.js';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const txt = (b) => Array.from(b, (x) => (x >= 32 && x < 127) || x === 10 ? String.fromCharCode(x) : '.').join('');

const slip = slipBytes([{ t: 'Mehta Stores', c: 1, b: 1 }, { rule: 1 }, { t: 'Basmati Rice 5kg' }, { pair: ['  2 x ₹500.00  5%', '₹1,050.00'] }, { pair: ['TOTAL', '₹1,758.00'], b: 1 }], 32);
const s = txt(slip);
check('receipt starts by resetting the printer (ESC @)', slip[0] === 0x1b && slip[1] === 0x40);
check('an amount row puts the figure at the right edge of 32 letters', s.includes('TOTAL' + ' '.repeat(32 - 5 - 'Rs 1,758.00'.length) + 'Rs 1,758.00'), s);
check('the rupee sign becomes "Rs " (printers have no ₹)', s.includes('2 x Rs 500.00') && !/₹/.test(s));
// a line that is one letter too long for 32: the gap shrinks, nothing is cut ("5%" must not print as "5")
const tight = txt(slipBytes([{ pair: ['  4 x ₹2,150.00  5%', '₹9,030.00'] }], 32));
check('a tight amount row keeps "5%" whole on one line of 32', tight.includes('  4 x Rs 2,150.00 5% Rs 9,030.00\n'), JSON.stringify(tight));
// far too long: the label on its own line, the figure under it at the right edge, every letter kept
const wide = txt(slipBytes([{ pair: ['  10 x ₹12,345.00  18%', '₹1,45,671.00'] }], 32)).split('\n');
check('a long amount row goes on two lines, nothing cut', wide.some((x) => x.endsWith('  10 x Rs 12,345.00 18%')) && wide.includes(' '.repeat(32 - 'Rs 1,45,671.00'.length) + 'Rs 1,45,671.00'), JSON.stringify(wide));
// the printed letters only: ESC/GS commands here are 3 bytes (ESC a n, ESC E n, GS ! n); ESC @ is 2
const printed = (b) => { let o = ''; for (let i = 0; i < b.length; i++) { if (b[i] === 0x1b || b[i] === 0x1d) { i += b[i + 1] === 0x40 ? 1 : 2; continue; } o += String.fromCharCode(b[i]); } return o; };
const lines = printed(slipBytes([{ pair: ['  10 x ₹12,345.00  18%', '₹1,45,671.00'] }, { pair: ['  4 x ₹2,150.00  5%', '₹9,030.00'] }, { pair: ['TOTAL', '₹1,758.00'] }], 32)).split('\n');
check('no line of a slip is wider than the paper', lines.every((x) => x.length <= 32), JSON.stringify(lines));
check('the slip ends with a cut (GS V B 0)', slip[slip.length - 4] === 0x1d && slip[slip.length - 3] === 0x56);

// a 12 x 2 picture whose first dot is black
const img = { width: 12, height: 2, data: new Uint8ClampedArray(12 * 2 * 4).fill(255) };
img.data[0] = img.data[1] = img.data[2] = 0;
const t = tsplImage(img, 102, 152), ts = txt(t);
check('TSPL label: size, gap and a 2-byte-wide bitmap', ts.startsWith('SIZE 102 mm,152 mm\r\n'.replace(/\r/g, '.')) && ts.includes('GAP 2 mm,0 mm') && ts.includes('BITMAP 0,0,2,2,0,'), ts.slice(0, 80));
const at = ts.indexOf('BITMAP 0,0,2,2,0,') + 'BITMAP 0,0,2,2,0,'.length;
check('TSPL bitmap: the black dot is a 0 bit, everything else 1', t[at] === 0x7f && t[at + 1] === 0xff && t[at + 2] === 0xff && t[at + 3] === 0xff, [...t.slice(at, at + 4)].join(','));
check('TSPL label ends with PRINT 1,1', String.fromCharCode(...t.slice(-13)) === '\r\nPRINT 1,1\r\n', JSON.stringify(String.fromCharCode(...t.slice(-13))));
const e = escposImage({ width: 16, height: 2, data: (() => { const d = new Uint8ClampedArray(16 * 2 * 4).fill(255); d[0] = d[1] = d[2] = 0; return d; })() });
check('ESC/POS picture: GS v 0, 2 bytes wide, 2 rows, black dot = 1 bit', e[2] === 0x1d && e[3] === 0x76 && e[4] === 0x30 && e[6] === 2 && e[8] === 2 && e[10] === 0x80 && e[11] === 0, [...e.slice(0, 12)].join(','));
const k = txt(kotBytes({ number: 12, table: 'T4', at: '2026-12-02T19:30:00', kind: 'new', lines: [{ qty: 2, name: 'Masala Dosa' }] }, 'Cafe'));
check('a KOT still prints as text through the shared slip builder', k.includes('KOT 12') && k.includes('2 x Masala Dosa'), k);
check('TSPL label: DIRECTION 0 by default; 1 when turned; a continuous roll has GAP 0', ts.includes('DIRECTION 0') && String.fromCharCode(...tsplImage(img, 100, 50, 0, true).slice(0, 60)).includes('GAP 0 mm,0 mm\r\nDIRECTION 1\r\n'), ts.slice(0, 90));
check('TSPL label at an own size (80 x 120 mm on a 3 inch printer)', String.fromCharCode(...tsplImage(img, 80, 120).slice(0, 40)).startsWith('SIZE 80 mm,120 mm\r\n'));
// padding: a 12-dot row is 2 bytes; dots 12-15 do not exist and must stay white (1) in TSPL
check('TSPL padding bits stay white', (t[at + 1] & 0x0f) === 0x0f);

// a Bluetooth printer that takes only 20 bytes a write: the bytes still all arrive, in order
const got = []; let calls = 0;
const ch = { properties: { write: true, writeWithoutResponse: true },
  writeValueWithoutResponse: async (b) => { calls++; if (b.length > 20) throw new Error('GATT write too long'); got.push(...b); }, writeValue: async () => { throw new Error('unused'); } };
Object.defineProperty(globalThis, 'navigator', { value: { bluetooth: { requestDevice: async () => ({ name: 'Tiny', addEventListener() {}, gatt: { connect: async () => ({ getPrimaryServices: async () => [{ getCharacteristics: async () => [ch] }] }) } }) } }, configurable: true });
await connect('bluetooth', 32);
const big = new Uint8Array(1000).map((_, i) => i % 251);
const ok = await send(big);
check('a printer that takes 20 bytes a write still gets every byte, in order', ok && got.length === 1000 && got.every((v, i) => v === i % 251), `ok=${ok} got=${got.length}`);
check('it falls back once and stays small (no retry storm)', calls <= 52, 'writes: ' + calls);

console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
