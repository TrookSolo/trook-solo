'use strict';
const {
  regions,
  icons,
  places: allRecords
} = window.TROOK_DATA, places = allRecords.filter(p => !p.alias), byId = new Map(places.map(p => [p.id, p])), byRegion = new Map(regions.map(r => [r.id, r]));
for (const record of allRecords)
  if (record.alias) byId.set(record.id, byId.get(record.alias));
const canonical = k => byId.get(String(k))?.id || String(k);
const introText = p => p.desc || p.g.summary || p.g.belt || p.g.position || [p.cat[0], p.area || p.g.pr].filter(Boolean).join(' · ');
const $ = s => document.querySelector(s),
  esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  } [c])),
  ic = (k, n = 21) => `<svg aria-hidden="true" class="icon" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[k]||icons.compass||''}</svg>`,
  link = (h, s, i = '', cls = 'txt') => `<a class="${cls}" href="#${esc(h)}">${i?ic(i):''}${esc(s)}</a>`,
  btn = (a, s, i = '', id = '', cls = 'btn outline', attr = '') => `<button type="button" class="${cls}" data-do="${a}" data-id="${esc(id)}" ${attr}>${i?ic(i):''}${esc(s)}</button>`,
  ext = (u, s, cls = 'btn outline') => /^https?:\/\//i.test(u) ? `<a class="${cls}" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(s)} ${ic('external-link',15)}</a>` : '',
  box = s => `<section class="box">${s}</section>`,
  wrap = s => `<div class="wrap inner">${s}</div>`,
  intro = (h, p = '') => `<div class="page-head"><div><h1>${esc(h)}</h1><p>${esc(p)}</p></div></div>`,
  heading = (h, a = '') => `<div class="heading"><h2>${esc(h)}</h2>${a}</div>`,
  note = s => `<div class="note">${ic('info')}<span>${esc(s)}</span></div>`;
let storageOK = true;

function read(k, d) {
  let v;
  try {
    v = localStorage.getItem(k)
  } catch {
    storageOK = false;
    return d
  }
  if (v == null) return d;
  try {
    return JSON.parse(v)
  } catch {
    return v === 'dark' || v === 'light' ? v : d
  }
}

function save(k, v) {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true
  } catch {
    storageOK = false;
    return false
  }
}
const arr = v => Array.isArray(v) ? v.map(canonical).filter(k => byId.has(k)) : [];
let visited = new Set(arr(read('trook-visited-v1', []))),
  favs = new Set(arr(read('trook-v2', []))),
  trip = Array.from(new Set(arr(read('trook-trip', [])))),
  dark = read('trook-tr-theme', read('trook-theme', 'light')) === 'dark',
  view = 'home',
  id = '',
  params = new URLSearchParams(),
  limit = 24,
  selectedRoute = new Set(),
  toastTimer;
const categories = [...new Set(places.flatMap(p => p.cat))].sort((a, b) => a.localeCompare(b, 'ar'));
const categoryIcons = {
  'جبال ومرتفعات': ['mountain-snow', 'mountain'],
  'غابات': ['trees', 'forest'],
  'بحيرات وسدود': ['waves', 'water'],
  'شلالات': ['droplets', 'water'],
  'شواطئ وسواحل': ['waves', 'sand'],
  'قرى وريف': ['house', 'forest'],
  'وديان وكهوف': ['mountain', 'mountain'],
  'إطلالات': ['binoculars', 'mountain'],
  'حدائق وتنزه': ['trees', 'forest'],
  'مغامرات': ['bike', 'mountain'],
  'تاريخ': ['landmark', 'sand'],
  'طبيعة أخرى': ['compass', 'forest']
};
const sym = (cat, cls = '') => {
  const [k, t] = categoryIcons[cat] || ['compass', 'forest'];
  return `<div class="symbol ${t} ${cls}" aria-hidden="true">${ic(k,64)}</div>`
};
const pages = [
  ['home', 'الرئيسية', 'house'],
  ['destinations', 'المناطق', 'globe-2'],
  ['explore', 'استكشف', 'compass'],
  ['smart', 'وين أروح؟', 'map-pin'],
  ['visits', 'سجل الزيارات', 'circle-check'],
  ['routes', 'المسارات', 'car'],
  ['plan', 'رحلتي', 'calendar-days'],
  ['saved', 'المفضلة', 'heart'],
  ['budget', 'الميزانية', 'calculator'],
  ['guide', 'دليل المسافر', 'book-open']
];
const photoData = window.TROOK_PHOTOS,
  localPhotos = window.TROOK_LOCAL_PHOTOS || {};

function photoCredit(k) {
  const x = photoData.photos[k];
  return `<a href="${esc(x.source)}" target="_blank" rel="noopener noreferrer">${esc(x.author)} · ${esc(x.provider||'Wikimedia Commons')}</a> · <a href="${esc(x.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(x.license)}</a>${['wikidata','commons-auto'].includes(x.match)?' · مطابقة آلية غير مراجعة بصرياً':''}`
}

function photoMedia(k, cat, label = '', eager = false) {
  const x = photoData.photos[k];
  if (!x) return sym(cat);
  if (x.localOnly && !localPhotos[k]) return `<div class="photo-media photo-missing">${sym(cat)}<span class="photo-badge">الصورة بانتظار تنزيلها عند النشر</span></div>`;
  return `<div class="photo-media">${sym(cat)}<img class="destination-photo" src="${esc(localPhotos[k]||x.url)}" data-photo="${esc(k)}" data-remote="${esc(x.localOnly?'':x.url)}" data-alternate="${esc(x.localOnly?'':x.alternate)}" data-original="${esc(x.localOnly?'':x.original)}" alt="${esc(x.title)}" loading="${eager?'eager':'lazy'}" decoding="async" referrerpolicy="no-referrer"><span class="photo-badge">${esc(label||x.title)}${['wikidata','commons-auto'].includes(x.match)?' · مطابقة آلية':''}</span></div>`
}

