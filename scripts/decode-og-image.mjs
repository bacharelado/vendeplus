// Gera public/og-image.png (1200x630, verde) a partir da fonte base64.
// Motivo: o conector GitHub usado pela equipe so grava arquivos de texto;
// o PNG binario e materializado no build (prebuild), antes do Vite copiar public/.
import {readFile, writeFile} from 'node:fs/promises';
const b64 = await readFile(new URL('../public/og-image.b64.txt', import.meta.url), 'utf8');
const png = Buffer.from(b64.replace(/\s/g, ''), 'base64');
if (png.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('og-image.b64.txt nao decodifica para PNG');
await writeFile(new URL('../public/og-image.png', import.meta.url), png);
console.log(`og-image.png gerado (${png.length} bytes)`);
