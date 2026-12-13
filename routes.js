'use strict';
const distBands = ['أقل من 5 كم', '5 إلى أقل من 10 كم', '10 إلى أقل من 20 كم', '20 إلى أقل من 30 كم', '30 إلى 50 كم', 'أكثر من 50 كم'];

function sortedNeighbors(p) {
  if (!geo(p)) return [];
  return places.filter(x => x !== p && geo(x) && !x.g.restrict).map(x => ({
    x,
    d: smartKm(geo(x), geo(p))
  })).sort((a, b) => a.d - b.d)
}

function nearby(p) {
  const groups = distBands.map(title => ({
    title,
    ids: []
  }));
  for (let {
      x,
      d
    }
    of sortedNeighbors(p)) groups[d < 5 ? 0 : d < 10 ? 1 : d < 20 ? 2 : d < 30 ? 3 : d <= 50 ? 4 : 5].ids.push(x.id);
  return groups
}

function nearRow(p, x) {
  const d = smartKm(geo(p), geo(x));
  return `<div class="near-row"><div class="near-info"><div class="near-photo">${placePhoto(x)}</div><div>${link('place/'+x.id,x.name,'map-pin','txt')}<small>${decimal(d)} كم جوًا${roadText(p.id,x.id)} · ${esc(x.local)} · ${x.g.hard?'تضاريس صعبة':esc(x.cat[0])}</small></div></div><div class="actions">${ext(direction(p,x),'المسار')}${visitButton(x)}${btn('routepick',selectedRoute.has(x.id)?'إزالة من المسار':'إضافة للمسار','plus',x.id)}</div></div>`
}
const nearLimits = [6, 6, 6, 6, 6, 6],
  openBands = new Set();

function nearSection(p) {
  if (!geo(p)) return '<div id="nearSection">' + heading('بالقرب منك') + note('لم نتحقق من موقع هذه الوجهة. لا يمكن ترتيب المواقع حسب القرب.') + ext(mapLink(p), 'البحث في محيط الموقع') + '</div>';
  let groups = nearby(p),
    picked = [...selectedRoute].map(k => byId.get(k)).filter(Boolean),
    near = groups.slice(0, 2).flatMap(g => g.ids).map(k => byId.get(k)).filter(x => sameLand(x, p) && (!p.g.group || p.g.group !== x.g.group) && !visited.has(x.id) && !x.g.hard && (cachedDrive([p.id, x.id])?.min ?? 0) <= 35 && (!x.g.season || x.g.season.includes(+trDate().slice(5, 7)))).slice(0, 2);
  return `<div id="nearSection">${heading('اجمع زيارتك مع وجهات أخرى')}${note('الفئات بخط مستقيم. الأودية والمضائق واختلاف البوابات قد يطيل الطريق. راجع المواعيد قبل الجمع.')}
 ${near.length?box(`<h3>ضمن 10 كم جوًا</h3><p>${near.map(x=>link('place/'+x.id,x.name)).join(' و ')} · راجع مدة الانتقال وإمكانية المرور أولًا.</p>${ext(direction(p,near.at(-1),near.slice(0,-1)),'راجع المسار المقترح','btn gold')}`):''}
 ${box(`<h3>مسارك من هنا</h3><p>${picked.map(x=>esc(x.name)).join(' ← ')||'اختر حتى ثلاث محطات من المجموعات أدناه.'}</p><div class="actions">${picked.length?ext(direction(p,picked.at(-1),picked.slice(0,-1)),'افتح مساري','btn gold'):''}${ext(mapLink(p),'معالم أخرى')}${btn('clearroute','مسح المسار','x')}</div>${picked.length?driveLabel([p.id,...picked.map(x=>x.id)])+driveBlock([geo(p),...picked.map(geo)],'حساب مسافة الطريق'):''}`)}
 ${groups.map((g,i)=>`<details class="fold" data-band="${i}" ${openBands.has(i)||(!openBands.size&&i===groups.findIndex(x=>x.ids.length))?'open':''}><summary>${g.title} · ${g.ids.length} وجهة</summary><div class="fold-body">${[false,true].map(done=>{let ks=g.ids.filter(k=>visited.has(k)===done);return ks.length?`<h3>${done?'تمت زيارتها':'لم تزرها'} · ${ks.length}</h3>${ks.slice(0,nearLimits[i]).map(k=>nearRow(p,byId.get(k))).join('')}${ks.length>nearLimits[i]?btn('nearMore','عرض المزيد','plus',i):''}`:''}).join('')||'لا توجد وجهات موثقة في هذه الفئة.'}</div></details>`).join('')}</div>`
}

