import test from 'node:test';
import assert from 'node:assert/strict';
import {listingNotice} from '../src/lib/listing-notice.mjs';
test('aviso respeita anúncios pausados, vendidos e em conferência',()=>{
 assert.match(listingNotice('paused'),/continua pausado/);
 assert.match(listingNotice('sold'),/continua marcado como vendido/);
 assert.match(listingNotice('pending'),/em verificação/);
 assert.match(listingNotice('pending'),/confirme seu e-mail e complete seu perfil/);
 assert.match(listingNotice('pending'),/entra sozinho/);
 assert.match(listingNotice('pending'),/análise da equipe/);
 assert.doesNotMatch(listingNotice('pending'),/já aparece/);
 assert.match(listingNotice('published'),/já aparece/);
 assert.doesNotMatch(listingNotice(undefined),/já aparece/);
});

