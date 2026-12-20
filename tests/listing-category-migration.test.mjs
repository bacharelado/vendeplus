import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {applyMigrations,readMigrations} from '../scripts/d1-migrations.mjs';
import {d1Query} from './helpers/d1-rest.mjs';

test('category migration keeps listing foreign keys enabled and preserves child rows',async()=>{
 const sqlite=new DatabaseSync(':memory:');
 const directory=new URL('../migrations/',import.meta.url);
 const names=readdirSync(directory).filter(name=>name.endsWith('.sql')&&name!=='0012_listing_categories.sql').sort();
 for(const name of names)sqlite.exec(readFileSync(new URL(name,directory),'utf8'));
 sqlite.exec(`
  INSERT INTO marketplace_sellers(id,display_name) VALUES('seller-1','Seller Test');
  INSERT INTO marketplace_accounts(id,email,password_hash,neighborhood) VALUES('seller-1','seller@example.invalid','test-hash','Poranga II');
  INSERT INTO marketplace_listings(id,seller_id,title,description,price_cents,category,condition,fulfillment,status)
   VALUES(1,'seller-1','Produto para teste','Descrição longa o bastante para teste',1000,'Casa','Usado','Retirada','published');
  INSERT INTO marketplace_listing_details(listing_id,neighborhood,request_id,seller_id) VALUES(1,'Poranga II','request-1','seller-1');
  INSERT INTO marketplace_listing_events(listing_id,seller_id,event) VALUES(1,'seller-1','published');
  INSERT INTO marketplace_reports(listing_id,reporter_hash,reason) VALUES(1,'reporter-hash','spam');
  INSERT INTO marketplace_moderation_log(admin_id,listing_id,action) VALUES('seller-1',1,'published');
  CREATE TABLE marketplace_listings__new(id INTEGER PRIMARY KEY);
 `);
 await applyMigrations(d1Query(sqlite),await readMigrations());
 assert.equal(sqlite.prepare('PRAGMA foreign_keys').get().foreign_keys,1);
 assert.deepEqual(sqlite.prepare('PRAGMA foreign_key_check').all(),[]);
 for(const table of ['marketplace_listing_details','marketplace_listing_events','marketplace_reports','marketplace_moderation_log'])
  assert.equal(sqlite.prepare(`SELECT count(*) AS count FROM ${table} WHERE listing_id=1`).get().count,1,table);
 assert(sqlite.prepare('PRAGMA table_info(marketplace_listings)').all().some(column=>column.name==='category_label'));
 assert.equal(sqlite.prepare("SELECT count(*) AS count FROM sqlite_master WHERE name='marketplace_listings__new'").get().count,0);
});
