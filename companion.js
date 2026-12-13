'use strict';
const tripStyles = [
  ['طبيعة واسترخاء', p => p.cat.some(c => /غابات|بحيرات|حدائق|شواطئ/.test(c))],
  ['مغامرات', p => p.cat.some(c => /مغامرات|جبال|كهوف/.test(c)) || eventList(p).some(a => a.tag === 'مغامرات')],
  ['شلالات وبحيرات', p => p.cat.some(c => /شلالات|بحيرات/.test(c))],
  ['ريف ومرتفعات', p => p.cat.some(c => /قرى|جبال/.test(c))],
  ['لقطات وإطلالات', p => p.cat.some(c => /إطلالات|شلالات|شواطئ|تاريخ/.test(c))],
  ['خارج المسار المعتاد', p => p.g.quiet],
  ['ثلوج', p => p.g.winter],
  ['اقتصادية حسب التكاليف المدخلة', p => costOf(p).filled > 0],
  ['جولة متنوعة', () => true]
];
let pricesCache = {},
  gpsTicket = 0;

function getMinutes(p) {
  let m = (p.extra.find(x => x[0].includes('المدة'))?.[1] || '').match(/(\d+(?:\.\d+)?)\s*(?:[–—-]\s*(\d+(?:\.\d+)?))?\s*(ساعة|ساعات|دقيقة|دقائق)/);
  return p.g.duration || (m ? Math.ceil(+m[1] * (m[3].startsWith('د') ? 1 : 60)) : smart.slot)
}

function costOf(p) {
  return pricesCache[p.id] || (pricesCache[p.id] = priceSum(budgetFor(p), 1))
}

function originPoint() {
  return smart.gps || geo(byId.get(smart.anchor))
}

function pointsFor(ids) {
  let start = originPoint(),
    pts = ids.map(k => geo(byId.get(k)));
  if (start) pts.unshift(start);
  if (start && smart.returnHome) pts.push(start);
  return pts
}

function cachedDrive(ids) {
  if (ids.length < 2) return null;
  let meters = 0,
    seconds = 0;
  for (let i = 1; i < ids.length; i++) {
    let edge = TROOK_DATA.road.pairs[ids[i - 1] + '_' + ids[i]];
    if (!edge) return null;
    meters += edge[0];
    seconds += edge[1]
  }
  return {
    km: meters / 1000,
    min: Math.round(seconds / 60)
  }
}

function driveLabel(ids, visits = 0) {
  const d = cachedDrive(ids);
  return d ? `<p class="g-tip">تقدير الطريق · ${decimal(d.km)} كم · ${d.min} دقيقة قيادة ${visits?' · '+(visits+d.min)+' دقيقة مع الزيارات':''}</p><small>OSRM · 13 ديسمبر 2026 · دون الازدحام أو خيارات التجنّب</small>` : ''
}

function roadText(x, y) {
  let d = cachedDrive([x, y]);
  return d ? ' · ' + decimal(d.km) + ' كم قيادة، نحو ' + d.min + ' د (OSRM)' : ''
}

function metrics(ids) {
  let pts = pointsFor(ids),
    sum = 0,
    unknown = 0,
    min = 0,
    missing = 0;
  for (const id of ids) {
    let p = byId.get(id),
      v = costOf(p);
    sum += v.value || 0;
    if (v.filled < 11) unknown++;
    if (!v.filled) missing++;
    min += getMinutes(p)
  }
  let km = pts.some(x => !x) || (!originPoint() && !!smart.anchor) ? null : pts.slice(1).reduce((a, pt, i) => a + smartKm(pts[i], pt), 0);
  const path = smart.gps || !smart.anchor ? [] : [smart.anchor, ...ids, ...(smart.returnHome ? [smart.anchor] : [])];
  const road = cachedDrive(path);
  return {
    sum,
    unknown,
    missing,
    min,
    km,
    road,
    path
  }
}

function fits(ids) {
  let m = metrics(ids);
  return (!smart.max || (m.km != null && m.km <= smart.max && (!m.road || m.road.km <= smart.max))) && (!smart.time || m.min + (m.road?.min || 0) <= 60 * smart.time) && (!smart.roadOnly || !!m.road) && (!smart.cap || (m.sum <= smart.cap && !m.missing)) && (!smart.complete || !m.unknown)
}

