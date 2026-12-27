const test = require('node:test');
const assert = require('node:assert');
const { DatabaseSync } = require('node:sqlite');
const fs = require('node:fs');
const path = require('node:path');
const load = f => import(`../worker/${f}.mjs`);

// محاكاة D1 فوق SQLite
function fakeD1() {
  const db = new DatabaseSync(':memory:');
  db.exec(fs.readFileSync(path.join(__dirname, '../worker/schema.sql'), 'utf8'));
  const wrap = (sql, args = []) => {
    const p = /\?\d/.test(sql) ? [Object.fromEntries(args.map((v, i) => [`?${i + 1}`, v]))] : args;
    const s = db.prepare(sql);
    return { bind: (...a) => wrap(sql, a), run: async () => s.run(...p), all: async () => ({ results: s.all(...p) }), first: async () => s.get(...p) || null };
  };
  return { prepare: sql => wrap(sql), rows: () => db.prepare('SELECT * FROM subs').all() };
}

// مرجع: ردود api.aladhan.com method=4 (الفجر، الظهر، العصر، المغرب، العشاء)
const REF = [
  [24.7136, 46.6753, '2026-12-26', 3, '05:12 11:54 14:52 17:12 18:42'],
  [24.7136, 46.6753, '2026-06-21', 3, '03:33 11:55 15:16 18:45 20:15'],
  [24.7136, 46.6753, '2026-02-20', 3, '05:05 12:07 15:23 17:51 19:51'], // رمضان
  [21.4225, 39.8262, '2026-12-26', 3, '05:34 12:21 15:25 17:46 19:16'],
  [21.4225, 39.8262, '2026-06-21', 3, '04:11 12:22 15:42 19:06 20:36'],
  [21.4225, 39.8262, '2026-02-20', 3, '05:31 12:34 15:52 18:21 20:21'],
  [51.51, -0.13, '2026-12-26', 0, '05:58 12:01 13:40 15:57 17:27'],
  [51.51, -0.13, '2026-06-21', 1, '02:27 13:02 17:25 21:22 22:52'],
];
test('أوقات الخادم تطابق ما يعرضه التطبيق (فرق دقيقة على الأكثر)', async () => {
  const { prayerTimes } = await load('times');
  for (const [lat, lon, date, tz, want] of REF) {
    const day = Date.parse(date + 'T00:00Z'), t = prayerTimes(day, lat, lon);
    want.split(' ').forEach((w, i) => {
      const [h, m] = w.split(':').map(Number), k = Object.keys(t)[i];
      const diff = t[k] + tz * 60 - day / 60000 - (h * 60 + m);
      assert.ok(Math.abs(diff) <= 1, `${date} ${lat} ${k}: ${diff}`);
    });
  }
});

test('يوم كامل: الأوقات والأذكار والورد بترتيبها', async () => {
  const { nextEvent, message, PREFS } = await load('times');
  const run = (from, prefs, n) => { const out = []; let at = Date.parse(from) / 60000; while (n--) { const e = nextEvent(at, 24.71, 46.68, prefs); assert.ok(message(e.kind).title); out.push(e.kind); at = e.at; } return out; };
  assert.deepEqual(run('2026-12-26T00:00Z', PREFS, 9), ['fajr', 'morning', 'dhuhr', 'asr', 'evening', 'maghrib', 'quran', 'isha', 'sleep']);
  assert.deepEqual(run('2026-12-24T21:30Z', ['prayer'], 5), ['fajr', 'jumuah', 'asr', 'maghrib', 'isha']); // الجمعة
  assert.deepEqual(run('2026-12-26T00:00Z', ['azkar'], 3), ['morning', 'evening', 'morning']);
});

test('التشفير يطابق مثال RFC 8291', async () => {
  const { encrypt, b64, unb64 } = await load('webpush');
  const pub = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8';
  const raw = unb64(pub), jwk = { kty: 'EC', crv: 'P-256', x: b64(raw.slice(1, 33)), y: b64(raw.slice(33)) };
  const alg = { name: 'ECDH', namedCurve: 'P-256' };
  const keys = {
    publicKey: await crypto.subtle.importKey('raw', raw, alg, true, []),
    privateKey: await crypto.subtle.importKey('jwk', { ...jwk, d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, alg, false, ['deriveBits']),
  };
  const out = await encrypt('When I grow up, I want to be a watermelon',
    'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg',
    { keys, salt: unb64('DGv6ra1nlYgDCS1FRnbzlw') });
  assert.equal(b64(out), 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN');
});

const SUB = (host = 'web.push.apple.com') => ({
  subscription: { endpoint: `https://${host}/abc`, keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } },
  lat: 24.7136, lon: 46.6753, prefs: ['prayer', 'azkar', 'x'],
});

test('يرفض عناوين ليست لخدمات الدفع', async () => {
  const { validate } = await load('index');
  assert.deepEqual(validate(SUB()).prefs, ['prayer', 'azkar']);
  for (const h of ['evil.com', 'web.push.apple.com.evil.com', 'xpush.apple.com', 'localhost', '10.0.0.1']) assert.equal(validate(SUB(h)), null, h);
  assert.equal(validate({ ...SUB(), lat: '24' }), null);
  assert.equal(validate({ ...SUB(), prefs: [] }), null);
  assert.equal(validate(null), null);
});

test('الدورة كاملة: اشتراك، إرسال بلا تكرار، وحذف الجهاز الملغى', async t => {
  const { handle, tick } = await load('index');
  const { b64 } = await load('webpush');
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const env = { DB: fakeD1(), VAPID_PUBLIC: b64(await crypto.subtle.exportKey('raw', kp.publicKey)), VAPID_PRIVATE: JSON.stringify(await crypto.subtle.exportKey('jwk', kp.privateKey)) };
  const post = (p, body, origin = 'https://athkari.org') => handle(new Request('https://athkari.org/api/push/' + p, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), env);
  const calls = []; let status = 201;
  t.mock.method(globalThis, 'fetch', async (u, o) => { calls.push([u, o]); return new Response(null, { status }); });

  assert.equal((await post('subscribe', SUB(), 'https://evil.com')).status, 403);
  assert.equal((await post('subscribe', SUB())).status, 200);
  assert.equal((await post('subscribe', SUB())).status, 200);
  assert.equal(env.DB.rows().length, 1);
  const at = env.DB.rows()[0].next_at;
  assert.equal((await tick(env, at - 1)).due, 0);
  assert.equal((await tick(env, at)).sent, 1);
  assert.equal((await tick(env, at)).due, 0);
  const h = calls[0][1].headers, [, jwt, k] = h.authorization.match(/^vapid t=(.+), k=(.+)$/);
  assert.equal(k, env.VAPID_PUBLIC);
  const [a, b, sig] = jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://web.push.apple.com');
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, kp.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${a}.${b}`)));

  assert.equal((await post('test', { endpoint: SUB().subscription.endpoint })).status, 200);
  assert.equal((await post('test', { endpoint: SUB().subscription.endpoint })).status, 429);
  assert.equal(calls.length, 2);
  const late = env.DB.rows()[0].next_at + 60; // تأخر ساعة: يُتجاوز ولا يُرسل
  await tick(env, late); assert.equal(calls.length, 2);
  status = 410;
  assert.equal((await tick(env, env.DB.rows()[0].next_at)).gone, 1);
  assert.equal(env.DB.rows().length, 0);
});