function driveBlock(points, txt, comp = false) {
  if (points.length < 2 || points.some(x => !x)) return '';
  return `<div class="drive"><button type="button" class="btn outline" data-drive="${esc(JSON.stringify(points))}" data-comp="${+comp}">${txt}</button><small>بالضغط تُرسل نقاط المسار إلى OSRM. التقدير لا يراعي الازدحام أو طلب تجنّب الرسوم أو إغلاق الموسـم.</small><p aria-live="polite"></p></div>`
}
let lastRoute = 0;
async function routePreview(b) {
  const out = b.parentElement.querySelector('p'),
    pts = JSON.parse(b.dataset.drive);
  if (Date.now() - lastRoute < 1100) {
    out.textContent = 'انتظر لحظة قبل إعادة الطلب.';
    return
  }
  lastRoute = Date.now();
  b.disabled = true;
  out.textContent = 'يُحسب مسار القيادة…';
  const ac = new AbortController(),
    tid = setTimeout(() => ac.abort(), 12000);
  try {
    let link = 'https://router.project-osrm.org/route/v1/driving/' + pts.map(t => t[1] + ',' + t[0]).join(';') + '?overview=false&steps=false';
    let res = await fetch(link, {
      signal: ac.signal,
      referrerPolicy: 'no-referrer'
    });
    if (!res.ok) throw Error();
    let d = await res.json(),
      r = d.routes?.[0];
    if (d.code !== 'Ok' || !Number.isFinite(r?.distance) || !Number.isFinite(r?.duration) || d.waypoints?.some(w => w.distance > 1500)) throw Error();
    let km = r.distance / 1000,
      min = Math.round(r.duration / 60),
      extra = '';
    if (b.dataset.comp === '1' && smart.choice) {
      const m = metrics(smart.choice.ids);
      extra = ' · مع الزيارة ' + (m.min + min) + ' دقيقة' + (smart.max && km > smart.max ? ' · ⚠ تجاوزت مسافة الطريق الحد' : '') + (smart.time && min + m.min > smart.time * 60 ? ' · ⚠ يتجاوز الوقت المتاح' : '');
    }
    out.textContent = 'OSRM · ' + decimal(km) + ' كم بالسيارة · ' + min + ' دقيقة تقريبًا' + extra;
  } catch {
    out.textContent = 'تعذر تأكيد مسار قريب من النقاط. راجع Google Maps ولا تعتمد على المسافة الجوية للقيادة.'
  } finally {
    clearTimeout(tid);
    b.disabled = false
  }
}
let regionMap = null;