function missingPhoto(p) {
  return `<div class="photo-media photo-missing" data-missing-place="${esc(p.id)}">${sym(p.cat[0])}<span class="photo-badge">لا توجد صورة موثقة</span></div>`
}

function placePhoto(p, eager = false) {
  const keys = photoData.exact[p.id] || [];
  return keys.length ? photoMedia(keys[0], p.cat[0], photoData.photos[keys[0]].title, eager) : missingPhoto(p)
}

function regionPhoto(r) {
  const key = photoData.regions[r.id];
  return photoMedia(key, 'غابات', photoData.photos[key]?.title || 'صورة المنطقة')
}

function photoGallery(p) {
  const keys = photoData.exact[p.id] || [];
  return box(`<h2>صور الوجهة</h2>${keys.length?`<div class="photo-gallery">${keys.map(k=>`<figure>${photoMedia(k,p.cat[0])}<figcaption>${photoCredit(k)}</figcaption></figure>`).join('')}</div>`:`<p>لم تتوفر صورة موثقة لهذا المكان بعينه. لا نستخدم صور وجهات أخرى بديلاً عنها.</p>`}${(window.TROOK_DATA.webPhotoSources?.[p.id]||[]).length?`<div class="box"><h3>صور منشورة لدى مصادر أخرى</h3><p>افتح المصدر لمشاهدة الصور الأصلية؛ لا تُنسخ الصور المحمية إلى الموقع.</p><div class="actions">${window.TROOK_DATA.webPhotoSources[p.id].map(s=>ext(s.url,s.label)).join('')}</div></div>`:''}<div class="actions">${ext('https://www.google.com/search?tbm=isch&q='+encodeURIComponent(mapQuery(p)),'شاهد صور هذه الوجهة')}${ext('https://www.google.com/maps/search/?'+new URLSearchParams({api:'1',query:mapQuery(p)}),'صور الزوار في الخرائط')}<a class="btn outline" href="photo-credits.html">مصادر الصور والتراخيص</a></div>`)
}

function categoryPhotos() {
  return `<div class="photo-category-grid">${Object.entries(photoData.categories).map(([cat,k])=>`<a href="#explore?cat=${encodeURIComponent(cat)}">${photoMedia(k,cat)}<strong>${esc(cat)}</strong></a>`).join('')}</div>`
}
// Keep fallback artwork visible until a genuine image has loaded. No broken-image icon.
document.addEventListener('load', e => {
  if (e.target.matches?.('img.destination-photo')) e.target.closest('.photo-media')?.classList.add('loaded')
}, true);
document.addEventListener('error', e => {
  let img = e.target;
  if (!img.matches?.('img.destination-photo')) return;
  let wrap = img.closest('.photo-media');
  if (img.dataset.remote && !img.dataset.retried && !img.dataset.altTried && img.getAttribute('src') !== img.dataset.remote) {
    img.dataset.retried = '1';
    img.src = img.dataset.remote;
    return
  }
  if (!img.dataset.altTried && img.dataset.alternate && img.getAttribute('src') !== img.dataset.alternate) {
    img.dataset.altTried = '1';
    img.src = img.dataset.alternate;
    return
  }
  if (!img.dataset.originalTried && img.dataset.original && img.getAttribute('src') !== img.dataset.original) {
    img.dataset.originalTried = '1';
    img.src = img.dataset.original;
    return
  }
  img.hidden = true;
  wrap?.classList.remove('loaded');
  let badge = wrap?.querySelector('.photo-badge');
  if (badge) badge.textContent = 'الصورة غير متاحة الآن'
}, true);

function logo() {
  return `<a class="brand" href="#home" dir="ltr"><img src="mark.svg" alt=""><span>TROOK<small>TRAVEL</small></span></a>`
}

function header() {
  $('#header').innerHTML = `<div class="wrap bar">${btn('menu','', 'menu','', 'round hamburger','aria-label="القائمة" aria-expanded="false"')}${logo()}<nav class="desktop">${pages.slice(0,6).map(([k,l])=>`<div class="navitem ${view===k?'active':''}">${link(k,l)}</div>`).join('')}</nav><div class="headtools">${btn('theme','',dark?'sun':'moon','','round theme','aria-label="تبديل الوضع الفاتح والداكن"')}<a class="round topheart" href="#saved" aria-label="المفضلة">${ic('heart')}<b id="savedCount" ${favs.size?'':'hidden'}>${favs.size}</b></a>${link('smart','وين أروح؟','map-pin','btn headplan')}</div></div><nav id="mobileMenu" hidden>${pages.map(([k,l,i])=>link(k,l,i)).join('')}${btn('theme',dark?'الوضع الفاتح':'الوضع الداكن',dark?'sun':'moon','','txt')}</nav>`; // fix hamburger explicitly
  const menu = $('.hamburger');
  menu.dataset.do = 'menu';
  menu.innerHTML = ic('menu');
  $('#footer').innerHTML = `<div class="wrap foot">${logo()}<nav>${pages.slice(5).map(([k,l,i])=>link(k,l,i)).join('')}<a class="txt" href="directory.html">الدليل النصي</a><a class="txt" href="photo-credits.html">حقوق الصور</a>${btn('install','تثبيت التطبيق','download','','txt')}</nav><a class="txt" href="sources.html">المراجع والمنهج</a><small>© TROOK TRAVEL • TÜRKİYE</small></div><nav class="bottomnav" aria-label="التنقل">${[['home','الرئيسية','house'],['explore','استكشف','compass'],['smart','وين أروح؟','map-pin'],['visits','زياراتي','circle-check'],['plan','رحلتي','calendar-days'],['saved','المفضلة','heart']].map(([k,l,i])=>link(k,l,i,view===k?'active':'')).join('')}</nav>`
}