function sameLand(p, start) {
  return (p.g.island || '') === (start?.g.island || '')
}

function smartPool() {
  let xy = originPoint(),
    r = smart.region;
  let home = smart.gps ? places.filter(geo).map(z => [smartKm(smart.gps, geo(z)), z]).reduce((a, b) => b[0] < a[0] ? b : a)[1] : byId.get(smart.anchor);
  return places.filter(p => p.id !== smart.anchor && (!smart.skip || !visited.has(p.id)) && !smart.excluded.has(p.id) && !p.g.restrict && geo(p) &&
    (smart.gps || smart.wide && xy || p.region === r) &&
    (!smart.cat || p.cat.includes(smart.cat)) &&
    (!smart.activity || eventList(p).some(a => a.tag === smart.activity)) &&
    (!smart.easy || (!p.g.hard && !p.cat.some(c => /جبال|كهوف/.test(c)))) &&
    (!smart.paved || p.g.road === 'paved') &&
    (!smart.season || !p.g.season?.length || p.g.season.includes(+smart.date.slice(5, 7)))
  ).filter(p => sameLand(p, home)).map(p => ({
    p,
    d: xy ? smartKm(xy, geo(p)) : null
  })).filter(x => (!smart.gps || x.d <= (smart.max || (smart.wide ? 180 : 60))) && fits([x.p.id])).sort((a, b) => (a.d || 0) - (b.d || 0))
}

function buildOffer(items, count, style, offset = 0) {
  const ids = [];
  let prev = originPoint(),
    types = new Set();
  let remaining = items.slice();
  while (remaining.length && ids.length < count) {
    let scored = remaining.map(x => {
      let d = prev ? smartKm(prev, geo(x.p)) : 0;
      const last = ids.at(-1) || (smart.gps ? null : smart.anchor),
        edge = last && cachedDrive([last, x.p.id]);
      if (edge) d = edge.km;
      else if (last) d += 3;
      return {
        x,
        score: d + (style === 8 && types.has(x.p.cat[0]) ? 12 : 0) + (style === 7 ? (costOf(x.p).value || 0) / 10 : 0)
      }
    }).sort((a, b) => a.score - b.score);
    if (!ids.length && offset) {
      let i = offset % Math.min(12, scored.length);
      scored = scored.slice(i).concat(scored.slice(0, i))
    }
    let v = scored.find(z => fits([...ids, z.x.p.id]));
    if (!v) break;
    let p = v.x.p;
    ids.push(p.id);
    prev = geo(p);
    types.add(p.cat[0]);
    remaining = remaining.filter(x => x.p.id !== p.id && (!p.g.group || x.p.g.group !== p.g.group))
  }
  return ids
}

function smartOffers() {
  smart.choice = null;
  smart.locked = false;
  smart.offers = [];
  pricesCache = {};
  if ((smart.max || smart.returnHome) && !originPoint()) return;
  const pool = smartPool(),
    seen = new Set();
  for (let i of [8, 7, 1, 0, 5, 2, 3, 4, 6]) {
    let [name, test] = tripStyles[i], items = pool.filter(x => test(x.p));
    if (!items.length) continue;
    for (let j = 0; j < 3; j++) {
      const ids = buildOffer(items, smart.count, i, smart.round + j),
        sig = ids.slice().sort().join();
      if (!ids.length || seen.has(sig)) continue;
      smart.offers.push({
        ids,
        name,
        style: i
      });
      seen.add(sig);
      break
    }
  }
  if (smart.offers.length === 1 && pool.length > smart.count) {
    let ids = buildOffer(pool, smart.count, 8, smart.count + smart.round);
    if (ids.length && !seen.has(ids.slice().sort().join())) smart.offers.push({
      name: 'ترتيب بديل',
      ids,
      style: 8
    })
  }
}

