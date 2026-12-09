const assert = require('node:assert/strict');
const QRCode = require('qrcode');
const jsQR = require('jsqr');

// Same matrix generator react-native-qrcode-svg uses. Rasterise it and decode it back with an independent decoder.
function roundTrip(text) {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules; const scale = 6; const quiet = 4; const dim = (size + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(dim * dim * 4).fill(255);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (data[y * size + x]) {
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) { const i = (((y + quiet) * scale + dy) * dim + (x + quiet) * scale + dx) * 4; pixels[i] = pixels[i + 1] = pixels[i + 2] = 0; }
  }
  return jsQR(pixels, dim, dim)?.data;
}
const invoice = `fibt1000000001pnxq${'q8k3z9y7x5w2v4u6t1s0r'.repeat(14)}`;
for (const text of [invoice, 'fibt1p', invoice.toUpperCase()]) assert.equal(roundTrip(text), text);
console.log('QR round-trip assertions passed (invoice length', invoice.length, ')');
