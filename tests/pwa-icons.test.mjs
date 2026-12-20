import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PNG} from 'pngjs';

const read=path=>readFileSync(new URL('../'+path,import.meta.url));

test('PWA publica PNG 192/512, ícones maskable e apple-touch-icon',()=>{
 const manifest=JSON.parse(readFileSync(new URL('../public/manifest.webmanifest',import.meta.url),'utf8'));
 const pairs=[['icon-192.png','192x192','any'],['icon-512.png','512x512','any'],['icon-192-maskable.png','192x192','maskable'],['icon-512-maskable.png','512x512','maskable']];
 for(const [file,size,purpose] of pairs){
  const item=manifest.icons.find(icon=>icon.src==='/icons/'+file);
  assert.ok(item,file);assert.equal(item.sizes,size);assert.equal(item.type,'image/png');assert.equal(item.purpose,purpose);
  const png=PNG.sync.read(read('public/icons/'+file));assert.equal(png.width,Number(size.split('x')[0]));assert.equal(png.height,Number(size.split('x')[1]));
 }
 const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
 assert.match(html,/rel="apple-touch-icon" sizes="180x180" href="\/icons\/apple-touch-icon\.png"/);
 const apple=PNG.sync.read(read('public/icons/apple-touch-icon.png'));assert.equal(apple.width,180);assert.equal(apple.height,180);
});