function toast(s) {
  const el = $('#toast');
  el.textContent = s;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400)
}

function persist(k, v) {
  if (!save(k, v)) {
    toast('الحفظ الدائم غير متاح؛ التعديل محفوظ مؤقتاً فقط.');
    return false
  }
  return true
}

function stat() {
  let n = visited.size;
  return `<div class="stats"><a class="stat" href="#visits?status=all"><strong>${places.length}</strong>جميع الوجهات</a><a class="stat" href="#visits?status=pending"><strong>${places.length-n}</strong>لم تتم زيارتها</a><a class="stat" href="#visits?status=done"><strong>${n}</strong>تمت زيارتها</a></div><progress class="progress" max="${places.length}" value="${n}" aria-label="تقدم الزيارات"></progress><small>${(100*n/places.length).toFixed(1)}% من الدليل</small>`
}
const regionCount = r => places.filter(p => p.region === r.id).length;

function regionCards() {
  return `<div class="region-grid">${regions.map(r=>`<a class="region-card" href="#region/${r.id}"><div class="region-photo">${regionPhoto(r)}</div><div><h3>${esc(r.name)}</h3><p>${regionCount(r)} وجهة · ${esc(r.distance)}</p><small>${esc(r.desc)}</small></div><span class="arrow">${ic('chevron-left')}</span></a>`).join('')}</div>`
}

function visitButton(p) {
  let done = visited.has(p.id);
  return btn('visit', done ? 'تمت الزيارة · تراجع' : 'تسجيل الزيارة', done ? 'circle-check' : 'check', p.id, 'btn outline ' + (done ? 'visit-active' : ''), `aria-pressed="${done}"`)
}

function favButton(p, cls = 'heart') {
  return btn('fav', '', 'heart', p.id, cls, `aria-pressed="${favs.has(p.id)}" aria-label="المفضلة: ${esc(p.name)}"`)
}

function cards(ps) {
  return `<div class="grid results">${ps.map(p=>`<article class="pcard" data-place="${p.id}">${favButton(p)}<a href="#place/${p.id}"><div class="thumb">${placePhoto(p)}<span class="tag">${esc(p.cat[0])}</span></div><div class="pcopy"><div class="tiny">${esc(byRegion.get(p.region).name)}${visited.has(p.id)?'<span class="visited-label">✓ تمت الزيارة</span>':''}</div><h3>${esc(p.name)}</h3><small dir="auto">${esc(p.local)}</small><p>${esc(introText(p))}</p></div></a><div class="card-actions">${visitButton(p)}${btn('trip',trip.includes(p.id)?'في رحلتي':'أضف للرحلة','plus',p.id)}</div></article>`).join('')}</div>`
}

function opts(items, val = '') {
  return items.map(([k, v]) => `<option value="${esc(k)}" ${k===val?'selected':''}>${esc(v)}</option>`).join('')
}
const regionOpts = () => [
    ['', 'كل المناطق'], ...regions.map(r => [r.id, r.name])
  ],
  catOpts = () => [
    ['', 'كل التصنيفات'], ...categories.map(c => [c, c])
  ];

function home() {
  return `<section class="hero"><div id="scene"><div class="scene">${photoMedia(photoData.hero,'بحيرات وسدود','منتزه البحيرات السبع',true)}</div></div><div class="heroContent wrap"><h1>اكتشف العالم <em>بطريقتك.</em></h1><p>دليلك لاستكشاف ريف تركيا، من غابات إسطنبول إلى الجبال والبحيرات والقرى الخفية.</p><form id="heroSearch" class="heroSearch"><label>${ic('search',24)}<input type="search" name="q" placeholder="ابحث عن وجهة أو معلم…" aria-label="بحث"></label><label>${ic('map-pin')}<select name="region" aria-label="المنطقة">${opts(regionOpts())}</select></label><button class="btn gold" type="submit">${ic('search')} بحث</button></form><div class="quick">${['جبال ومرتفعات','غابات','بحيرات وسدود','شلالات','قرى وريف'].map(c=>link('explore?cat='+encodeURIComponent(c),c,(categoryIcons[c]||[])[0])).join('')}</div><p class="signature">من رحلاتي وذكرياتي، إلى مغامراتكم القادمة.</p></div></section><div class="wrap sections"><section class="smart-home"><div><span class="smart-home-label">TROOK • رفيق الطريق</span><h2>وين أروح الآن؟</h2><p>حدد موقعك، اختر من 1 إلى 10 وجهات، استبدل ما لا يناسبك، وانطلق على مسار خاص بك.</p></div>${link('smart','اكتشف حولي الآن','map-pin','btn gold')}</section><section>${heading('مغامراتك في تركيا 🇹🇷',link('visits','سجل الزيارات','circle-check','txt all-link'))}${stat()}</section><section>${heading('استكشف حسب الطبيعة')}${categoryPhotos()}<p class="photo-progress">مكتبة الصور: ${Object.keys(photoData.exact).length} من ${places.length} وجهة لها مصادر صور مخصصة · ${places.filter(p=>(photoData.exact[p.id]||[]).some(k=>localPhotos[k])).length} بصورة محلية · <a href="photo-credits.html">المصادر والتراخيص</a> · <a href="photo-review.html">استكمال الصور</a></p></section><section>${heading('استكشف المناطق',link('destinations','جميع المناطق','layout-grid','txt all-link'))}${regionCards()}</section><section>${heading('أفكار للاستكشاف',link('explore','كل الوجهات','compass','txt all-link'))}${cards(['0','18','33','49','69','79','92','294'].map(x=>byId.get(x)).filter(Boolean))}</section><section class="banner"><div><h2>رحلة على مقاسك</h2><p>اجمع وجهاتك المفضلة في مسار بالسيارة وسجل كل مغامرة.</p>${link('plan','خطط رحلتك','calendar-days','btn gold')}</div></section><section>${heading('كل ما تحتاجه للسفر')}<div class="toolgrid">${pages.slice(3).map(([k,l,i])=>link(k,l,i,'tool')).join('')}</div></section></div>`
}

