/* The thermal printer's bytes (public/escpos.js), no server needed:  node test/escpos.mjs
   A receipt as an ESC/POS slip, a label as a TSPL bitmap (a 0 bit prints) and as an ESC/POS picture (a 1 bit prints). */
import { slipBytes, tsplImage, escposImage, kotBytes } from '../public/escpos.js';
let pass = 0, fail = 0;
const check = (name, cond, extra = '') => { if (cond) pass++; else fail++; console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`); };
const txt = (b) => Array.from(b, (x) => (x >= 32 && x < 127) || x === 10 ? String.fromCharCode(x) : '.').join('');

const slip = slipBytes([{ t: 'Mehta Stores', c: 1, b: 1 }, { rule: 1 }, { t: 'Basmati Rice 5kg' }, { pair: ['  2 x ₹500.00  5%', '₹1,050.00'] }, { pair: ['TOTAL', '₹1,758.00'], b: 1 }], 32);
const s = txt(slip);
check('receipt starts by resetting the printer (ESC @)', slip[0] === 0x1b && slip[1] === 0x40);
check('an amount row puts the figure at the right edge of 32 letters', s.includes('TOTAL' + ' '.repeat(32 - 5 - 'Rs 1,758.00'.length) + 'Rs 1,758.00'), s);
check('the rupee sign becomes "Rs " (printers have no ₹)', s.includes('2 x Rs 500.00') && !/₹/.test(s));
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
console.log(`\n${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
