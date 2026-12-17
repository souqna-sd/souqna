'use strict';
const CATS = [
  ['all','الكل','🛒'],['cars','سيارات','🚗'],['phones','هواتف','📱'],
  ['realestate','عقارات','🏠'],['furniture','أثاث','🛋️'],['electronics','إلكترونيات','🔌'],
  ['clothes','ملابس','👕'],['jewelry','فضة ومجوهرات','💍'],['jobs','وظائف','💼'],['services','خدمات','🛠️'],['animals','حيوانات','🐐'],['other','أخرى','📦']
];
const CITIES = ['الخرطوم','أم درمان','بحري','بورتسودان','ود مدني','الأبيض','كسلا','القضارف','نيالا','الفاشر','عطبرة','دنقلا','سنار','كوستي','أخرى'];
const catName = k => (CATS.find(c => c[0] === k) || [])[1] || k;
const catIcon = k => (CATS.find(c => c[0] === k) || [])[2] || '📦';
const app = document.getElementById('app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money = n => Number(n || 0).toLocaleString('en-US') + ' جنيه';
const favs = () => JSON.parse(localStorage.getItem('souqna_favs') || '[]');
function toast(msg) { const t = document.getElementById('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 3500); }
const listingUrl = id => location.origin + '/#/listing/' + id;
const listingImages = l => (Array.isArray(l.images) && l.images.length ? l.images : (l.image_url ? [l.image_url] : [])).slice(0, 6);
// عارض صور ملء الشاشة: أسهم، سحب بالإصبع، مصغرات، وزر إغلاق
function openLightbox(images, start = 0) {
  let i = Math.min(Math.max(start, 0), images.length - 1);
  const box = document.createElement('div');
  box.className = 'lightbox';
  box.innerHTML = `<button class="lb-close" aria-label="إغلاق">✕</button>
    <img class="lb-img" alt="">
    ${images.length > 1 ? '<button class="lb-nav lb-prev" aria-label="الصورة السابقة">›</button><button class="lb-nav lb-next" aria-label="الصورة التالية">‹</button>' : ''}
    <div class="lb-bar"><span class="lb-count"></span>
    ${images.length > 1 ? '<span class="lb-thumbs">' + images.map((u, n) => `<img src="${esc(u)}" data-lb-thumb="${n}" alt="">`).join('') + '</span>' : ''}</div>`;
  document.body.appendChild(box);
  document.body.style.overflow = 'hidden';
  const img = box.querySelector('.lb-img'), count = box.querySelector('.lb-count');
  function show(n) {
    i = (n + images.length) % images.length;
    img.src = images[i];
    count.textContent = (i + 1) + ' / ' + images.length;
    box.querySelectorAll('[data-lb-thumb]').forEach((t, n2) => t.classList.toggle('active', n2 === i));
  }
  function close() { box.remove(); document.body.style.overflow = ''; document.removeEventListener('keydown', onKey); window.removeEventListener('hashchange', close); }
  function onKey(e) { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') show(i + 1); else if (e.key === 'ArrowRight') show(i - 1); }
  box.querySelector('.lb-close').onclick = close;
  box.onclick = e => { if (e.target === box) close(); };
  const prev = box.querySelector('.lb-prev'), next = box.querySelector('.lb-next');
  if (prev) prev.onclick = () => show(i - 1);
  if (next) next.onclick = () => show(i + 1);
  box.querySelectorAll('[data-lb-thumb]').forEach(t => t.onclick = () => show(Number(t.dataset.lbThumb)));
  let tx = null;
  box.addEventListener('touchstart', e => { tx = e.changedTouches[0].clientX; }, { passive: true });
  box.addEventListener('touchend', e => {
    if (tx === null || images.length < 2) return;
    const dx = e.changedTouches[0].clientX - tx; tx = null;
    if (Math.abs(dx) > 40) show(dx < 0 ? i + 1 : i - 1);
  }, { passive: true });
  document.addEventListener('keydown', onKey);
  window.addEventListener('hashchange', close);
  show(i);
}
async function shareListing(l) {
  const url = listingUrl(l.id);
  const text = l.title + ' — ' + money(l.price) + ' · ' + l.city + '\nشوفو في سوقنا: ' + url;
  if (navigator.share) { try { await navigator.share({ title: l.title, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(text); toast('اتنسخ رابط الإعلان ✅ الصقو في أي مكان'); }
  catch { prompt('انسخ رابط الإعلان:', url); }
}
async function api(path, opts = {}) {
  const r = await fetch(path, { headers: { 'content-type': 'application/json', ...(opts.headers || {}) }, ...opts });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'حصل خطأ، حاول مرة أخرى');
  return data;
}
function timeAgo(ts) {
  const d = new Date(String(ts || '').replace(' ', 'T') + 'Z');
  const m = Math.max(1, Math.round((Date.now() - d.getTime()) / 60000));
  if (m < 60) return 'قبل ' + m + ' دقيقة';
  const h = Math.round(m / 60); if (h < 24) return 'قبل ' + h + ' ساعة';
  const days = Math.round(h / 24); return days === 1 ? 'قبل يوم' : 'قبل ' + days + ' أيام';
}
function card(l) {
  const fav = favs().includes(l.id);
  const imgs = listingImages(l);
  return `<article class="card">
    <a class="thumb" href="#/listing/${l.id}">${imgs.length ? `<img loading="lazy" src="${esc(imgs[0])}" alt="">` : `<div class="ph">${catIcon(l.category)}</div>`}${imgs.length > 1 ? `<span class="img-count">📷 ${imgs.length}</span>` : ''}</a>
    <div class="body">
      <a href="#/listing/${l.id}"><strong>${esc(l.title)}</strong></a>
      <span class="price">${money(l.price)}</span>
      <span class="muted">📍 ${esc(l.city)} · ${timeAgo(l.created_at)}</span>
      <span class="muted seller">👤 ${l.seller_id?`<a href="#/seller/${l.seller_id}">${esc(l.seller_name)}</a>`:esc(l.seller_name)}</span>
      <span>${l.featured_until && new Date(l.featured_until.replace(' ','T')+'Z') > new Date() ? '<span class="badge featured">⭐ مميز</span>' : ''} ${l.is_demo ? '<span class="badge demo">إعلان تجريبي</span>' : ''} ${!l.is_demo && l.is_verified_seller ? '<span class="badge">✔ بائع موثّق</span>' : ''}</span>
      <span class="row" style="margin-top:6px;align-items:center">
        <button class="btn ghost" data-share="${l.id}" data-title="${esc(l.title)}" data-price="${l.price}" data-city="${esc(l.city)}" style="padding:6px 14px;font-size:14px">🔗 شارك الإعلان</button>
        <button class="fav" data-fav="${l.id}" aria-label="المفضلة" style="position:static;font-size:22px">${fav ? '❤️' : '🤍'}</button>
      </span>
    </div></article>`;
}
function bindFavs(root = document) {
  root.querySelectorAll('[data-share]').forEach(b => b.onclick = () => shareListing({ id: b.dataset.share, title: b.dataset.title, price: b.dataset.price, city: b.dataset.city }));
  root.querySelectorAll('[data-fav]').forEach(b => b.onclick = () => {
    const id = Number(b.dataset.fav); let f = favs();
    f = f.includes(id) ? f.filter(x => x !== id) : [...f, id];
    localStorage.setItem('souqna_favs', JSON.stringify(f));
    b.textContent = f.includes(id) ? '❤️' : '🤍';
    toast(f.includes(id) ? 'اتحفظ في المفضلة' : 'اتشال من المفضلة');
  });
}

async function home() {
  const state = { category: 'all', city: '', q: '', min: '', max: '' };
  app.innerHTML = `
    <section class="hero"><h1>سوقنا 🇸🇩</h1><p>بيع واشتري في السودان، وتواصل مع البائع مباشرة عبر واتساب</p></section>
    <div class="search">
      <input id="q" type="search" placeholder="🔍 ابحث: شاص، آيفون، شقة…">
      <select id="city"><option value="">كل المدن</option>${CITIES.map(c => `<option>${c}</option>`).join('')}</select>
      <input id="min" type="number" min="0" placeholder="أقل سعر">
      <input id="max" type="number" min="0" placeholder="أعلى سعر">
    </div>
    <div class="cats">${CATS.map(([k, n, i]) => `<button class="cat ${k === 'all' ? 'active' : ''}" data-cat="${k}">${i} ${n}</button>`).join('')}</div>
    <div id="results"><p class="muted center">جاري تحميل الإعلانات…</p></div>`;
  async function load() {
    const p = new URLSearchParams();
    if (state.category !== 'all') p.set('category', state.category);
    if (state.city) p.set('city', state.city);
    if (state.q) p.set('q', state.q);
    if (state.min) p.set('min', state.min);
    if (state.max) p.set('max', state.max);
    const box = document.getElementById('results');
    try {
      const { listings } = await api('/api/listings?' + p);
      box.innerHTML = listings.length ? `<div class="grid">${listings.map(card).join('')}</div>`
        : '<p class="center muted">ما في إعلانات مطابقة. جرّب كلمة تانية، أو كن أول من ينشر في القسم ده.</p>';
            bindFavs(box);
    } catch (e) { box.innerHTML = `<p class="center">⚠️ ${esc(e.message)}</p>`; }
  }
  let timer;
  const onInput = () => { clearTimeout(timer); timer = setTimeout(() => {
    state.q = document.getElementById('q').value.trim();
    state.city = document.getElementById('city').value;
    state.min = document.getElementById('min').value;
    state.max = document.getElementById('max').value;
    load();
  }, 350); };
  ['q','city','min','max'].forEach(id => document.getElementById(id).addEventListener('input', onInput));
  app.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    app.querySelectorAll('.cat').forEach(x => x.classList.remove('active'));
    b.classList.add('active'); state.category = b.dataset.cat; load();
  });
  load();
}

async function detail(id) {
  app.innerHTML = '<p class="muted center">جاري التحميل…</p>';
  try {
    const { listing: l } = await api('/api/listings/' + id);
    const wa = `https://wa.me/${l.whatsapp}?text=${encodeURIComponent('سلام، شفت إعلانك في سوقنا: ' + l.title + '، هل لسه متوفر؟')}`;
    const imgs = listingImages(l);
    app.innerHTML = `<article class="detail">
      ${imgs.length ? `<div class="gallery">
        <img id="galleryMain" src="${esc(imgs[0])}" alt="" title="اضغط للتكبير">
        ${imgs.length > 1 ? `<span class="img-count" id="galleryCount">📷 1 / ${imgs.length}</span>
        <div class="gallery-thumbs">${imgs.map((u, n) => `<img src="${esc(u)}" data-gallery-thumb="${n}" class="${n === 0 ? 'active' : ''}" alt="">`).join('')}</div>
        <p class="muted center" style="margin:6px 0 0">اضغط الصورة للتكبير وتصفح كل الصور 👆</p>` : '<p class="muted center" style="margin:6px 0 0">اضغط الصورة للتكبير 👆</p>'}
      </div>` : `<div class="ph">${catIcon(l.category)}</div>`}
      <div class="body">
        <h1>${esc(l.title)}</h1>
        <p class="price" style="font-size:26px">${money(l.price)}</p>
        <p class="muted">📍 ${esc(l.city)} · ${catName(l.category)} · نُشر ${esc(String(l.created_at).slice(0,10))}</p>
        <p>${l.is_demo ? '<span class="badge demo">إعلان تجريبي للعرض</span>' : ''} ${!l.is_demo && l.is_verified_seller ? '<span class="badge">✔ بائع موثّق</span>' : ''}</p>
        <p style="white-space:pre-wrap">${esc(l.description)}</p>
        ${l.is_demo ? '<p class="muted">ده إعلان تجريبي للعرض بس. عندك سلعة للبيع؟ انشرها وخلي الزبائن يكلموك واتساب.</p>' : `<p><strong>البائع:</strong> ${l.seller_id?`<a href="#/seller/${l.seller_id}">${esc(l.seller_name)} — شوف كل منتجاتو</a>`:esc(l.seller_name)}</p>`}
        <div class="row">
          ${l.is_demo ? '<a class="btn" href="/post.html">➕ انشر إعلانك مجاناً</a>' : `<a class="btn wa" target="_blank" rel="noopener" href="${wa}">💬 تواصل واتساب</a>
          <a class="btn ghost" href="tel:+${esc(l.whatsapp)}">📞 اتصال</a>`}
          <button class="btn ghost" data-fav="${l.id}">${favs().includes(l.id) ? '❤️ في المفضلة' : '🤍 المفضلة'}</button>
          <button class="btn" id="shareBtn">🔗 شارك رابط الإعلان</button>
        </div>
        <p class="safety" style="border-radius:12px;margin-top:14px">⚠️ قابل البائع في مكان عام، عاين السلعة بنفسك، وما تحوّل قروش مقدماً أبداً.</p>
        <p><button class="btn ghost" id="reportBtn">🚩 بلّغ عن هذا الإعلان</button></p>
        <form id="reportForm" hidden>
          <label>سبب البلاغ</label>
          <select id="reportReason"><option>يبدو احتيالاً</option><option>سعر أو وصف مضلل</option><option>سلعة ممنوعة</option><option>إعلان مكرر</option><option>سبب آخر</option></select>
          <label>تفاصيل إضافية (اختياري)</label><textarea id="reportDetails" rows="3"></textarea>
          <p><button class="btn red" type="submit">إرسال البلاغ</button></p>
        </form>
      </div></article>`;
    bindFavs(app);
    if (imgs.length) {
      let gi = 0;
      const main = document.getElementById('galleryMain');
      const setGallery = n => {
        gi = (n + imgs.length) % imgs.length;
        main.src = imgs[gi];
        const c = document.getElementById('galleryCount');
        if (c) c.textContent = '📷 ' + (gi + 1) + ' / ' + imgs.length;
        app.querySelectorAll('[data-gallery-thumb]').forEach((t, n2) => t.classList.toggle('active', n2 === gi));
      };
      main.onclick = () => openLightbox(imgs, gi);
      app.querySelectorAll('[data-gallery-thumb]').forEach(t => t.onclick = () => setGallery(Number(t.dataset.galleryThumb)));
      let gtx = null;
      main.addEventListener('touchstart', e => { gtx = e.changedTouches[0].clientX; }, { passive: true });
      main.addEventListener('touchend', e => {
        if (gtx === null || imgs.length < 2) return;
        const dx = e.changedTouches[0].clientX - gtx; gtx = null;
        if (Math.abs(dx) > 40) setGallery(dx < 0 ? gi + 1 : gi - 1);
      }, { passive: true });
    }
    document.getElementById('shareBtn').onclick = () => shareListing(l);
    document.getElementById('reportBtn').onclick = () => { document.getElementById('reportForm').hidden = false; };
    document.getElementById('reportForm').onsubmit = async e => {
      e.preventDefault();
      try {
        const r = await api(`/api/listings/${id}/report`, { method: 'POST', body: JSON.stringify({
          reason: document.getElementById('reportReason').value,
          details: document.getElementById('reportDetails').value }) });
        toast(r.message); e.target.hidden = true;
      } catch (err) { toast(err.message); }
    };
  } catch (e) { app.innerHTML = `<p class="center">⚠️ ${esc(e.message)}</p><p class="center"><a href="#/">رجوع للرئيسية</a></p>`; }
}

async function favorites() {
  const ids = favs();
  app.innerHTML = '<h1>❤️ المفضلة</h1><div id="results"><p class="muted center">جاري التحميل…</p></div>';
  if (!ids.length) { document.getElementById('results').innerHTML = '<p class="center muted">لسه ما حفظت أي إعلان. اضغط 🤍 على أي إعلان يعجبك.</p>'; return; }
  const items = [];
  for (const id of ids) { try { items.push((await api('/api/listings/' + id)).listing); } catch {} }
  const box = document.getElementById('results');
  box.innerHTML = items.length ? `<div class="grid">${items.map(card).join('')}</div>` : '<p class="center muted">الإعلانات المحفوظة ما عادت متوفرة.</p>';
  bindFavs(box);
}

// ضغط الصورة في تلفون المستخدم قبل الرفع لتوفير التخزين والنت
function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob(b => b ? resolve(b) : reject(new Error('تعذر ضغط الصورة')), 'image/jpeg', 0.8);
      URL.revokeObjectURL(img.src);
    };
    img.onerror = () => reject(new Error('تعذر قراءة الصورة'));
    img.src = URL.createObjectURL(file);
  });
}