function filters(status = 'all', region = '', cat = '', q = '') {
  return `<form id="filters" class="box"><div class="filterbar"><input name="q" type="search" placeholder="بالعربية أو التركية أو الإنجليزية" value="${esc(q)}" aria-label="بحث الوجهات"><select name="region" aria-label="المنطقة">${opts(regionOpts(),region)}</select><select name="cat" aria-label="التصنيف">${opts(catOpts(),cat)}</select></div><div class="filters" role="group" aria-label="حالة الزيارة">${[['all','الكل'],['pending','لم تتم زيارتها'],['done','تمت زيارتها']].map(([k,l])=>btn('status',l,'',k,'pill '+(status===k?'selected':''),`aria-pressed="${status===k}"`)).join('')}</div><input type="hidden" name="status" value="${esc(status)}"></form><div id="searchResults" aria-live="polite"></div>`
}

function resultList() {
  const f = $('#filters');
  if (!f) return;
  const v = Object.fromEntries(new FormData(f));
  let norm = s => String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLocaleLowerCase('tr').replace(/ı/g, 'i');
  let q = norm(v.q.trim());
  let results = places.filter(p => (!v.region || p.region === v.region) && (!v.cat || p.cat.includes(v.cat)) && (v.status === 'all' || visited.has(p.id) === (v.status === 'done')) && (!q || norm([p.name, p.local, p.g.en, p.g.pr, ...(p.aliases || []), p.cat.join(' '), p.area, byRegion.get(p.region).name].join(' ')).includes(q)) && (view !== 'saved' || favs.has(p.id)));
  $('#searchResults').innerHTML = `<div class="heading"><h2>${results.length} وجهة</h2><small>${v.status==='done'?'تمت زيارتها':v.status==='pending'?'لم تتم زيارتها':'نتائج البحث'}</small></div>${results.length?cards(results.slice(0,limit)):`<div class="empty">${v.status==='done'?'لا توجد وجهات مسجلة ضمن هذه النتائج. سجّل زيارتك من بطاقة أي وجهة.':'لا توجد وجهات مطابقة.'}</div>`}${results.length>limit?btn('more',`عرض المزيد (${results.length-limit})`,'chevron-down','','btn outline more'):''}`
}

function explorer() {
  let status = params.get('status') || (view === 'visits' ? 'pending' : 'all');
  if (!['all', 'pending', 'done'].includes(status)) status = 'all';
  let r = view === 'region' ? byRegion.get(id) : null;
  return wrap(intro(r ? r.name : view === 'visits' ? 'سجل مغامراتي' : view === 'saved' ? 'المفضلة' : 'استكشف تركيا', r ? r.desc : view === 'visits' ? 'سجل الأماكن التي زرتها وتابع الأماكن المتبقية.' : 'اختر المنطقة والتصنيف أو ابحث عن وجهة.') + (view === 'visits' ? stat() : '') + (r ? regionGuide(r) : '') + filters(status, r?.id || params.get('region') || '', params.get('cat') || '', params.get('q') || ''))
}
const mapQuery = p => {
  if (geo(p) && !p.g.areaPoint) return geo(p).join(",");
  let x = p.links.find(l => l.url.includes('/maps/search/') && l.label.includes('خرائط Google'));
  try {
    if (p.g.areaPoint) return p.local + ", " + p.g.pr + ", Türkiye";
    return new URL(x.url).searchParams.get('query') || p.local + ', Türkiye'
  } catch {
    return p.local + ', Türkiye'
  }
};

function direction(from, to, way = []) {
  const p = new URLSearchParams({
    api: '1',
    destination: mapQuery(to),
    travelmode: 'driving',
    avoid: 'tolls,ferries'
  });
  if (from) p.set('origin', mapQuery(from));
  if (way.length) p.set('waypoints', way.map(mapQuery).join('|'));
  return 'https://www.google.com/maps/dir/?' + p
}

function mapLink(p, term = 'tourist attractions') {
  return 'https://www.google.com/maps/search/?' + new URLSearchParams({
    api: '1',
    query: term + ' near ' + mapQuery(p)
  })
}