function initMap(rid) {
  let el = $('#geoMap');
  if (!el || !window.L) return;
  const points = places.filter(p => p.region === rid && geo(p));
  if (!points.length) return;
  const m = regionMap = L.map(el, {
    scrollWheelZoom: false,
    maxZoom: 18
  });
  m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
  m.attributionControl.addAttribution('<a href="https://www.openstreetmap.org/copyright">© OpenStreetMap</a>');
  m.fitBounds(points.map(geo), {
    maxZoom: 13,
    padding: [22, 22]
  });
  let layer = null;

  function tiles() {
    if (navigator.onLine && !layer) {
      layer = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 18
      }).addTo(m);
      layer.on('tileerror', () => {
        if ($('#mapNote')) $('#mapNote').textContent = 'تعذّر تحميل خلفية الخريطة. النقاط متاحة من الدليل.'
      })
    }
  }
  tiles();
  const marks = points.map(p => L.circleMarker(geo(p), {
    radius: 8,
    weight: 2,
    color: '#fff',
    fillOpacity: 1,
    fillColor: visited.has(p.id) ? '#267967' : '#a76008'
  }).addTo(m).bindPopup(link('place/' + p.id, p.name) + '<br>' + esc(p.local)));
  $('#mapTarget').onchange = e => {
    let i = points.findIndex(p => p.id === e.target.value);
    if (i < 0) m.fitBounds(points.map(geo), {
      padding: [20, 20],
      maxZoom: 13
    });
    else {
      m.setView(geo(points[i]), 13);
      marks[i].openPopup()
    }
  };
}

function itinerary(rid, days) {
  let n = +days === .5 ? 1 : Number(days),
    per = +days === .5 ? 1 : 2;
  let list = places.filter(p => p.region === rid && geo(p) && !p.g.restrict && !p.g.hard && (!p.g.season || p.g.season.includes(+trDate().slice(5, 7)))).sort((a, b) => Number(!!b.g.source) - Number(!!a.g.source) || Number(!!photoData.exact[b.id]) - Number(!!photoData.exact[a.id]));
  let last = null,
    rows = [];
  for (let i = 0; i < n && list.length; i++) {
    if (last) list.sort((a, b) => smartKm(geo(a), last) - smartKm(geo(b), last));
    let a = list.shift(),
      day = [a];
    list.sort((x, y) => smartKm(geo(a), geo(x)) - smartKm(geo(a), geo(y)));
    if (per === 2 && list.length && sameLand(a, list[0]) && (!a.g.group || a.g.group !== list[0].g.group) && smartKm(geo(a), geo(list[0])) <= 24 && (cachedDrive([a.id, list[0].id])?.min ?? 0) <= 55) day.push(list.shift());
    last = geo(day.at(-1));
    rows.push(`<div class="it-day"><strong>${per===1?'نصف يوم':'اليوم '+(i+1)}</strong><div>${day.map(x=>link('place/'+x.id,x.name)).join(' ← ')}<small>${day.reduce((s,p)=>s+getMinutes(p),0)} دقيقة للزيارات المقترحة${day.length>1?roadText(a.id,day[1].id):''}</small></div>${ext(direction(day.length>1?a:null,day.at(-1)),'المسار','txt')}</div>`)
  }
  return rows.join('') + (rows.length < n ? note('المتاح أقل من عدد الأيام المطلوبة. أبقينا بقية الأيام مفتوحة.') : '')
}