function post() {
  app.innerHTML = `<h1>📢 أنشر إعلانك مجاناً</h1>
  <p class="muted">إعلانك حيتراجع أولاً للتأكد منه، وبعدها يظهر للناس. المراجعة دي لحمايتك وحماية المشترين من النصب.</p>
  <form id="postForm" style="background:#fff;border-radius:18px;padding:18px;display:block;box-shadow:0 4px 16px rgba(27,43,63,.08)">
    <label>عنوان الإعلان *</label><input name="title" required minlength="5" maxlength="120" placeholder="مثال: تويوتا هايلوكس 2020 دبل كابينة">
    <label>القسم *</label><select name="category" required>${CATS.slice(1).map(([k,n,i]) => `<option value="${k}">${i} ${n}</option>`).join('')}</select>
    <label>المدينة *</label><select name="city" required>${CITIES.map(c => `<option>${c}</option>`).join('')}</select>
    <label>السعر بالجنيه السوداني *</label><input name="price" type="number" min="0" required placeholder="مثال: 1500000">
    <label>وصف السلعة</label><textarea name="description" rows="5" maxlength="2000" placeholder="الحالة، الموديل، أي عيوب، مكان المعاينة…"></textarea>
    <label>اسمك *</label><input name="seller_name" required minlength="2" maxlength="60">
    <label>رقم الواتساب *</label><input name="whatsapp" required inputmode="tel" placeholder="09xxxxxxxx">
    <label>صور السلعة (اختياري، حتى 6 صور، تُضغط تلقائياً)</label><input name="image" type="file" accept="image/*" multiple>
    <input name="website" tabindex="-1" autocomplete="off" style="position:absolute;left:-9999px" aria-hidden="true">
    <button class="btn" type="submit">إرسال الإعلان للمراجعة</button>
    <p class="muted" id="postMsg"></p>
  </form>`;
  document.getElementById('postForm').onsubmit = async e => {
    e.preventDefault();
    const f = new FormData(e.target), msg = document.getElementById('postMsg');
    const btn = e.target.querySelector('button[type=submit]'); btn.disabled = true;
    try {
      const images = [];
      const files = f.getAll('image').filter(x => x && x.size).slice(0, 6);
      let failed = 0;
      for (let n = 0; n < files.length; n++) {
        msg.textContent = 'جاري ضغط ورفع الصورة ' + (n + 1) + ' من ' + files.length + '…';
        try {
          const blob = await compressImage(files[n]);
          const up = new FormData(); up.append('image', blob, 'photo.jpg');
          const r = await fetch('/api/upload', { method: 'POST', body: up });
          const data = await r.json().catch(() => ({}));
          if (r.ok && data.url) images.push(data.url); else failed++;
        } catch { failed++; }
      }
      if (failed) toast('في ' + failed + ' صورة ما اترفعت، الإعلان حيصل بالباقي');
      msg.textContent = 'جاري إرسال الإعلان…';
      const r = await api('/api/listings', { method: 'POST', body: JSON.stringify({
        title: f.get('title'), category: f.get('category'), city: f.get('city'),
        price: Number(f.get('price')), description: f.get('description'),
        seller_name: f.get('seller_name'), whatsapp: f.get('whatsapp'),
        image_url: images[0] || null, images, website: f.get('website') }) });
      app.innerHTML = `<div class="detail"><div class="body center">
        <h1>✅ وصلنا إعلانك</h1><p>${esc(r.message)}</p>
        <p><a class="btn" href="#/">تصفح الإعلانات</a></p></div></div>`;
    } catch (err) { msg.textContent = '⚠️ ' + err.message; btn.disabled = false; }
  };
}

