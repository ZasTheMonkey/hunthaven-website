const {test}=require('node:test'), assert=require('node:assert/strict'), fs=require('node:fs');
const html=fs.readFileSync('index.html','utf8');
test('production inventory is active-only and explicitly uses the production project',()=>{
 assert.match(html,/https:\/\/teohfzegpoxzimfsmviy\.supabase\.co/);
 assert.match(html,/\/rest\/v1\/listings\?select=/);
 assert.match(html,/status=eq.active/);
 assert.match(html,/const LISTINGS_DATA = \[\]/);
 assert.match(html,/Properties are temporarily unavailable/);
 assert.match(html,/No active properties yet/);
});
test('public pages exclude sandbox endpoints and invented inventory',()=>{
 for(const f of fs.readdirSync('.').filter(f=>f.endsWith('.html')||f.startsWith('leasewild-')&&f.endsWith('.js'))){
  const source=fs.readFileSync(f,'utf8');
  assert.doesNotMatch(source,/leasewild-sandbox\.pages\.dev|kbkdfpmlyggfijkyjxoi|Palmetto Ridge Cabin|Lake Ashby Bass Pond|Tallahassee Quail Farm/,f);
 }
 for(const f of ['fishing.html','howitworks.html','pricing.html','listings.html'])assert.match(fs.readFileSync(f,'utf8'),/const LISTINGS = \[\]/,f);
});