function smartPage() {
  pricesCache = {};
  const input = (k, label, placeholder) => `<label class="field">${label}<input type="number" min="0" step="any" inputmode="decimal" name="${k}" value="${esc(smart[k]||'')}" placeholder="${placeholder}"></label>`;
  const check = (k, label) => `<label><input type="checkbox" name="${k}" ${smart[k]?'checked':''}> ${label}</label>`;
  if (smart.skip && smart.choice) smart.choice.ids = smart.choice.ids.filter(k => !visited.has(k));
  let tags = [...new Set(places.flatMap(p => eventList(p).map(a => a.tag)))];
  return wrap(intro('وين أروح الآن؟', 'خطّط من موقعك أو اختر نقطة انطلاق. راجع مسافة الطريق قبل اعتماد الوقت.') + `<section class="box smart-settings"><div class="smart-kicker">${ic('map-pin')} نقطة الانطلاق</div><div class="actions">${btn('smart-gps','تحديد موقعي الحالي GPS','map-pin','','btn gold')}${btn('smart-clear-gps','تحديد يدوي','x')}</div><p id="smartGeo" role="status">${esc(smart.geoMessage)}</p>
 <form id="smartForm"><div class="formgrid two">
 <label class="field">المنطقة<select name="region">${opts(regions.map(r=>[r.id,r.name]),smart.region)}</select></label>
 <label class="field">البداية<select name="anchor">${opts([['',smart.gps?'موقعي الحالي':'اختيار من دليل المنطقة'],...places.filter(p=>p.region===smart.region).map(p=>[p.id,p.name+(geo(p)?'':' · موقع غير محدد')])],smart.anchor)}</select></label>
 <label class="field">عدد المحطات<select name="count">${opts(Array.from({length:10},(_,i)=>[String(i+1),String(i+1)]),String(smart.count))}</select></label>
 <label class="field">طبيعة الوجهة<select name="cat">${opts(catOpts(),smart.cat)}</select></label>
 <label class="field">نشاط موثّق<select name="activity">${opts([['','كل الأنشطة'],...tags.map(t=>[t,t])],smart.activity)}</select></label>
 <label class="field">يوم الرحلة<input name="date" type="date" value="${esc(smart.date)}" required></label>
 ${input('max','حد مجموع المسافات · كم','دون حد يدوي')}${input('time','الوقت المتاح · ساعات','دون حد')}
 ${input('cap','ميزانية فرد · ليرة','من التقديرات المحفوظة')}${input('slot','دقائق للمحطة بلا مدة منشورة','اختر وقتك')}
 </div><div class="smart-checks">${check('skip','استبعد ما زرته')}${check('easy','استبعد الطرق الصعبة المعروفة والجبال والأودية')}${check('paved','طرق معبّدة بمصدر فقط')}${check('tolls','اطلب تجنّب الرسوم والعبّارات')}${check('returnHome','العودة للبداية')}${check('wide','توسيع نطاق البحث حول نقطة البداية')}${check('season','استبعد ما يقع خارج موسمه المقترح')}${check('roadOnly','اشترط وجود تقدير قيادة محفوظ لكل مقطع')}${check('complete','تكلفة كاملة محفوظة فقط')}</div>
 <p class="list-note">نطاق GPS الافتراضي 60 كم، والموسّع 180 كم ما لم تدخل حدًا آخر. تُحتسب القيادة عند وجود تقدير للمسار الكامل. وإلا تُستخدم المسافة الجوية ووقت الزيارة فقط. التقديرات المحفوظة تتطلب بداية يدوية من وجهة مشمولة. حد الميزانية يستبعد المحطات بلا سعر، ويحسب البنود المعروفة فقط. قد تزيد الكلفة والمسافة بعد احتساب الطريق.</p>
 <div class="actions"><button class="btn gold" type="submit">${ic('compass')} اقترح لي رحلات</button>${btn('smart-reset','مسح الاستبعادات','x')}</div></form></section><div id="smartResults" aria-live="polite">${smartResults()}</div>${box('<h3>الموقع والخصوصية</h3><p>يبقى موقعك في ذاكرة الصفحة. يرسل فتح الملاحة الإحداثيات إلى Google Maps، ويرسل طلب حساب القيادة الاختياري نقاط المسار إلى OSRM. راجع المداخل وساعات الزيارة والطقس والرسوم. رقم الطوارئ 112.</p>')}`)
}