function admin() {
  const token = sessionStorage.getItem('souqna_admin') || '';
  app.innerHTML = `<h1>🛡️ إدارة سوقنا</h1>
    <form id="adminLogin" style="background:#fff;border-radius:18px;padding:18px;display:block">
      <label>رمز الإدارة (ADMIN_TOKEN)</label>
      <input id="adminToken" type="password" value="${esc(token)}" autocomplete="current-password">
      <p><button class="btn" type="submit">دخول</button></p>
      <p class="muted">الرمز يُحفظ في جلسة المتصفح دي بس، وما بيتبعت لأي مكان غير موقعك.</p>
    </form>
    <div id="adminBox"></div>`;
  document.getElementById('adminLogin').onsubmit = async e => {
    e.preventDefault();
    sessionStorage.setItem('souqna_admin', document.getElementById('adminToken').value.trim());
    loadAdmin();
  };
  async function loadAdmin() {
    const box = document.getElementById('adminBox');
    const headers = { authorization: 'Bearer ' + sessionStorage.getItem('souqna_admin') };
    box.innerHTML = '<p class="muted center">جاري التحميل…</p>';
    try {
      const [pending, approved, rejected, reports, stats] = await Promise.all([
        api('/api/admin/listings?status=pending', { headers }),
        api('/api/admin/listings?status=approved', { headers }),
        api('/api/admin/listings?status=rejected', { headers }),
        api('/api/admin/reports', { headers }),
        api('/api/admin/stats', { headers }).catch(() => null)
      ]);
      box.innerHTML = (stats ? `<h2>📊 زوار الموقع</h2><div class="admin-item"><strong>اليوم: ${stats.today}</strong> · الإجمالي: ${stats.total}<br><span class="muted">آخر 7 أيام: ${(stats.daily||[]).map(d => esc(d.day) + ': ' + d.n).join(' · ') || 'لسه ما في زيارات'}</span><br><span class="muted">أكتر صفحات: ${(stats.top_paths||[]).map(d => esc(d.path) + ' (' + d.n + ')').join(' · ') || '—'}</span>${(stats.top_referrers||[]).length ? '<br><span class="muted">جو من: ' + stats.top_referrers.map(d => esc(d.referrer) + ' (' + d.n + ')').join(' · ') + '</span>' : ''}</div>` : '') + `<h2>⏳ إعلانات بانتظار المراجعة (${pending.listings.length})</h2>` +
        (pending.listings.length ? pending.listings.map(l => `<div class="admin-item">
          <strong>${esc(l.title)}</strong> — ${money(l.price)} · 📍 ${esc(l.city)} · ${catName(l.category)}<br>
          <span class="muted">${esc(l.description)}</span><br>
          البائع: ${esc(l.seller_name)} · واتساب: <a target="_blank" rel="noopener" href="https://wa.me/${esc(l.whatsapp)}">${esc(l.whatsapp)}</a>
          ${listingImages(l).length ? '<br>' + listingImages(l).map(u => `<img src="${esc(u)}" style="width:100px;height:80px;object-fit:cover;border-radius:10px;margin:8px 4px 0" alt="">`).join('') : ''}
          <div class="row" style="margin-top:10px">
            <button class="btn" data-approve="${l.id}">✔ اعتماد ونشر</button>
            <button class="btn red" data-reject="${l.id}">✖ رفض</button>
            <input type="number" inputmode="numeric" min="1" data-price-input="${l.id}" value="${l.price}" aria-label="السعر الجديد بالجنيه" style="width:140px;padding:10px;border:1px solid #cbd5e1;border-radius:10px;font:inherit">
            <button class="btn ghost" data-save-price="${l.id}">✏️ احفظ السعر</button>
            <button class="btn red" data-delete="${l.id}" data-title="${esc(l.title)}">🗑️ حذف نهائي</button>
          </div></div>`).join('') : '<p class="muted">ما في إعلانات منتظرة. 🎉</p>') +
        `<h2>⭐ الإعلانات المنشورة والتمييز (${approved.listings.length})</h2>` +
        (approved.listings.length ? approved.listings.map(l => {
          const feat = l.featured_until && new Date(l.featured_until.replace(' ','T')+'Z') > new Date();
          return `<div class="admin-item">
          <strong>${esc(l.title)}</strong> — ${money(l.price)} · 📍 ${esc(l.city)} ${feat ? '· ⭐ مميز حتى ' + esc(String(l.featured_until).slice(0,10)) : ''}
          <div class="row" style="margin-top:10px">
            ${feat ? `<button class="btn ghost" data-unfeature="${l.id}">إلغاء التمييز</button>`
                   : `<button class="btn" data-feature="${l.id}">⭐ ميّز 7 أيام</button>`}
            <input type="number" inputmode="numeric" min="1" data-price-input="${l.id}" value="${l.price}" aria-label="السعر الجديد بالجنيه" style="width:140px;padding:10px;border:1px solid #cbd5e1;border-radius:10px;font:inherit">
            <button class="btn ghost" data-save-price="${l.id}">✏️ احفظ السعر</button>
            <button class="btn ghost" data-share="${l.id}" data-title="${esc(l.title)}" data-price="${l.price}" data-city="${esc(l.city)}">🔗 شارك</button>
            <button class="btn red" data-delete="${l.id}" data-title="${esc(l.title)}">🗑️ حذف</button>
          </div></div>`; }).join('') : '<p class="muted">ما في إعلانات منشورة.</p>') +
        `<h2>🗑️ إعلانات مرفوضة (${rejected.listings.length})</h2>` +
        (rejected.listings.length ? rejected.listings.map(l => `<div class="admin-item">
          <strong>${esc(l.title)}</strong> — ${money(l.price)} · 📍 ${esc(l.city)}
          <div class="row" style="margin-top:10px">
            <button class="btn" data-approve="${l.id}">✔ اعتماد ونشر</button>
            <button class="btn red" data-delete="${l.id}" data-title="${esc(l.title)}">🗑️ حذف نهائي</button>
          </div></div>`).join('') : '<p class="muted">ما في إعلانات مرفوضة.</p>') +
        `<h2>🚩 البلاغات (${reports.reports.length})</h2>` +
        (reports.reports.length ? reports.reports.map(r => `<div class="admin-item">
          <strong>${esc(r.reason)}</strong> — على إعلان: <a href="#/listing/${r.listing_id}">${esc(r.listing_title)}</a><br>
          <span class="muted">${esc(r.details)} · ${esc(String(r.created_at).slice(0,16))}</span></div>`).join('')
          : '<p class="muted">ما في بلاغات.</p>');
      box.querySelectorAll('[data-feature],[data-unfeature]').forEach(b => b.onclick = async () => {
        const id = b.dataset.feature || b.dataset.unfeature;
        const action = b.dataset.feature ? 'feature' : 'unfeature';
        try {
          await api(`/api/admin/listings/${id}/${action}`, { method: 'POST', headers });
          toast(action === 'feature' ? 'بقى إعلان مميز ⭐' : 'اتلغى التمييز');
          loadAdmin();
        } catch (err) { toast(err.message); }
      });
      box.querySelectorAll('[data-save-price]').forEach(b => b.onclick = async () => {
        const input = b.closest('.admin-item').querySelector(`[data-price-input="${b.dataset.savePrice}"]`);
        const price = Math.round(Number(String(input.value).replace(/[^\d]/g, '')));
        if (!price || price <= 0) { toast('السعر غير صحيح، اكتبه رقم أكبر من صفر'); input.focus(); return; }
        b.disabled = true;
        try {
          await api(`/api/admin/listings/${b.dataset.savePrice}/edit-price`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ price }) });
          toast('اتعدل السعر ✅');
          loadAdmin();
        } catch (err) { toast(err.message); b.disabled = false; }
      });
      bindFavs(box);
      box.querySelectorAll('[data-delete]').forEach(b => b.onclick = async () => {
        if (!confirm('متأكد تحذف إعلان «' + b.dataset.title + '» نهائياً؟ ما حتقدر ترجعو.')) return;
        try {
          await api(`/api/admin/listings/${b.dataset.delete}/delete`, { method: 'POST', headers });
          toast('اتحذف الإعلان نهائياً 🗑️');
          loadAdmin();
        } catch (err) { toast(err.message); }
      });
      box.querySelectorAll('[data-approve],[data-reject]').forEach(b => b.onclick = async () => {
        const id = b.dataset.approve || b.dataset.reject;
        const action = b.dataset.approve ? 'approve' : 'reject';
        try {
          await api(`/api/admin/listings/${id}/${action}`, { method: 'POST', headers });
          toast(action === 'approve' ? 'تم نشر الإعلان' : 'تم رفض الإعلان');
          loadAdmin();
        } catch (err) { toast(err.message); }
      });
    } catch (err) { box.innerHTML = `<p class="center">⚠️ ${esc(err.message)}</p>`; }
  }
  if (token) loadAdmin();
}