function regionGuide(r) {
  const ps = places.filter(p => p.region === r.id),
    pts = ps.filter(geo),
    a = ps.filter(p => eventList(p).length),
    less = ps.filter(p => p.g.quiet);
  let sample = [...new Map(ps.flatMap(p => nearServices(p, [2, 4, 21, 22, 23, 24], 4)).filter(x => x[3]).map(s => [s[2], s])).values()];
  let cost = ps.map(p => priceSum(budgetFor(p), 1)).filter(v => v.filled === 11);
  let options = [
    ['.5', 'نصف يوم'],
    ['1', 'يوم'],
    ['2', 'يومان'],
    ['3', '3 أيام'],
    ['5', '5 أيام'],
    ['7', 'أسبوع']
  ];
  return `<div class="field-guide">${box(`<h2>دليل المنطقة</h2><p>${esc(r.guide)}</p>${regionWeather(ps)}<div class="g-facts"><div>مركز مقترح للانطلاق<strong>${esc(r.base)}</strong></div><div>على الخريطة<strong>${pts.length} من ${ps.length}</strong></div><div>متوسط تقديراتك الكاملة<strong>${cost.length?money(cost.reduce((s,x)=>s+x.value,0)/cost.length):'بيانات غير كافية'}</strong></div></div>
 ${a.length?'<h3>تجارب بمصدر</h3>'+a.map(p=>link('place/'+p.id,p.name+' · '+eventList(p)[0].name)).join(' / '):''}
 ${less.length?'<h3>اختيارات ريفية</h3>'+less.slice(0,5).map(p=>link('place/'+p.id,p.name)).join(' / '):''}
 <p>الطوارئ 112 · ${ext('https://yol.kgm.gov.tr/','حالة الطرق','txt')} · ${ext(gm('hastane '+r.base+' Türkiye'),'المستشفيات','txt')} · ${ext(gm('eczane '+r.base+' Türkiye'),'الصيدليات','txt')}</p>`)}
 ${pts.length?box(`<h2>خريطة المنطقة</h2><label class="field">اعرض نقطة<select id="mapTarget">${opts([['','كل المواقع المحددة'],...pts.map(p=>[p.id,p.name])])}</select></label><div id="geoMap" dir="ltr" role="region" aria-label="خريطة المنطقة"></div><small id="mapNote">الأخضر لما زرته. تحتاج خلفية الخريطة إلى الإنترنت. تبقى جميع الوجهات في القائمة.</small>`):''}
 ${disclosure('جدول مرن حسب المدة',`<label class="field">المدة<select id="dayCount">${opts(options,'1')}</select></label><div id="daysBody">${itinerary(r.id,1)}</div><small>مسودة جغرافية لموسم الشهر الحالي. راجع وقت الطريق والعبّارات وساعات العمل. لا نكرر المحطات لملء الأيام.</small>`)}
 ${disclosure('الأكل والمبيت',[[2,4],[21,22,23,24]].map((ts,i)=>'<h3>'+['مطاعم ومقاهٍ','السكن'][i]+'</h3>'+ (sample.filter(s=>ts.includes(s[0])).slice(0,5).map(s=>'<p>'+ext(gm(s.slice(4,6)),s[3],'txt')+' · '+serviceNames[s[0]]+' · '+ext(osmURL(s[2]),'الخريطة المصدر','txt')+'</p>').join('')||'لا تتوفر بيانات كافية')).join(''))}</div>`
}
document.addEventListener('click', e => {
  const route = e.target.closest('[data-drive]');
  if (route) {
    routePreview(route);
    return
  }
  const b = e.target.closest('[data-do]');
  if (!b) return;
  if (['nearMore', 'routepick', 'clearroute', 'visit', 'fav', 'trip'].includes(b.dataset.do) && $('#nearSection')) {
    openBands.clear();
    document.querySelectorAll('[data-band][open]').forEach(n => openBands.add(+n.dataset.band));
  }
  if (b.dataset.do === 'nearMore') {
    nearLimits[+b.dataset.id] += 10;
    $('#nearSection').outerHTML = nearSection(byId.get(id))
  }
}, true);
document.addEventListener('change', e => {
  if (e.target.id === 'dayCount') $('#daysBody').innerHTML = itinerary(id, e.target.value)
});

function regionWeather(ps) {
  let pr = [...new Set(ps.map(p => p.g.pr))],
    m = +trDate().slice(5, 7) - 1;
  return disclosure('المناخ حسب محطة القياس', `<p>متوسطات من الأرصاد التركية للمحافظات الممثلة في هذا الدليل. تختلف درجة الحرارة عند صعود الجبل.</p>` + pr.map(v => {
    let cl = TROOK_DATA.climate[v];
    if (!cl) return '';
    return `<p>${ext(cl.src,v,'txt')} · هذا الشهر <bdi>${cl.temp[m]} °C</bdi> · يناير <bdi>${cl.temp[0]} °C</bdi> · يوليو <bdi>${cl.temp[6]} °C</bdi></p>`
  }).join(''))
}
