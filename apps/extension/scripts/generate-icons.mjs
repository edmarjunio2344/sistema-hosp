// Gera ícones PNG válidos (16x16, 48x48, 128x128) em Indigo Corporativo (#4f46e5) sem dependências externas
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function makeIconPng(size) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.alloc((size * 4 + 1) * size);
  const rCorner = Math.floor(size * 0.22);
  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < size; x++) {
      const idx = rowStart + 1 + x * 4;
      // Fundo arredondado Indigo #4f46e5 com detalhe branco central em formato de escudo/check
      const dx = Math.max(rCorner - x, 0, x - (size - 1 - rCorner));
      const dy = Math.max(rCorner - y, 0, y - (size - 1 - rCorner));
      const insideRounded = dx * dx + dy * dy <= rCorner * rCorner;

      if (!insideRounded) {
        raw[idx] = 0;
        raw[idx + 1] = 0;
        raw[idx + 2] = 0;
        raw[idx + 3] = 0;
      } else {
        const nx = x / size;
        const ny = y / size;
        const isMark =
          (nx >= 0.24 && nx <= 0.76 && ny >= 0.28 && ny <= 0.37) ||
          (nx >= 0.24 && nx <= 0.76 && ny >= 0.46 && ny <= 0.55) ||
          (nx >= 0.24 && nx <= 0.56 && ny >= 0.64 && ny <= 0.73);
        if (isMark) {
          raw[idx] = 255;
          raw[idx + 1] = 255;
          raw[idx + 2] = 255;
          raw[idx + 3] = 255;
        } else {
          // Gradiente azul da logo Hospital de Olhos (#0095da -> #005a8d)
          const t = ny;
          raw[idx] = Math.round(0 + (1 - t) * 14);
          raw[idx + 1] = Math.round(90 + (1 - t) * 75);
          raw[idx + 2] = Math.round(141 + (1 - t) * 84);
          raw[idx + 3] = 255;
        }
      }
    }
  }

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const outDir = path.resolve(process.cwd(), 'public/icons');
fs.mkdirSync(outDir, { recursive: true });
for (const size of [16, 48, 128]) {
  fs.writeFileSync(path.join(outDir, `icon${size}.png`), makeIconPng(size));
}
console.log('Ícones PNG da extensão gerados em public/icons.');