function detail(p) {
  if (!p) return wrap(intro('الوجهة غير موجودة') + link('explore', 'العودة للاستكشاف'));
  let mainLinks = [{
      url: direction(null, p),
      label: 'القيادة مع تجنب الرسوم'
    }, {
      url: gm(mapQuery(p)),
      label: 'خرائط Google'
    }, p.links[2]],
    services = p.links.slice(3);
  return wrap(`<div class="crumb">${link('home','الرئيسية')} / ${link('region/'+p.region,byRegion.get(p.region).name)} / ${esc(p.name)}</div><section class="spot"><div class="detail-cover">${placePhoto(p,true)}</div><div class="info"><div class="row">${p.cat.map(c=>`<span class="chip">${esc(c)}</span>`).join('')}</div><h1>${esc(p.name)}</h1><p class="local" dir="auto">${esc(p.local)}</p><p dir="auto" class="en-name">${esc(p.g.en)}</p><p>${esc(introText(p))}</p><div class="actions">${visitButton(p)}${favButton(p,'btn outline')}${btn('trip',trip.includes(p.id)?'في رحلتي':'أضف إلى رحلتي','plus',p.id)}</div></div></section>${fieldGuide(p)}${photoGallery(p)}${box(`<h2>تفاصيل الوصول والمواصلات</h2><p>${p.g.xy?"للمعلم نقطة على الخريطة. قد يختلف مدخل المركبات عنها.":"تفتح الخريطة بحثًا بالاسم."}</p><div class="detailfacts">${p.facts.filter(f=>!p.g.entry&&p.g.entry!==0||!f.text.includes('الرسوم')&&!f.text.includes('رسوم')).map(f=>`<div>${f.url?ext(f.url,f.text,'source-link'):esc(f.text)}</div>`).join('')}</div><div class="actions">${mainLinks.map((l,i)=>ext(l.url,l.label,i===0?'btn gold':'btn outline')).join('')}</div>`)}${p.extra.length?box(`<details><summary>ملاحظات الدليل السابق · غير محدّثة</summary><div class="detailfacts">${p.extra.map(([k,v])=>`<div><b>${esc(k)}</b><p>${esc(v)}</p></div>`).join('')}</div></details>`):''}${p.note&&!p.g.source?note(p.note):''}${box(`<h2>بحث إضافي عن الأنشطة والخدمات</h2><p>روابط البحث عن مزودي الخدمة وليست حجوزات مؤكدة. تحقق من السعر والتوفر والرخصة قبل الدفع.</p><div class="actions">${services.map(l=>ext(l.url,l.label)).join('')}${ext(mapLink(p,'hotel'),'الفنادق')}${ext(mapLink(p,'eczane'),'الصيدليات')}${ext(mapLink(p,'hastane'),'المستشفيات')}</div>`)}${box(`<h2>ما وجهتك التالية؟</h2><p>خطط لرحلة انطلاقاً من هذه الوجهة، مع استبعاد الأماكن التي زرتها.</p>${link('smart?anchor='+p.id,'اقترح لي رحلة من هنا','map-pin','btn gold')}`)}${nearSection(p)}`)
}

function tripList() {
  return trip.length ? trip.map((k, i) => {
    let p = byId.get(k);
    return `<div class="route-stop"><div>${link('place/'+k,(i+1)+'. '+p.name,'map-pin')}<small>${esc(p.local)} ${visited.has(k)?' · تمت الزيارة':''}</small></div><div class="actions compact">${btn('moveup','↑','',k)}${btn('movedown','↓','',k)}${visitButton(p)}${btn('trip','حذف','x',k)}</div></div>`
  }).join('') : '<div class="empty">أضف وجهات من الاستكشاف لتظهر هنا.</div>'
}

function routeBatches() {
  if (!trip.length) return '';
  let parts = [];
  for (let i = 0; i < trip.length; i += 3) {
    let ids = trip.slice(i, i + 4);
    if (i && ids.length === 1) break;
    parts.push(ext(direction(ids.length > 1 ? byId.get(ids[0]) : null, byId.get(ids.at(-1)), ids.slice(1, -1).map(k => byId.get(k))), 'المسار ' + (parts.length + 1), 'btn gold'))
  }
  return parts.join('')
}

function planPage() {
  return wrap(intro('رحلتي', 'رتّب وجهاتك، غيّر ترتيب المحطات، وافتح المسارات في خرائط Google.') + box(`<h2>وجهات الرحلة (${trip.length})</h2>${tripList()}${driveLabel(trip)}${trip.length<=15?driveBlock(trip.map(k=>geo(byId.get(k))),"تقدير طريق المحطات"):""}<div class="actions">${link('explore','إضافة وجهات','plus','btn')}${btn('export','تصدير CSV','download')}${btn('backup','نسخة احتياطية','download')}</div>`) + box(`<h2>مسارات القيادة</h2><p>تُقسّم القائمة إلى مسارات من أربع محطات كحد أقصى، بترتيبك المحدد. لا يتم تحسين المسافة آلياً.</p><div class="actions">${routeBatches()}</div>${note('تجنب الرسوم والعبّارات تفضيل للخرائط وليس ضماناً؛ تحقق من HGS والجسور.')}`))
}

function routesPage() {
  return wrap(intro('المسارات والمواصلات', 'حدد نقطة الانطلاق والوجهة لفتح مسار القيادة.') + box(`<form id="routeForm"><div class="formgrid two"><label class="field">من<select name="from">${opts([['','موقعي الحالي في خرائط Google'],...places.map(p=>[p.id,p.name+' · '+p.local])])}</select></label><label class="field">إلى<select name="to" required>${opts([['','اختر الوجهة'],...places.map(p=>[p.id,p.name+' · '+p.local])])}</select></label></div><div class="actions"><button class="btn gold" type="submit">${ic('car')} فتح مسار القيادة</button></div></form>${note('نستخدم النقطة عند توفّرها واسم الموقع للوجهات الواسعة أو غير المحددة. راجع المدخل في الخرائط.')}`) + box(`<h2>مسارات رحلتي</h2><div class="actions">${routeBatches()||link('plan','أنشئ قائمة وجهاتك','calendar-days','btn')}</div>`))
}
const budgetFields = [
  ['km', 'المسافة الإجمالية (كم)', 300],
  ['fuel', 'استهلاك الوقود (لتر/100كم)', 8],
  ['price', 'سعر لتر الوقود (ليرة)', 0],
  ['people', 'عدد الأشخاص', 1],
  ['days', 'الأيام', 1],
  ['food', 'طعام الشخص يومياً (ليرة)', 0],
  ['stay', 'السكن الإجمالي (ليرة)', 0],
  ['extra', 'الأنشطة والرسوم (ليرة)', 0],
  ['rate', 'ليرة لكل ريال سعودي', baseFX]
];

