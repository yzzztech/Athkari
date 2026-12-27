/* أذكاري — خادم التنبيهات (Cloudflare Worker: athkari-push)
   cron كل دقيقة يرسل ما حان وقته، والمسارات تحت athkari.org/api/push/ */
import { nextEvent, message, PREFS } from './times.mjs';
import { encrypt, vapid, unb64 } from './webpush.mjs';

const BATCH = 40;        // دون حد الخطة المجانية (50 طلباً خارجياً لكل تشغيل)
const LATE = 20;         // تنبيه تأخر أكثر من هذا (دقائق) لا قيمة له
const ORIGIN = 'https://athkari.org';
// خدمات الدفع المعروفة فقط: العنوان يأتي من العميل ولا نرسل طلبات إلى أي مكان يختاره
const PUSH_HOSTS = /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/;

const nowMin = () => Math.floor(Date.now() / 60000);
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

async function send(env, sub, kind, cache = new Map()) {
  const url = new URL(sub.endpoint);
  if (!cache.has(url.origin)) cache.set(url.origin, vapid(url.origin, JSON.parse(env.VAPID_PRIVATE), env.VAPID_PUBLIC));
  const msg = message(kind);
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      authorization: await cache.get(url.origin),
      'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream',
      ttl: String(LATE * 60), urgency: 'high', topic: msg.tag,
    },
    body: await encrypt(JSON.stringify(msg), sub.p256dh, sub.auth),
  });
  await res.body?.cancel();
  return res.status;
}

export function validate(b) {
  try {
    const { endpoint, keys } = b.subscription;
    const url = new URL(endpoint);
    if (url.protocol !== 'https:' || url.port || !PUSH_HOSTS.test(url.hostname) || endpoint.length > 1024) return null;
    const pub = unb64(keys.p256dh);
    if (pub.length !== 65 || pub[0] !== 4 || unb64(keys.auth).length !== 16) return null;
    if (typeof b.lat !== 'number' || typeof b.lon !== 'number' || !(Math.abs(b.lat) <= 90) || !(Math.abs(b.lon) <= 180)) return null;
    const prefs = PREFS.filter(p => b.prefs.includes(p));
    if (!prefs.length) return null;
    return { endpoint, p256dh: keys.p256dh, auth: keys.auth, lat: +b.lat.toFixed(2), lon: +b.lon.toFixed(2), prefs };
  } catch (e) { return null; }
}

export async function handle(req, env) {
  const path = new URL(req.url).pathname.replace(/^\/api\/push\//, '');
  if (req.method === 'GET' && path === 'key') return json({ key: env.VAPID_PUBLIC });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  if (req.headers.get('origin') !== ORIGIN) return json({ error: 'origin' }, 403);
  const text = await req.text();
  if (text.length > 4096) return json({ error: 'size' }, 413);
  let body;
  try { body = JSON.parse(text); } catch (e) { return json({ error: 'json' }, 400); }

  if (path === 'subscribe') {
    const s = validate(body);
    if (!s) return json({ error: 'invalid' }, 400);
    const next = nextEvent(nowMin(), s.lat, s.lon, s.prefs);
    if (!next) return json({ error: 'location' }, 422);
    await env.DB.prepare(`INSERT INTO subs (endpoint, p256dh, auth, lat, lon, prefs, next_at, next_kind, seen_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
      ON CONFLICT(endpoint) DO UPDATE SET p256dh = ?2, auth = ?3, lat = ?4, lon = ?5, prefs = ?6, next_at = ?7, next_kind = ?8, seen_at = ?9`)
      .bind(s.endpoint, s.p256dh, s.auth, s.lat, s.lon, s.prefs.join(','), next.at, next.kind, nowMin()).run();
    return json({ ok: true, next });
  }
  const endpoint = typeof body.endpoint === 'string' ? body.endpoint : '';
  if (path === 'unsubscribe') {
    await env.DB.prepare('DELETE FROM subs WHERE endpoint = ?').bind(endpoint).run();
    return json({ ok: true });
  }
  if (path === 'test') { // مرة في الدقيقة لكل جهاز مشترك
    const sub = await env.DB.prepare('UPDATE subs SET test_at = ?2 WHERE endpoint = ?1 AND test_at < ?2 RETURNING *').bind(endpoint, nowMin()).first();
    if (!sub) return json({ error: 'wait' }, 429);
    const status = await send(env, sub, 'test');
    return json({ ok: status < 300, status }, status < 300 ? 200 : 502);
  }
  return json({ error: 'not found' }, 404);
}

export async function tick(env, now = nowMin()) {
  const { results } = await env.DB.prepare('SELECT * FROM subs WHERE next_at <= ? ORDER BY next_at LIMIT ?').bind(now, BATCH).all();
  if (!results.length) return { due: 0 };
  // نقدّم الموعد قبل الإرسال: فشلٌ في المنتصف يفوّت تنبيهاً ولا يكرره
  const moves = results.map(s => {
    const n = nextEvent(now, s.lat, s.lon, s.prefs.split(','));
    return { e: s.endpoint, at: n ? n.at : now + 1440, kind: n ? n.kind : '' };
  });
  await env.DB.prepare(`UPDATE subs SET next_at = j.value ->> 'at', next_kind = j.value ->> 'kind'
    FROM json_each(?) AS j WHERE subs.endpoint = j.value ->> 'e'`).bind(JSON.stringify(moves)).run();
  const cache = new Map();
  const due = results.filter(s => s.next_kind && now - s.next_at <= LATE);
  const sent = await Promise.allSettled(due.map(s => send(env, s, s.next_kind, cache)));
  const gone = due.filter((s, i) => sent[i].value === 404 || sent[i].value === 410).map(s => s.endpoint);
  if (gone.length) await env.DB.prepare('DELETE FROM subs WHERE endpoint IN (SELECT value FROM json_each(?))').bind(JSON.stringify(gone)).run();
  const failed = sent.filter(r => r.status === 'rejected' || r.value >= 300).map(r => r.value || String(r.reason));
  return { due: results.length, sent: due.length - failed.length, gone: gone.length, failed: failed.slice(0, 5) };
}

export default {
  fetch: handle,
  async scheduled(event, env) {
    const r = await tick(env, Math.floor(event.scheduledTime / 60000));
    if (r.due) console.log(JSON.stringify(r)); // أعداد فقط — لا عناوين ولا مواقع
  },
};
