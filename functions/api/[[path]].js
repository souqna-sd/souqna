// سوقنا API — Cloudflare Pages Functions + D1 (الصور المضغوطة تُحفظ في D1، وR2 اختياري لاحقاً)
export const CATEGORIES = ['cars','phones','realestate','furniture','electronics','clothes','jewelry','jobs','services','animals','other'];
export const CITIES = ['الخرطوم','أم درمان','بحري','بورتسودان','ود مدني','الأبيض','كسلا','القضارف','نيالا','الفاشر','عطبرة','دنقلا','سنار','كوستي','أخرى'];

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});
const err = (msg, status = 400) => json({ error: msg }, status);

export function normalizeWhatsapp(raw) {
  let d = String(raw || '').replace(/[^\d]/g, '');
  if (d.startsWith('00249')) d = d.slice(2);
  else if (d.startsWith('0')) d = '249' + d.slice(1);
  else if (d.length === 9) d = '249' + d;
  return d;
}
export function validWhatsapp(d) { return /^249\d{9}$/.test(d); }

function isAdmin(request, env) {
  const token = env.ADMIN_TOKEN;
  if (!token) return false;
  const given = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (given.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= given.charCodeAt(i) ^ token.charCodeAt(i);
  return diff === 0;
}

const PUBLIC_FIELDS = 'id,title,category,city,price,description,seller_name,whatsapp,image_url,images,is_demo,is_verified_seller,created_at,featured_until,seller_id';

// صور الإعلان: عمود images JSON (حتى 6)، والإعلانات القديمة بصورة واحدة ترجع [image_url]
function withImages(row) {
  if (!row) return row;
  let imgs = [];
  try { const v = Array.isArray(row.images) ? row.images : JSON.parse(row.images || '[]'); if (Array.isArray(v)) imgs = v.filter(u => typeof u === 'string' && u.startsWith('/api/images/')).slice(0, 6); } catch {}
  if (!imgs.length && row.image_url) imgs = [row.image_url];
  row.images = imgs;
  return row;
}
const withImagesAll = rows => rows.map(withImages);

// إشعار تلغرام لصاحب الموقع عند وصول إعلان أو بلاغ جديد.
// يحتاج سرّين في إعدادات Cloudflare: TELEGRAM_BOT_TOKEN و TELEGRAM_CHAT_ID.
// لو ما اتعيّنوا، الموقع بيشتغل عادي بدون إشعارات.
export async function notifyTelegram(env, text) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) return false;
  try {
    const r = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, disable_web_page_preview: true })
    });
    return r.ok;
  } catch { return false; }
}