function budgetPage() {
  let d = read('trook-tr-budget', {});
  return wrap(intro('حاسبة الميزانية', 'أدخل أسعار حجوزاتك الفعلية للحصول على إجمالي تقديري.') + box(`<form id="budgetForm"><div class="formgrid two">${budgetFields.map(([k,l,v])=>`<label class="field">${l}<input name="${k}" type="number" min="${['people','days'].includes(k)?1:0}" step="any" value="${esc(d?.[k]??v)}"></label>`).join('')}</div><div id="budgetTotal" class="note" aria-live="polite"></div><div class="actions"><button class="btn gold" type="submit">حفظ الميزانية</button></div></form>${note('سعر الصرف المبدئي من البنك المركزي التركي في 11 ديسمبر 2026. حدّثه مع سعر الوقود لتاريخ رحلتك.')}`))
}

function calc() {
  let f = $('#budgetForm');
  if (!f) return;
  let d = Object.fromEntries(new FormData(f)),
    n = k => Math.max(0, +d[k] || 0),
    total = n('km') * n('fuel') / 100 * n('price') + n('people') * n('days') * n('food') + n('stay') + n('extra');
  $('#budgetTotal').innerHTML = `<div><b>الإجمالي: ${total.toLocaleString('ar-SA',{maximumFractionDigits:2})} ليرة</b>${n('rate')?`<p>${(total/n('rate')).toLocaleString('ar-SA',{maximumFractionDigits:2})} ريال سعودي</p>`:''}</div>`;
  return d
}
const message = 'Merhaba, etkinliğiniz için fiyat ve müsaitlik bilgisi alabilir miyim? Tek kişi katılabilir mi? Ehliyet gerekiyor mu? Kendi aracımla gelebilir miyim? Otopark var mı? Ödeme ve iptal koşulları nelerdir?';

function guide() {
  return wrap(intro('دليل المسافر', 'معلومات عملية وأدوات السفر إلى تركيا.') + box(`<h2>الطرق والقيادة</h2><p>اختر تجنب الطرق المدفوعة والعبّارات في الخرائط، وتحقق من رسوم HGS والجسور عند استئجار السيارة. في الشتاء تحقق من إغلاق الطرق والثلوج قبل دخول المرتفعات. احمل ملابس دافئة وماء وحمّل الخرائط للاستخدام دون اتصال. الطوارئ 112.</p>`) + box(`<h2>رسالة للمنظم التركي</h2><textarea id="message" readonly>${esc(message)}</textarea><p>مرحباً، ما السعر والتوفر؟ هل يمكن لشخص واحد المشاركة؟ هل تلزم رخصة؟ هل يمكن الوصول بسيارتي؟ وهل يوجد موقف؟ وما شروط الدفع والإلغاء؟</p>${btn('copy','نسخ الرسالة','copy')}`) + box(`<h2>حفظ البيانات ونقلها</h2><p>الزيارات والمفضلة والرحلة محفوظة محلياً في متصفحك. خذ نسخة احتياطية قبل تغيير الجهاز أو مسح بيانات الموقع.</p><div class="actions">${btn('backup','تنزيل نسخة احتياطية','download')}<label class="field">استعادة النسخة<input id="restore" type="file" accept="application/json,.json"></label>${btn('install','تثبيت التطبيق','download')}</div>`) + box(`<h2>المصادر وحدود المعلومات</h2><p>تم نقل 477 وجهة من نسخة تركيا السابقة دون إعادة التحقق الخارجي من كل موقع. المبالغ احتياطيات تخطيطية وليست أسعاراً مؤكدة. الخدمات والمواسم معلومات عامة. الاقتراحات الجغرافية ليست قياسات قيادة. الأيقونات توضيحية وليست صوراً للمكان.</p><div class="actions">${ext('https://bolge1.tarimorman.gov.tr/Menu/45/Tabiat-Parklari','وزارة الزراعة والغابات: المحميات')}${ext('https://www.visit.istanbul/belgrad-forest','دليل إسطنبول: غابات بلغراد')}${ext('https://www.ktb.gov.tr/EN-99818/istanbul---polonezkoy.html','وزارة السياحة: بولونيز كوي')}</div>`))
}
const smart = {
  skip: true,
  easy: false,
  paved: false,
  tolls: true,
  season: true,
  activity: '',
  max: 0,
  cap: 0,
  time: 0,
  complete: false,
  slot: 60,
  date: trDate(),
  region: '2',
  anchor: '34',
  count: 5,
  cat: '',
  wide: false,
  returnHome: false,
  gps: null,
  geoMessage: 'مثال مبدئي: كارتبه. اختر موقعك يدوياً أو اسمح للموقع باستخدام GPS.',
  offers: [],
  choice: null,
  excluded: new Set(),
  round: 0,
  locked: false
};

function smartKm(a, b) {
  const rad = x => x * Math.PI / 180;
  let h = Math.sin(rad(b[0] - a[0]) / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(rad(b[1] - a[1]) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, Math.max(0, h))))
}

function smartStart() {
  return smart.gps ? smart.gps.map(x => x.toFixed(6)).join(',') : smart.anchor ? mapQuery(byId.get(smart.anchor)) : ''
}