const sellerToken=()=>localStorage.getItem('souqna_seller_token')||'';
const sellerInfo=()=>{try{return JSON.parse(localStorage.getItem('souqna_seller')||'null')}catch{return null}};
async function account(){
  const seller=sellerInfo();
  if(seller&&sellerToken()){
    app.innerHTML='<p class="muted center">جاري تحميل منتجاتك…</p>';
    try{
      const d=await api('/api/my/listings',{headers:{authorization:'Bearer '+sellerToken()}});
      const st={approved:'✅ منشور',pending:'⏳ قيد المراجعة',rejected:'❌ مرفوض'};
      app.innerHTML=`<section class="hero"><h1>🏪 ${esc(d.seller.name)}</h1><p>خانة منتجاتك في سوقنا</p></section>
      <p class="row" style="margin:14px 0"><a class="btn" href="/post.html">➕ انشر منتج جديد</a><button class="btn ghost" id="shareStore">🔗 شارك رابط متجرك</button><button class="btn ghost" id="logout">تسجيل الخروج</button></p>
      <h2>منتجاتي (${d.listings.length})</h2>
      ${d.listings.length?'<div class="grid">'+d.listings.map(l=>card(l).replace('</article>','<span class="badge" style="margin:8px">'+(st[l.status]||l.status)+'</span></article>')).join('')+'</div>':'<p class="center muted">لسه ما عندك منتجات. انشر أول منتج مجاناً.</p>'}`;
      bindFavs(app);
      document.getElementById('logout').onclick=()=>{localStorage.removeItem('souqna_seller_token');localStorage.removeItem('souqna_seller');account()};
      document.getElementById('shareStore').onclick=async()=>{const url=location.origin+'/#/seller/'+d.seller.id;const text='شوف منتجات '+d.seller.name+' في سوقنا: '+url;if(navigator.share){try{await navigator.share({title:d.seller.name,text,url});return}catch(e){if(e.name==='AbortError')return}}try{await navigator.clipboard.writeText(text);toast('اتنسخ رابط متجرك ✅')}catch{prompt('انسخ رابط متجرك:',url)}};
      return;
    }catch(e){localStorage.removeItem('souqna_seller_token');localStorage.removeItem('souqna_seller')}
  }
  app.innerHTML=`<section class="hero"><h1>حساب البائع 🏪</h1><p>اعمل حسابك برقم الواتساب ورقم سري، وخلي منتجاتك كلها في خانة واحدة</p></section>
  <form id="authForm" class="card" style="margin-top:14px">
    <label>اسم المتجر أو البائع *</label><input name="name" required maxlength="60" placeholder="مثال: تيمو سيلفر">
    <label>رقم الواتساب *</label><input name="whatsapp" required inputmode="tel" placeholder="09xxxxxxxx">
    <label>الرقم السري (4-8 أرقام) *</label><input name="pin" required inputmode="numeric" type="password" minlength="4" maxlength="8" placeholder="••••">
    <p id="authError" role="alert" hidden style="background:#fdecec;color:#b3261e;border:1px solid #f5c6c6;border-radius:12px;padding:10px 14px;font-weight:700"></p>
    <p><button class="btn" type="submit" data-mode="register" style="width:100%;padding:16px;font-size:18px">اعمل حساب جديد</button></p>
    <p class="center"><button type="submit" data-mode="login" formnovalidate style="background:none;border:0;padding:4px;font:inherit;font-size:14px;color:var(--green);text-decoration:underline;cursor:pointer">عندي حساب، دخول</button></p>
    <p class="muted">ما بنحتاج إيميل. احفظ رقمك السري، هو مفتاح حسابك.</p>
  </form>`;
  let mode='register';
  app.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>mode=b.dataset.mode);
  document.getElementById('authForm').onsubmit=async e=>{
    e.preventDefault();const f=new FormData(e.target);
    const errBox=document.getElementById('authError');
    const showError=msg=>{errBox.textContent='⚠️ '+msg;errBox.hidden=false};
    errBox.hidden=true;errBox.textContent='';
    if(mode==='register'&&!String(f.get('name')||'').trim()){showError('اكتب اسم المتجر أو البائع عشان تعمل حساب جديد');e.target.elements.name.focus();return}
    const btns=[...e.target.querySelectorAll('[data-mode]')];btns.forEach(b=>b.disabled=true);
    try{
      const d=await api('/api/auth/'+mode,{method:'POST',body:JSON.stringify({name:f.get('name'),whatsapp:f.get('whatsapp'),pin:f.get('pin')})});
      localStorage.setItem('souqna_seller_token',d.token);localStorage.setItem('souqna_seller',JSON.stringify(d.seller));
      toast(mode==='register'?'اتعمل حسابك ✅':'أهلاً بيك تاني ✅');account();
    }catch(err){showError(err.message);btns.forEach(b=>b.disabled=false)}
  };
}
async function sellerStore(id){
  app.innerHTML='<p class="muted center">جاري تحميل المتجر…</p>';
  try{
    const d=await api('/api/sellers/'+id);
    app.innerHTML=`<section class="hero"><h1>🏪 ${esc(d.seller.name)}</h1><p>منتجات البائع في سوقنا</p></section>
    <p style="margin:14px 0"><a class="btn wa" target="_blank" rel="noopener" href="https://wa.me/${esc(d.seller.whatsapp)}">💬 تواصل واتساب</a></p>
    ${d.listings.length?'<div class="grid">'+d.listings.map(card).join('')+'</div>':'<p class="center muted">لسه ما في منتجات منشورة.</p>'}`;
    bindFavs(app);
  }catch(e){app.innerHTML='<p class="center">⚠️ '+esc(e.message)+'</p>'}
}

function trackVisit() {
  if ((location.hash || '').startsWith('#/admin')) return;
  try {
    const data = JSON.stringify({ path: location.pathname + location.hash, referrer: document.referrer || '' });
    if (navigator.sendBeacon) navigator.sendBeacon('/api/visit', new Blob([data], { type: 'application/json' }));
    else fetch('/api/visit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: data, keepalive: true }).catch(() => {});
  } catch {}
}
function route() {
  trackVisit();
  const hash = location.hash || '#/';
  const m = hash.match(/^#\/listing\/(\d+)$/);
  if (m) return detail(m[1]);
  if (hash === '#/post') return post();
  if (hash === '#/favorites') return favorites();
  if (hash === '#/admin') return admin();
  if (hash === '#/account') return account();
  const sm = hash.match(/^#\/seller\/(\d+)$/);
  if (sm) return sellerStore(sm[1]);
  return home();
}
window.addEventListener('hashchange', route);
route();