function quickMetrics(ids) {
  let m = metrics(ids);
  return `<div class="glance"><div>المجموع الجوي<strong>${m.km==null?'بداية غير محددة':decimal(m.km)+' كم'}</strong></div><div>وقت الزيارات المقترح<strong>${m.min} دقيقة</strong></div><div>${m.unknown?'المعروف فقط':'تقدير الفرد'}<strong>${m.missing===ids.length?'غير مسعّر':money(m.sum)}</strong></div></div>${m.road?driveLabel(m.path,m.min):'<small>لا يتوفر تقدير قيادة كامل. اختر العرض لحساب الطريق عبر الإنترنت.</small>'}${m.unknown?'<small>بنود ناقصة في '+m.unknown+' محطة. لا يُفترض أن الزيارة مجانية.</small>':''}${!originPoint()?note('لم تُحسب وصلة الانطلاق أو العودة. اختر نقطة معروفة لتضمينها.'):''}${!fits(ids)?note('التعديل يتجاوز أحد حدودك المبدئية. راجع المسار قبل الاعتماد.'):''}`
}

function stopFacts(p) {
  let a = eventList(p),
    svc = nearServices(p, [2, 4, 15, 21, 22], 2),
    ct = new Set((p.g.near || []).map(s => s[0]));
  return `<p>${getMinutes(p)} د · ${esc(a.length?a.map(a=>a.name).join('، '):p.cat.join('، '))}</p>
 ${p.g.tip?'<p>'+esc(p.g.tip)+'</p>':''}${p.g.hard?'<small>⚠ راجع حالة طريق المرتفعات أو الوادي</small>':''}
 <small>${ct.size?'بالقرب · '+[...ct].slice(0,5).map(i=>serviceNames[i]).join('، '):'الخدمات غير مؤكدة'}</small>${svc.map(amenityItem).join('')}`
}

function reason(o) {
  return ['محطات في الغابة أو على الماء أو للتنزه', 'تجارب نشطة أو تضاريس جبلية', 'مسطحات مائية وشلالات', 'مراعٍ ومرتفعات وقرى', 'معالم وإطلالات للتصوير', 'محطات ريفية مختارة، الإقبال الفعلي غير مقاس', 'وجهات شتوية، تشغيل الثلج غير مضمون', 'بحسب بنود التكاليف المتاحة للفرد', 'موازنة بين تنويع التصنيفات وقصر الانتقالات الجوية'][o.style]
}

function smartResults() {
  if ((smart.max || smart.returnHome) && !originPoint()) return note('حد المسافة أو العودة يتطلب نقطة بداية ذات إحداثيات أو GPS.');
  const o = smart.choice;
  if (!o) {
    if (!smart.offers.length) return `<div class="empty">لا توجد عروض جاهزة. اضغط «اقترح لي رحلات» أو وسّع الخيارات. إذا حددت ميزانية، احفظ تقديرًا للوجهات أولًا.</div>`;
    return heading('عروض الاستكشاف', btn('smart-regenerate', 'عروض أخرى', 'refresh-cw')) + `<div class="offer-grid">${smart.offers.map((a,i)=>`<article class="box proposal"><h3>${a.name}</h3><small>${reason(a)} · ${a.ids.length} من ${smart.count}</small>${quickMetrics(a.ids)}${a.ids.map((k,j)=>{let p=byId.get(k);return `<div class="offer-stop"><div class="smart-thumb">${placePhoto(p)}</div><div>${link('place/'+k,(j+1)+'. '+p.name)}<details><summary>سبب الاختيار والخدمات</summary>${stopFacts(p)}</details></div></div>`}).join('')}${btn('smart-choose','اختر وعدّل','check',i,'btn gold')}</article>`).join('')}</div>`
  }
  let ids = o.ids;
  return heading(smart.locked ? 'رحلتك المعتمدة' : o.name, btn('smart-back', 'كل العروض', 'arrow-right')) + box(`<p>${reason(o)}</p>${ids.length?quickMetrics(ids):'لا توجد محطات.'}<div class="actions">${btn('smart-fill','أكمل المحطات','plus')}${btn('smart-restore','استرجع المستبعدة','refresh-cw')}${ids.length&&!smart.locked?btn('smart-confirm','اعتماد وإضافة لرحلتي','check','','btn gold'):''}</div>
 ${ids.length?driveBlock(pointsFor(ids),'تقدير قيادة الرحلة',true):''}${smart.locked?`<div class="actions">${smartSegments(ids).map((s,i)=>ext(s.url,'المرحلة '+(i+1)+' · '+s.labels.join(' ← '),'btn gold')).join('')}${link('plan','رحلتي')}</div><p>راجع الطريق والجسور المدفوعة. التقسيم يراعي ثلاث محطات وسيطة كحد أقصى.</p>`:''}`) + ids.map((k, i) => smartStop(byId.get(k), i, ids.length)).join('')
}