function smartURL(origin, stops) {
  const q = new URLSearchParams({
    api: '1',
    destination: stops.at(-1),
    travelmode: 'driving',
    ...(smart.tolls ? {
      avoid: 'tolls,ferries'
    } : {})
  });
  if (origin) q.set('origin', origin);
  if (stops.length > 1) q.set('waypoints', stops.slice(0, -1).join('|'));
  return 'https://www.google.com/maps/dir/?' + q
}

function smartSegments(ids) {
  const start = smartStart(),
    stops = ids.map(k => mapQuery(byId.get(k)));
  if (smart.returnHome && start) stops.push(start);
  let out = [],
    origin = start;
  for (let i = 0; i < stops.length; i += 4) {
    let part = stops.slice(i, i + 4);
    out.push({
      url: smartURL(origin, part),
      labels: part.map((q, j) => ids[i + j] ? byId.get(ids[i + j]).name : 'العودة لنقطة البداية')
    });
    origin = part.at(-1)
  }
  return out
}

function render(reset = true) {
  if (regionMap) {
    regionMap.remove();
    regionMap = null
  }
  if (reset) {
    ++gpsTicket;
    nearLimits.fill(6);
    openBands.clear();
    pricesCache = {}
  }
  let [path, search] = location.hash.slice(1).split('?');
  [view, id = ''] = (path || 'home').split('/');
  if (view === 'place') id = canonical(id);
  params = new URLSearchParams(search || '');
  if (view === 'smart' && reset && byId.has(params.get('anchor'))) {
    let p = byId.get(params.get('anchor'));
    smart.region = p.region;
    smart.anchor = p.id;
    smart.gps = null;
    smart.geoMessage = 'نقطة البداية المختارة: ' + p.name;
    smartResetOffers();
    smartOffers()
  }
  document.documentElement.classList.toggle('dark', dark);
  header();
  let html;
  switch (view) {
    case 'home':
      html = home();
      break;
    case 'destinations':
      html = wrap(intro('مناطق تركيا', `${regions.length} منطقة و${places.length} وجهة طبيعية وسياحية.`) + regionCards());
      break;
    case 'explore':
    case 'visits':
    case 'saved':
    case 'region':
      html = explorer();
      break;
    case 'place':
      html = detail(byId.get(id));
      break;
    case 'smart':
      html = smartPage();
      break;
    case 'plan':
      html = planPage();
      break;
    case 'routes':
      html = routesPage();
      break;
    case 'budget':
      html = budgetPage();
      break;
    case 'guide':
      html = guide();
      break;
    default:
      html = home()
  }
  $('#main').innerHTML = (!storageOK ? `<div class="wrap local-storage-warning">${note('الحفظ الدائم غير متاح في هذا المتصفح. افتح الموقع عبر Safari أو Chrome.')}</div>` : '') + html;
  document.title = ($('#main h1')?.textContent || 'تركيا') + ' | TROOK TRAVEL';
  resultList();
  calc();
  costRender();
  if (view === 'region') initMap(id);
  if (reset) {
    window.scrollTo(0, 0);
    $('#main').focus({
      preventScroll: true
    })
  }
}

function refresh() {
  if ($('#filters')) {
    if (view === 'visits') {
      let s = $('.stats');
      if (s) {
        let holder = document.createElement('div');
        holder.innerHTML = stat();
        s.replaceWith(holder.firstElementChild);
        let progress = $('.progress');
        progress.value = visited.size;
        progress.nextElementSibling.textContent = (visited.size * 100 / places.length).toFixed(1) + '% من الدليل'
      }
    }
    header();
    resultList()
  } else {
    let y = scrollY;
    render(false);
    window.scrollTo(0, y)
  }
}

function download(name, content, type) {
  let u = URL.createObjectURL(new Blob([content], {
      type
    })),
    a = document.createElement('a');
  a.href = u;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(u), 1500)
}

