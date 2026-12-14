import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');

test('foto de capa nunca é cortada no card nem na página do anúncio',()=>{
 const css=read('src/styles/app.css');
 assert.match(css,/\.listing-image-photo,\.detail-media-photo\{[^}]*object-fit:contain/);
 assert.match(css,/\.listing-image-backdrop,\.detail-media-backdrop\{[^}]*object-fit:cover[^}]*blur/);
 assert.match(css,/\.photo-card-preview-photo\{[^}]*object-fit:contain/);
 assert.match(read('src/components/ListingCard.tsx'),/listing-image-backdrop/);
 assert.match(read('src/App.tsx'),/detail-media-backdrop/);
});
test('upload orienta margem e mostra prévia fiel ao card',()=>{
 const picker=read('src/components/PhotoAssistant.tsx');
 assert.match(picker,/mostra a foto inteira, sem cortar/);
 assert.match(picker,/photo-card-preview/);
 assert.match(picker,/Prévia de como a capa aparece no card do celular/);
});
