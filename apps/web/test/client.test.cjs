const { test } = require('node:test');
const assert = require('node:assert/strict');
require('ts-node').register({
  transpileOnly: true, skipProject: true,
  compilerOptions: { module: 'CommonJS', target: 'ES2022' },
});
const { DICT } = require('../src/lib/i18n.ts');
const { isNewEvent } = require('../src/lib/socket.ts');
const { apiFetch, setTokens, clearTokens, getAccessToken } = require('../src/lib/api.ts');

test('English and Hindi navigation keys match', () => {
  assert.deepEqual(Object.keys(DICT.en).sort(), Object.keys(DICT.hi).sort());
  for (const text of Object.values(DICT.hi)) assert.ok(text.trim());
});

test('duplicate socket events are ignored within the replay window', () => {
  assert.equal(isNewEvent('first'), true);
  assert.equal(isNewEvent('first'), false);
  for (let i = 0; i < 500; i++) isNewEvent(String(i));
  assert.equal(isNewEvent('first'), true);
});

test('API requests use the current account and clear credentials on sign-out', async t => {
  const store = new Map();
  global.window = { localStorage: {
    setItem: (k,v) => store.set(k,v), getItem: k => store.get(k) ?? null, removeItem: k => store.delete(k),
  } };
  t.after(() => { delete global.window; });
  t.mock.method(global, 'fetch', async (_, init) => Response.json(init.headers));
  setTokens('demo','refresh');
  assert.equal((await apiFetch('/auth/me')).Authorization, 'Bearer demo');
  clearTokens();
  assert.equal(getAccessToken(), null);
  assert.equal(store.size, 0);
  assert.equal((await apiFetch('/public/queue')).Authorization, undefined);
});

test('validation errors preserve status and field messages', async t => {
  t.mock.method(global, 'fetch', async () => Response.json({ message: ['one','two'] }, {status:400}));
  await assert.rejects(apiFetch('/test'), { status:400, message:'one, two' });
});