function exportCSV() {
  const quote = x => '"' + String(x).replaceAll('"', '""') + '"';
  download('TROOK-trip.csv', '\ufeffArabic,Turkish,Region,Visited,Maps\n' + trip.map(k => {
    let p = byId.get(k);
    return [p.name, p.local, byRegion.get(p.region).name, visited.has(k) ? 'yes' : 'no', direction(null, p)].map(quote).join(',')
  }).join('\n'), 'text/csv;charset=utf-8')
}
let installEvent;
window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  installEvent = e
});
document.addEventListener('click', e => {
  let b = e.target.closest('[data-do]');
  if (!b) return;
  let k = b.dataset.id,
    a = b.dataset.do;
  if (a.startsWith('smart-')) {
    smartAction(a, k);
    return
  }
  switch (a) {
    case 'menu': {
      let m = $('#mobileMenu');
      m.hidden = !m.hidden;
      b.setAttribute('aria-expanded', String(!m.hidden));
      break
    }
    case 'theme':
      dark = !dark;
      persist('trook-tr-theme', dark ? 'dark' : 'light');
      document.documentElement.classList.toggle('dark', dark);
      header();
      break;
    case 'status': {
      let f = $('#filters');
      f.elements.status.value = k;
      f.querySelectorAll('[data-do=status]').forEach(n => {
        let yes = n === b;
        n.classList.toggle('selected', yes);
        n.setAttribute('aria-pressed', String(yes))
      });
      limit = 24;
      resultList();
      break
    }
    case 'more':
      limit += 24;
      resultList();
      break;
    case 'visit':
      if (!byId.has(k)) return;
      if (smart.skip) smartResetOffers();
      visited.has(k) ? visited.delete(k) : visited.add(k);
      if (persist('trook-visited-v1', [...visited])) toast(visited.has(k) ? 'تم تسجيل الزيارة' : 'تم التراجع عن الزيارة');
      refresh();
      break;
    case 'fav':
      if (!byId.has(k)) return;
      favs.has(k) ? favs.delete(k) : favs.add(k);
      if (persist('trook-v2', [...favs])) toast(favs.has(k) ? 'أضيفت للمفضلة' : 'أزيلت من المفضلة');
      refresh();
      break;
    case 'trip':
      if (!byId.has(k)) return;
      trip.includes(k) ? trip = trip.filter(x => x !== k) : trip.push(k);
      if (persist('trook-trip', trip)) toast(trip.includes(k) ? 'أضيفت لرحلتك' : 'أزيلت من الرحلة');
      refresh();
      break;
    case 'moveup':
    case 'movedown': {
      let i = trip.indexOf(k),
        j = i + (a === 'moveup' ? -1 : 1);
      if (i >= 0 && j >= 0 && j < trip.length) {
        [trip[i], trip[j]] = [trip[j], trip[i]];
        persist('trook-trip', trip);
        refresh()
      }
      break
    }
    case 'routepick':
      if (selectedRoute.has(k)) selectedRoute.delete(k);
      else if (selectedRoute.size < 3) selectedRoute.add(k);
      else {
        toast('ثلاث محطات إضافية كحد أقصى');
        return
      }
      $('#nearSection').outerHTML = nearSection(byId.get(id));
      break;
    case 'clearroute':
      selectedRoute.clear();
      $('#nearSection').outerHTML = nearSection(byId.get(id));
      break;
    case 'export':
      exportCSV();
      break;
    case 'backup':
      download('TROOK-Turkey-backup.json', JSON.stringify({
        version: 1,
        costs: planCosts(),
        theme: dark ? 'dark' : 'light',
        visited: [...visited],
        favs: [...favs],
        trip,
        budget: read('trook-tr-budget', {})
      }, null, 2), 'application/json');
      break;
    case 'copy':
      if (navigator.clipboard?.writeText) navigator.clipboard.writeText(message).then(() => toast('تم النسخ')).catch(() => {
        $('#message').select();
        toast('حدد النص للنسخ')
      });
      else {
        $('#message').select();
        toast('حدد النص للنسخ')
      }
      break;
    case 'install':
      if (installEvent) {
        installEvent.prompt();
        installEvent = null
      } else toast('على Safari: مشاركة ← إضافة إلى الشاشة الرئيسية.');
      break
  }
});
document.addEventListener('submit', e => {
  let f = e.target;
  if (f.id === 'smartForm') {
    e.preventDefault();
    smartInput(f);
    smart.round = 0;
    smartOffers();
    smartRedraw();
    $('#smartResults').scrollIntoView({
      block: 'start',
      behavior: 'smooth'
    });
    return
  }
  if (!['heroSearch', 'filters', 'routeForm', 'budgetForm'].includes(f.id)) return;
  e.preventDefault();
  let v = Object.fromEntries(new FormData(f));
  if (f.id === 'heroSearch') location.hash = 'explore?' + new URLSearchParams(v);
  if (f.id === 'filters') resultList();
  if (f.id === 'routeForm' && byId.has(v.to)) {
    if (v.from === v.to) {
      toast('اختر وجهتين مختلفتين');
      return
    }
    window.open(direction(byId.get(v.from), byId.get(v.to)), '_blank', 'noopener,noreferrer')
  }
  if (f.id === 'budgetForm' && persist('trook-tr-budget', calc())) toast('حُفظت الميزانية')
});
document.addEventListener('input', e => {
  if (e.target.form?.id === 'filters') {
    limit = 24;
    resultList()
  }
  if (e.target.form?.id === 'budgetForm') calc()
});
document.addEventListener('change', async e => {
  if (e.target.form?.id === 'filters') {
    limit = 24;
    resultList()
  }
  if (e.target.id === 'restore') {
    try {
      let x = JSON.parse(await e.target.files[0].text());
      if (x.version !== 1 || !Array.isArray(x.visited) || !Array.isArray(x.favs) || !Array.isArray(x.trip)) throw Error();
      visited = new Set(arr(x.visited));
      favs = new Set(arr(x.favs));
      trip = [...new Set(arr(x.trip))];
      persist('trook-visited-v1', [...visited]);
      persist('trook-v2', [...favs]);
      persist('trook-trip', trip);
      if (x.budget && typeof x.budget === 'object') persist('trook-tr-budget', x.budget);
      if (x.costs && typeof x.costs === 'object' && !Array.isArray(x.costs)) {
        const valid = {};
        for (const [k, v] of Object.entries(x.costs))
          if (byId.has(k) && v && typeof v === 'object') valid[canonical(k)] = Object.fromEntries(Object.entries(v).filter(([a, b]) => /^(v[0-9]|km|price|fuel|people)$/.test(a) && typeof b === 'string' && (b === '' || Number.isFinite(+b) && +b >= 0)));
        persist('trook-visit-costs-v1', valid)
      }
      if (['dark', 'light'].includes(x.theme)) {
        dark = x.theme === 'dark';
        persist('trook-tr-theme', x.theme)
      }
      pricesCache = {};
      smartResetOffers();
      toast('تمت استعادة البيانات');
      render(false)
    } catch {
      toast('ملف النسخة الاحتياطية غير صالح')
    }
  }
});
window.addEventListener('hashchange', () => {
  selectedRoute.clear();
  limit = 24;
  render()
});
window.addEventListener('load', () => {
  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw.js').catch(() => {})
});
render();
