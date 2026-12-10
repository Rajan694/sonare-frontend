// Wraps a PNG (up to 256 x 256) in a one-image .ico for the Windows setup and its shortcuts.
// Windows Vista and later read PNG data inside an .ico as it is.
//   node png-to-ico.mjs <in.png> <out.ico>
import { readFileSync, writeFileSync } from 'node:fs';

const [input, output] = process.argv.slice(2);
if (!input || !output) {
  console.error('Usage: node png-to-ico.mjs <in.png> <out.ico>');
  process.exit(1);
}
const png = readFileSync(input);
if (png.readUInt32BE(0) !== 0x89504e47) throw new Error(`${input} is not a PNG`);
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
if (width > 256 || height > 256) throw new Error(`${input} is ${width}x${height}; an icon is at most 256x256`);

const header = Buffer.alloc(6 + 16);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // one image
header.writeUInt8(width % 256, 6); // 0 means 256
header.writeUInt8(height % 256, 7);
header.writeUInt8(0, 8); // no palette
header.writeUInt8(0, 9);
header.writeUInt16LE(1, 10); // colour planes
header.writeUInt16LE(32, 12); // bits per pixel
header.writeUInt32LE(png.length, 14);
header.writeUInt32LE(header.length, 18); // the PNG follows the header
writeFileSync(output, Buffer.concat([header, png]));