function smartStop(p, i, n) {
  let o = originPoint();
  return `<article class="box smart-stop" data-smart-place="${p.id}"><div class="smart-stop-top"><div class="smart-thumb">${placePhoto(p)}</div><div class="smart-stop-title"><small>المحطة ${i+1} · ${esc(byRegion.get(p.region).name)}</small><h3>${link('place/'+p.id,p.name)}</h3><small>${o?decimal(smartKm(o,geo(p)))+' كم جوًا من البداية':''}</small></div>${btn('smart-delete','حذف','x',p.id)}</div>${stopFacts(p)}<div class="smart-move">${btn('smart-replace','استبدال','refresh-cw',p.id)}${btn('smart-up','تقديم','chevron-up',p.id,'btn outline',i===0?'disabled':'')}${btn('smart-down','تأخير','chevron-down',p.id,'btn outline',i===n-1?'disabled':'')}${btn('smart-visited','زرتها بالفعل','circle-check',p.id)}</div><details><summary>تفاصيل المحطة</summary><p>${esc(p.desc)}</p>${seasonView(p,smart.date)}${ext(gm(mapQuery(p)),'الخريطة')}${link('place/'+p.id,'الأسعار والخدمات والحجوزات')}</details></article>`
}

function smartRedraw() {
  let el = $('#smartResults');
  if (el) el.innerHTML = smartResults()
}

function smartResetOffers() {
  smart.offers = [];
  smart.choice = null;
  smart.locked = false;
  smart.round = 0
}

function smartReplace(k, mark = false, remove = false) {
  let o = smart.choice;
  if (!o || !o.ids.includes(k)) return;
  let i = o.ids.indexOf(k);
  const candidate = remove ? null : smartPool().filter(x => !o.ids.includes(x.p.id) && (!x.p.g.group || !o.ids.some(q => q !== k && byId.get(q).g.group === x.p.g.group))).map(x => {
    let ids = o.ids.slice();
    ids[i] = x.p.id;
    return {
      ids,
      d: metrics(ids).road?.km ?? metrics(ids).km ?? 0,
      same: tripStyles[o.style][1](x.p)
    }
  }).filter(v => fits(v.ids)).sort((a, b) => Number(b.same) - Number(a.same) || a.d - b.d)[0];
  if (!candidate && !mark && !remove) {
    toast('لا بديل ضمن الحدود الحالية. احتفظنا بالمحطة.');
    return
  }
  if (mark) {
    visited.add(k);
    persist('trook-visited-v1', [...visited])
  }
  smart.excluded.add(k);
  if (candidate) o.ids = candidate.ids;
  else o.ids.splice(i, 1);
  smart.locked = false;
  smartRedraw()
}

function smartInput(f) {
  const v = Object.fromEntries(new FormData(f));
  for (let key of ['region', 'anchor', 'cat', 'activity', 'date']) smart[key] = v[key] || '';
  for (let key of ['max', 'time', 'cap', 'slot', 'count']) smart[key] = Math.max(0, +v[key] || 0);
  smart.count = Math.max(1, Math.min(10, Math.floor(smart.count)));
  smart.slot = smart.slot || 60;
  for (let key of ['skip', 'easy', 'paved', 'roadOnly', 'wide', 'tolls', 'returnHome', 'season', 'complete']) smart[key] = !!v[key]
}