// حسابات البائعين: اسم + واتساب + رقم سري، بدون إيميل أو SMS مدفوع.
async function ensureSchema(env){
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS sellers (id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT NOT NULL,whatsapp TEXT NOT NULL UNIQUE,pin_hash TEXT NOT NULL,salt TEXT NOT NULL,created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY,seller_id INTEGER NOT NULL,expires_at TEXT NOT NULL)").run();
  try{await env.DB.prepare('ALTER TABLE listings ADD COLUMN seller_id INTEGER').run()}catch{}
  try{await env.DB.prepare('ALTER TABLE listings ADD COLUMN images TEXT').run()}catch{}
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS visits (id INTEGER PRIMARY KEY AUTOINCREMENT,path TEXT NOT NULL,referrer TEXT NOT NULL DEFAULT '',user_agent TEXT NOT NULL DEFAULT '',created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
  // نقلة مرة واحدة (2026-12-16): القمصان والفضة كانت تحت «أخرى» قبل وجود قسميها
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)").run();
  const moved = await env.DB.prepare("SELECT name FROM migrations WHERE name='clothes-jewelry-2026-12-16'").first();
  if (!moved) {
    await env.DB.prepare("UPDATE listings SET category='clothes' WHERE id IN (17,18,19,20,21) AND category='other'").run();
    await env.DB.prepare("UPDATE listings SET category='jewelry' WHERE id IN (14,22) AND category='other'").run();
    await env.DB.prepare("INSERT INTO migrations (name) VALUES ('clothes-jewelry-2026-12-16')").run();
  }
}
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
async function sha(text){return hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))}
async function pinHash(pin,salt){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(pin),'PBKDF2',false,['deriveBits']);
  const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:new TextEncoder().encode(salt),iterations:60000,hash:'SHA-256'},key,256);
  return hex(bits);
}
async function makeSession(env,seller){
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare("INSERT INTO sessions (token_hash,seller_id,expires_at) VALUES (?,?,datetime('now','+90 days'))").bind(await sha(token),seller.id).run();
  return {token,seller:{id:seller.id,name:seller.name,whatsapp:seller.whatsapp}};
}
async function currentSeller(request,env){
  const token=(request.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
  if(!token||token.length<32)return null;
  await ensureSchema(env);
  return await env.DB.prepare("SELECT s.id,s.name,s.whatsapp FROM sessions x JOIN sellers s ON s.id=x.seller_id WHERE x.token_hash=? AND x.expires_at>datetime('now')").bind(await sha(token)).first();
}
async function auth(request,env,parts){
  await ensureSchema(env);
  if(request.method==='GET'&&parts[1]==='me'){
    const seller=await currentSeller(request,env);
    return seller?json({seller}):err('سجل دخولك أولاً',401);
  }
  let body;try{body=await request.json()}catch{return err('بيانات غير صحيحة')}
  const whatsapp=normalizeWhatsapp(body.whatsapp),pin=String(body.pin||'');
  if(!validWhatsapp(whatsapp))return err('رقم الواتساب غير صحيح، اكتبه بصيغة 09xxxxxxxx');
  if(!/^\d{4,8}$/.test(pin))return err('الرقم السري لازم يكون من 4 إلى 8 أرقام');
  if(parts[1]==='register'){
    const name=String(body.name||'').trim();
    if(name.length<2||name.length>60)return err('اكتب اسم المتجر أو البائع');
    const exists=await env.DB.prepare('SELECT id FROM sellers WHERE whatsapp=?').bind(whatsapp).first();
    if(exists)return err('الرقم ده عندو حساب، سجل دخولك',409);
    const salt=hex(crypto.getRandomValues(new Uint8Array(16)));
    const res=await env.DB.prepare('INSERT INTO sellers (name,whatsapp,pin_hash,salt) VALUES (?,?,?,?)').bind(name,whatsapp,await pinHash(pin,salt),salt).run();
    await env.DB.prepare('UPDATE listings SET seller_id=? WHERE whatsapp=? AND seller_id IS NULL AND (is_demo IS NULL OR is_demo=0)').bind(res.meta.last_row_id,whatsapp).run();
    return json(await makeSession(env,{id:res.meta.last_row_id,name,whatsapp}),201);
  }
  if(parts[1]==='login'){
    const seller=await env.DB.prepare('SELECT * FROM sellers WHERE whatsapp=?').bind(whatsapp).first();
    if(!seller||await pinHash(pin,seller.salt)!==seller.pin_hash)return err('رقم الواتساب أو الرقم السري غير صحيح',401);
    return json(await makeSession(env,seller));
  }
  return err('غير موجود',404);
}
async function sellerPage(env,id){
  await ensureSchema(env);
  const seller=await env.DB.prepare('SELECT id,name,whatsapp,created_at FROM sellers WHERE id=?').bind(id).first();
  if(!seller)return err('المتجر غير موجود',404);
  const {results}=await env.DB.prepare(`SELECT ${PUBLIC_FIELDS} FROM listings WHERE seller_id=? AND status='approved' AND (is_demo IS NULL OR is_demo=0) ORDER BY created_at DESC`).bind(id).all();
  return json({seller,listings:withImagesAll(results)});
}
async function myListings(request,env){
  const seller=await currentSeller(request,env);
  if(!seller)return err('سجل دخولك أولاً',401);
  const {results}=await env.DB.prepare(`SELECT ${PUBLIC_FIELDS},status FROM listings WHERE seller_id=? ORDER BY created_at DESC`).bind(seller.id).all();
  return json({seller,listings:withImagesAll(results)});
}

async function listListings(request, env) {
  await ensureSchema(env);
  const u = new URL(request.url);
  const where = ["status='approved'", "(is_demo IS NULL OR is_demo=0)"], args = [];
  const cat = u.searchParams.get('category');
  if (cat && CATEGORIES.includes(cat)) { where.push('category=?'); args.push(cat); }
  const city = u.searchParams.get('city');
  if (city) { where.push('city=?'); args.push(city); }
  const q = (u.searchParams.get('q') || '').trim();
  if (q) { where.push('(title LIKE ? OR description LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
  const min = parseInt(u.searchParams.get('min') || '', 10);
  if (Number.isFinite(min)) { where.push('price>=?'); args.push(min); }
  const max = parseInt(u.searchParams.get('max') || '', 10);
  if (Number.isFinite(max)) { where.push('price<=?'); args.push(max); }
  const limit = Math.min(60, Math.max(1, parseInt(u.searchParams.get('limit') || '40', 10) || 40));
  const { results } = await env.DB.prepare(
    `SELECT ${PUBLIC_FIELDS} FROM listings WHERE ${where.join(' AND ')} ORDER BY (featured_until IS NOT NULL AND featured_until > datetime('now')) DESC, created_at DESC, id DESC LIMIT ?`
  ).bind(...args, limit).all();
  return json({ listings: withImagesAll(results) });
}

async function getListing(request, env, id) {
  await ensureSchema(env);
  const admin = isAdmin(request, env);
  const row = await env.DB.prepare(
    `SELECT ${PUBLIC_FIELDS},status FROM listings WHERE id=?`
  ).bind(id).first();
  if (!row || ((row.status !== 'approved' || row.is_demo) && !admin)) return err('الإعلان غير موجود', 404);
  return json({ listing: withImages(row) });
}

async function createListing(request, env, ctx) {
  let body;
  try { body = await request.json(); } catch { return err('بيانات غير صحيحة'); }
  if (body.website) return err('طلب مرفوض'); // honeypot ضد البوتات
  const title = String(body.title || '').trim();
  const category = String(body.category || '');
  const city = String(body.city || '').trim();
  const price = Math.round(Number(body.price));
  const description = String(body.description || '').trim();
  await ensureSchema(env);
  const account = await currentSeller(request, env);
  const seller = account ? account.name : String(body.seller_name || '').trim();
  const whatsapp = account ? account.whatsapp : normalizeWhatsapp(body.whatsapp);
  let images = [];
  if (body.images !== undefined) {
    if (!Array.isArray(body.images)) return err('رابط صورة غير صحيح');
    if (body.images.length > 6) return err('أقصى عدد صور 6');
    for (const u of body.images) {
      const url = String(u || '').slice(0, 500);
      if (!url.startsWith('/api/images/')) return err('رابط صورة غير صحيح');
      if (!images.includes(url)) images.push(url);
    }
  }
  let imageUrl = body.image_url ? String(body.image_url).slice(0, 500) : null;
  if (images.length) imageUrl = images[0];
  else if (imageUrl) images = [imageUrl];
  if (title.length < 5 || title.length > 120) return err('العنوان لازم يكون بين 5 و120 حرف');
  if (!CATEGORIES.includes(category)) return err('اختر قسم صحيح');
  if (!city || city.length > 40) return err('اختر المدينة');
  if (!Number.isFinite(price) || price < 0 || price > 100000000000) return err('السعر غير صحيح');
  if (description.length > 2000) return err('الوصف طويل جداً');
  if (seller.length < 2 || seller.length > 60) return err('اكتب اسم البائع');
  if (!validWhatsapp(whatsapp)) return err('رقم الواتساب غير صحيح، اكتبه بصيغة 09xxxxxxxx');
  if (imageUrl && !imageUrl.startsWith('/api/images/')) return err('رابط الصورة غير صحيح');
  const res = await env.DB.prepare(
    `INSERT INTO listings (title,category,city,price,description,seller_name,whatsapp,image_url,images,status,seller_id)
     VALUES (?,?,?,?,?,?,?,?,?,'pending',?)`
  ).bind(title, category, city, price, description, seller, whatsapp, imageUrl, images.length ? JSON.stringify(images) : null, account ? account.id : null).run();
  const origin = env.SITE_URL || 'https://souqna-three.vercel.app';
  const note = notifyTelegram(env,
    `📢 إعلان جديد بانتظار المراجعة في سوقنا\n\n${title}\n💰 ${price.toLocaleString('en-US')} جنيه · 📍 ${city}\n👤 ${seller} · واتساب ${whatsapp}\n\nراجعه واعتمده من هنا:\n${origin}/#/admin`);
  if (ctx && ctx.waitUntil) ctx.waitUntil(note); else await note;
  return json({ ok: true, id: res.meta.last_row_id, message: 'تم استلام إعلانك، وسيظهر بعد مراجعته والتأكد منه.' }, 201);
}

async function reportListing(request, env, id, ctx) {
  let body; try { body = await request.json(); } catch { return err('بيانات غير صحيحة'); }
  const reason = String(body.reason || '').trim();
  if (reason.length < 3 || reason.length > 120) return err('اكتب سبب البلاغ');
  const exists = await env.DB.prepare('SELECT id FROM listings WHERE id=?').bind(id).first();
  if (!exists) return err('الإعلان غير موجود', 404);
  await env.DB.prepare('INSERT INTO reports (listing_id,reason,details) VALUES (?,?,?)')
    .bind(id, reason, String(body.details || '').slice(0, 1000)).run();
  const origin = env.SITE_URL || 'https://souqna-three.vercel.app';
  const note = notifyTelegram(env, `🚨 بلاغ جديد في سوقنا عن الإعلان رقم ${id}\nالسبب: ${reason}\nراجعه من هنا:\n${origin}/#/admin`);
  if (ctx && ctx.waitUntil) ctx.waitUntil(note); else await note;
  return json({ ok: true, message: 'شكراً، وصلنا بلاغك وسنراجعه.' }, 201);
}

// التحقق من بصمة الملف الفعلية، لا من النوع المعلن فقط
function looksLikeImage(bytes, type) {
  if (type === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (type === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (type === 'image/webp') {
    const tag = String.fromCharCode(...bytes.slice(0, 4)) + String.fromCharCode(...bytes.slice(8, 12));
    return tag === 'RIFFWEBP';
  }
  return false;
}

async function uploadImage(request, env) {
  const form = await request.formData().catch(() => null);
  const file = form && form.get('image');
  if (!file || typeof file === 'string') return err('اختر صورة');
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) return err('الصورة لازم تكون JPG أو PNG أو WebP');
  // حد D1 للصف الواحد 2 ميجا، فنبقى تحته بأمان. الصورة تُضغط في تلفون البائع قبل الرفع.
  if (file.size > 1800 * 1024) return err('الصورة كبيرة، الحد الأقصى 1.8 ميجا بعد الضغط');
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!looksLikeImage(bytes, file.type)) return err('الملف ده ما صورة صحيحة');
  const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
  const key = `listings/${Date.now()}-${crypto.randomUUID()}.${ext}`;
  if (env.IMAGES) {
    // R2 اختياري لاحقاً لو توفرت بطاقة دفع
    await env.IMAGES.put(key, bytes, { httpMetadata: { contentType: file.type } });
  } else {
    // الافتراضي المجاني بدون بطاقة: الصورة المضغوطة في نفس قاعدة D1
    await env.DB.prepare(
      'CREATE TABLE IF NOT EXISTS images (key TEXT PRIMARY KEY, content_type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime(\'now\')))'
    ).run();
    await env.DB.prepare('INSERT INTO images (key,content_type,data) VALUES (?,?,?)')
      .bind(key, file.type, bytes).run();
  }
  return json({ ok: true, url: `/api/images/${key}` }, 201);
}

async function serveImage(env, key) {
  const headers = type => ({
    'content-type': type || 'image/jpeg',
    'cache-control': 'public, max-age=31536000, immutable'
  });
  if (env.IMAGES) {
    const obj = await env.IMAGES.get(key);
    if (obj) return new Response(obj.body, { headers: headers(obj.httpMetadata?.contentType) });
  }
  const row = await env.DB.prepare('SELECT content_type,data FROM images WHERE key=?').bind(key).first().catch(() => null);
  if (!row) return err('الصورة غير موجودة', 404);
  // D1 يرجّع BLOB كمصفوفة أرقام، لازم تتحول لبايتات قبل الإرسال
  const bytes = Array.isArray(row.data) ? Uint8Array.from(row.data) : row.data;
  return new Response(bytes, { headers: headers(row.content_type) });
}

// إحصائيات زوار خفيفة بدون حفظ IP
async function trackVisit(request, env) {
  await ensureSchema(env);
  let body; try { body = await request.json(); } catch { body = {}; }
  let path = String(body.path || '/').slice(0, 200);
  if (!path.startsWith('/')) path = '/' + path;
  let referrer = '';
  try { referrer = body.referrer ? new URL(String(body.referrer)).host.slice(0, 100) : ''; } catch {}
  const ua = String(request.headers.get('user-agent') || '').slice(0, 200);
  await env.DB.prepare('INSERT INTO visits (path,referrer,user_agent) VALUES (?,?,?)').bind(path, referrer, ua).run();
  return json({ ok: true }, 201);
}
async function adminStats(env) {
  const totals = (await env.DB.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN date(created_at,'+2 hours')=date('now','+2 hours') THEN 1 ELSE 0 END),0) AS today FROM visits").all()).results[0] || { total: 0, today: 0 };
  const daily = (await env.DB.prepare("SELECT date(created_at,'+2 hours') AS day, COUNT(*) AS n FROM visits WHERE created_at >= datetime('now','-6 days') GROUP BY day ORDER BY day").all()).results;
  const top_paths = (await env.DB.prepare('SELECT path, COUNT(*) AS n FROM visits GROUP BY path ORDER BY n DESC LIMIT 10').all()).results;
  const top_referrers = (await env.DB.prepare("SELECT referrer, COUNT(*) AS n FROM visits WHERE referrer<>'' GROUP BY referrer ORDER BY n DESC LIMIT 10").all()).results;
  return json({ total: totals.total || 0, today: totals.today || 0, daily, top_paths, top_referrers });
}

async function admin(request, env, parts) {
  await ensureSchema(env);
  if (!env.ADMIN_TOKEN) return err('لوحة الإدارة غير مفعّلة: عيّن ADMIN_TOKEN في إعدادات Cloudflare', 501);
  if (!isAdmin(request, env)) return err('رمز الإدارة غير صحيح', 401);
  if (request.method === 'GET' && parts[1] === 'listings') {
    const status = new URL(request.url).searchParams.get('status') || 'pending';
    const { results } = await env.DB.prepare(
      `SELECT ${PUBLIC_FIELDS},status FROM listings WHERE status=? ORDER BY created_at DESC LIMIT 100`
    ).bind(['pending','approved','rejected'].includes(status) ? status : 'pending').all();
    return json({ listings: withImagesAll(results) });
  }
  if (request.method === 'GET' && parts[1] === 'stats') return adminStats(env);
  if (request.method === 'GET' && parts[1] === 'reports') {
    const { results } = await env.DB.prepare(
      `SELECT r.id,r.listing_id,r.reason,r.details,r.status,r.created_at,l.title AS listing_title
       FROM reports r JOIN listings l ON l.id=r.listing_id ORDER BY r.created_at DESC LIMIT 100`
    ).all();
    return json({ reports: results });
  }
  const m = parts[1] === 'listings' && /^(\d+)$/.test(parts[2] || '') && ['approve','reject','feature','unfeature','delete','edit-price'].includes(parts[3]);
  if (request.method === 'POST' && m && (parts[3] === 'feature' || parts[3] === 'unfeature')) {
    const days = Math.min(90, Math.max(1, parseInt(new URL(request.url).searchParams.get('days') || '7', 10) || 7));
    await env.DB.prepare(parts[3] === 'feature'
      ? "UPDATE listings SET featured_until=datetime('now', '+' || ? || ' days') WHERE id=?"
      : 'UPDATE listings SET featured_until=NULL WHERE id=?')
      .bind(...(parts[3] === 'feature' ? [days, Number(parts[2])] : [Number(parts[2])])).run();
    return json({ ok: true, featured: parts[3] === 'feature', days });
  }
  if (request.method === 'POST' && m && parts[3] === 'edit-price') {
    const id = Number(parts[2]);
    let body; try { body = await request.json(); } catch { return err('بيانات غير صحيحة'); }
    const price = Math.round(Number(String(body.price ?? '').replace(/[^\d.]/g, '')));
    if (!Number.isFinite(price) || price <= 0 || price > 100000000000) return err('السعر غير صحيح، اكتبه رقم أكبر من صفر');
    const row = await env.DB.prepare('SELECT id FROM listings WHERE id=?').bind(id).first();
    if (!row) return err('الإعلان غير موجود', 404);
    await env.DB.prepare('UPDATE listings SET price=? WHERE id=?').bind(price, id).run();
    return json({ ok: true, id, price });
  }
  if (request.method === 'POST' && m && parts[3] === 'delete') {
    const id = Number(parts[2]);
    const row = await env.DB.prepare('SELECT image_url,images FROM listings WHERE id=?').bind(id).first();
    if (!row) return err('الإعلان غير موجود', 404);
    await env.DB.prepare('DELETE FROM reports WHERE listing_id=?').bind(id).run();
    await env.DB.prepare('DELETE FROM listings WHERE id=?').bind(id).run();
    for (const url of withImages(row).images) {
      await env.DB.prepare('DELETE FROM images WHERE key=?').bind(url.replace('/api/images/','')).run();
    }
    return json({ ok: true, deleted: true });
  }
  if (request.method === 'POST' && m) {
    const status = parts[3] === 'approve' ? 'approved' : 'rejected';
    await env.DB.prepare("UPDATE listings SET status=?, approved_at=CASE WHEN ?='approved' THEN datetime('now') ELSE approved_at END WHERE id=?")
      .bind(status, status, Number(parts[2])).run();
    return json({ ok: true, status });
  }
  return err('غير موجود', 404);
}

export async function onRequest(context) {
  const { request, env } = context;
  if (!env.DB) return err('قاعدة البيانات غير مربوطة بعد (DB binding)', 501);
  const parts = new URL(request.url).pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  try {
    if (parts[0] === 'health') return json({ ok: true, site: env.SITE_NAME || 'سوقنا' });
    if (parts[0] === 'visit' && request.method === 'POST') return trackVisit(request, env);
    if (parts[0] === 'admin') return admin(request, env, parts);
    if (parts[0] === 'auth') return auth(request, env, parts);
    if (parts[0] === 'sellers' && /^\d+$/.test(parts[1] || '') && request.method === 'GET') return sellerPage(env, Number(parts[1]));
    if (parts[0] === 'my' && parts[1] === 'listings' && request.method === 'GET') return myListings(request, env);
    if (parts[0] === 'upload' && request.method === 'POST') return uploadImage(request, env);
    if (parts[0] === 'images' && request.method === 'GET') return serveImage(env, parts.slice(1).join('/'));
    if (parts[0] === 'listings' && parts.length === 1) {
      if (request.method === 'GET') return listListings(request, env);
      if (request.method === 'POST') return createListing(request, env, context);
    }
    if (parts[0] === 'listings' && /^\d+$/.test(parts[1] || '')) {
      if (parts.length === 2 && request.method === 'GET') return getListing(request, env, Number(parts[1]));
      if (parts[2] === 'report' && request.method === 'POST') return reportListing(request, env, Number(parts[1]), context);
    }
    return err('غير موجود', 404);
  } catch (e) {
    console.error(e);
    return err('حصل خطأ في الخادم، حاول مرة أخرى', 500);
  }
}
