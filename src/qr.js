import QRCode from 'qrcode/lib/core/qrcode.js';

export function qrSvg(url) {
  const { modules } = QRCode.create(url, { errorCorrectionLevel: 'M' });
  const quietZone = 4;
  const size = modules.size + 2 * quietZone;
  const rectangles = [];
  for (let row = 0; row < modules.size; row++) {
    let column = 0;
    while (column < modules.size) {
      if (!modules.get(row, column)) {
        column++;
        continue;
      }
      const start = column;
      while (column < modules.size && modules.get(row, column)) column++;
      rectangles.push(`<rect x="${start + quietZone}" y="${row + quietZone}" width="${column - start}" height="1"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}mm" height="${size}mm" viewBox="0 0 ${size} ${size}"><g fill="#000">${rectangles.join('')}</g></svg>`;
}