function smartAction(a, k) {
  if (a === 'smart-gps') {
    smartInput($('#smartForm'));
    smartResetOffers();
    smart.gps = null;
    let ticket = ++gpsTicket;
    const fail = () => {
      if (gpsTicket !== ticket) return;
      smart.gps = null;
      smart.geoMessage = 'تعذر تحديد موقعك أو رُفض الإذن. اختر البداية يدويًا.';
      if (view === 'smart') render(false)
    };
    if (!navigator.geolocation || !window.isSecureContext) {
      fail();
      return
    }
    $('#smartGeo').textContent = 'جارٍ طلب الإذن…';
    smartRedraw();
    navigator.geolocation.getCurrentPosition(pos => {
      if (ticket !== gpsTicket || view !== 'smart') return;
      let xy = [pos.coords.latitude, pos.coords.longitude];
      const closest = places.filter(geo).map(p => [smartKm(xy, geo(p)), p]).sort((a, b) => a[0] - b[0])[0];
      if (pos.coords.accuracy > 3000 || !closest || closest[0] > Math.max(180, smart.max)) {
        fail();
        $('#smartGeo').textContent = smart.geoMessage = 'خارج التغطية أو الدقة منخفضة. حدد بداية يدوية.';
        return
      }
      smart.gps = xy;
      smart.anchor = '';
      smart.region = closest[1].region;
      smart.geoMessage = 'الانطلاق من موقعك · الدقة التقريبية ' + Math.round(pos.coords.accuracy) + ' م · الأقرب ' + closest[1].name;
      smartOffers();
      render(false)
    }, fail, {
      enableHighAccuracy: true,
      timeout: 12000,
      maximumAge: 30000
    });
    return
  }
  if (a === 'smart-clear-gps') {
    gpsTicket++;
    smart.gps = null;
    smart.anchor = '';
    smart.geoMessage = 'اختر نقطة انطلاق يدوية.';
    smartResetOffers();
    render(false);
    return
  }
  if (a === 'smart-reset' || a === 'smart-regenerate' || a === 'smart-back') {
    smartInput($('#smartForm'));
    if (a === 'smart-reset') smart.excluded.clear();
    if (a === 'smart-regenerate') smart.round++;
    smartOffers();
    smartRedraw();
    return
  }
  if (a === 'smart-choose') {
    let v = smart.offers[Number(k)];
    if (v) {
      smart.choice = {
        ...v,
        ids: v.ids.slice()
      };
      smart.locked = false;
      smartRedraw();
      $('#smartResults').scrollIntoView({
        block: 'start'
      })
    }
    return
  }
  let o = smart.choice;
  if (!o) return;
  if (a === 'smart-restore') {
    smart.excluded.clear();
    toast('يمكن استبدال المحطات بالمستبعدة مجددًا');
    return
  }
  if (a === 'smart-fill') {
    for (let x of smartPool()) {
      if (o.ids.length >= smart.count) break;
      if (!o.ids.includes(x.p.id) && (!x.p.g.group || !o.ids.some(k => byId.get(k).g.group === x.p.g.group)) && fits([...o.ids, x.p.id])) o.ids.push(x.p.id)
    }
    smart.locked = false
  }
  if (['smart-visited', 'smart-delete', 'smart-replace'].includes(a)) {
    smartReplace(k, a === 'smart-visited', a === 'smart-delete');
    return
  }
  if (a === 'smart-up' || a === 'smart-down') {
    let i = o.ids.indexOf(k),
      j = i + (a === 'smart-up' ? -1 : 1);
    if (i >= 0 && j >= 0 && j < o.ids.length) {
      [o.ids[i], o.ids[j]] = [o.ids[j], o.ids[i]];
      smart.locked = false
    }
  }
  if (a === 'smart-confirm' && o.ids.length) {
    if (!fits(o.ids)) {
      toast('راجع قيود المسار قبل الاعتماد');
      return
    }
    trip = [...new Set([...trip, ...o.ids])];
    smart.locked = true;
    if (persist('trook-trip', trip)) toast('أضيفت المحطات إلى رحلتي دون حذف خطتك السابقة')
  }
  smartRedraw()
}
document.addEventListener('change', e => {
  const f = e.target.form;
  if (f?.id !== 'smartForm') return;
  ++gpsTicket;
  smartInput(f);
  if (['region', 'anchor'].includes(e.target.name)) {
    smart.gps = null;
    if (e.target.name === 'region') smart.anchor = '';
    smart.geoMessage = 'بداية يدوية · ' + (byId.get(smart.anchor)?.name || 'اختر نقطة من المنطقة');
    smartResetOffers();
    render(false)
  } else {
    smartResetOffers();
    smartRedraw()
  }
});
