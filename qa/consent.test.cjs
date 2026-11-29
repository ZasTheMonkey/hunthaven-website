const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.join(__dirname, '..');
const source = fs.readFileSync(path.join(root, 'leasewild-consent.js'), 'utf8');
function boot(choice, blocked = false) {
  const data = new Map([['sb-test-auth-token', 'keep-session'], ['lw-theme', 'dark']]);
  if (choice !== undefined) data.set('lw-cookie-consent', typeof choice === 'string' ? choice : JSON.stringify(choice));
  const listeners = {};
  const context = { Date, JSON, Object, Number, CustomEvent: class {},
    localStorage: { getItem(k) { if (blocked) throw Error('blocked'); return data.get(k) ?? null; }, removeItem(k) { if (blocked) throw Error('blocked'); data.delete(k); } },
    document: { readyState: 'loading', documentElement: { setAttribute() {} }, addEventListener(name, fn) { listeners[name] = fn; } },
    window: { addEventListener() {}, dispatchEvent() {} }
  };
  vm.runInNewContext(source, context);
  return { api: context.window.LeaseWildConsent, data };
}
test('first visit denies optional storage, removes old theme, preserves authentication', () => {
  const { api, data } = boot();
  assert.equal(api.allows('preferences'), false);
  assert.equal(api.allows('necessary'), true);
  assert.equal(api.allows('analytics'), false);
  assert.equal(data.has('lw-theme'), false);
  assert.equal(data.get('sb-test-auth-token'), 'keep-session');
});
test('valid explicit preference consent is honored without granting analytics', () => {
  const { api, data } = boot({ version: 1, preferences: true, updatedAt: Date.now() });
  assert.equal(api.allows('preferences'), true);
  assert.equal(api.allows('analytics'), false);
  assert.equal(data.get('lw-theme'), 'dark');
  const copy = api.getChoice(); copy.preferences = false;
  assert.equal(api.allows('preferences'), true);
});
test('rejected, malformed, expired, future and old-version choices fail closed', () => {
  for (const record of ['invalid', null, {version: 1, preferences: false, updatedAt: Date.now()},
    {version: 1, preferences: true, updatedAt: Date.now() - 181*86400000},
    {version: 1, preferences: true, updatedAt: Date.now() + 86400000},
    {version: 0, preferences: true, updatedAt: Date.now()},
    {version: 1, preferences: 'true', updatedAt: Date.now()}]) {
    assert.equal(boot(record).api.allows('preferences'), false);
  }
});
test('blocked browser storage leaves core API usable and optional consent off', () => {
  const { api } = boot(undefined, true);
  assert.equal(api.allows('preferences'), false);
  assert.equal(api.allows('necessary'), true);
});
test('every HTML entry loads the consent gate before other scripts', () => {
  for (const file of fs.readdirSync(root).filter(name => name.endsWith('.html'))) {
    const html = fs.readFileSync(path.join(root, file), 'utf8');
    assert.match(html, /leasewild-consent\.css/);
    assert.equal((html.match(/src="\/leasewild-consent\.js"/g) || []).length, 1, file);
    assert.match(html.match(/<script\b[^>]*>/i)[0], /leasewild-consent\.js/, file);
  }
});
