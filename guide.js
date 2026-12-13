'use strict';
// Maps, climate and prices are deliberately independent. A missing number never means zero.
const verificationDay = '13 ديسمبر 2026',
  baseFX = 13.6127;
const fxLink = 'https://www.tcmb.gov.tr/kurlar/202612/11122026.xml';
const geo = p => p?.g?.xy || null;
const gm = q => 'https://www.google.com/maps/search/?' + new URLSearchParams({
  api: 1,
  query: String(q)
});
const osmURL = k => 'https://www.openstreetmap.org/' + (k[0] === 'n' ? 'node/' : 'way/') + k.slice(1);
const trDate = () => new Date(Date.now() + 10800000).toISOString().slice(0, 10);
const decimal = x => Number(x).toLocaleString('en-US', {
  maximumFractionDigits: 2
});
const fx = () => Number(read('trook-tr-budget', {})?.rate) > 0 ? Number(read('trook-tr-budget', {}).rate) : baseFX;
const money = (x, r = fx()) => Number.isFinite(x) ? decimal(x) + ' ₺ · ' + decimal(x / r) + ' ر.س' : 'استفسر عن السعر';
const fxNote = () => '<small>التحويل تقريبي على أساس ' + decimalRate() + ' ليرة لكل ريال · ' + (fx() === baseFX ? ext(fxLink, 'المركزي التركي، بيع 11 ديسمبر 2026', 'txt') : link('budget', 'سعر الصرف الذي حفظته')) + '</small>';
const decimalRate = () => fx().toFixed(4);
const serviceNames = 'دورات المياه|المواقف|المطاعم|الحلال بمصدر|المقاهي|البقالات|الوقود|الصيدليات|المستشفيات|الصراف الآلي|المساجد|المصليات|تغطية الاتصالات|الجلسات|الشواء|التخييم|تأجير المعدات|المرشدون|الأجرة|النقل العام|شحن المركبات|فنادق|أكواخ|شقق|بيوت ضيافة|مياه شرب'.split('|');
const serviceTerms = 'tuvalet|otopark|restoran|helal sertifikalı restoran|kafe|market|benzin istasyonu|eczane|hastane|ATM|cami|mescit|telefon kapsama|bank oturma alanı|mangal alanı|kamp alanı|ekipman kiralama|tur rehberi|taksi|otobüs durağı|elektrikli araç şarj istasyonu|otel|bungalov|apart otel|pansiyon|içme suyu'.split('|');
const labels = {
  '1': '✅ موثّق بالمصدر',
  '2': '📍 قريب على الخريطة',
  '3': '⚠️ تحقّق قبل الزيارة',
  '-1': '❌ غير متاح وفق المصدر',
  '0': '❓ معلومات غير كافية'
};
const costFields = ['دخول الفرد', 'موقف السيارة', 'تلفريك للفرد', 'أنشطة الفرد', 'تأجير معدات للفرد', 'طعام ومقاهٍ للفرد', 'التخييم للمجموعة', 'الكوخ للمجموعة', 'الطرق والجسور للمجموعة', 'انتقالات أخرى للمجموعة'];
const personalKeys = [0, 2, 3, 4, 5];
const planCosts = () => read('trook-visit-costs-v1', {}) || {};

function priceSum(c, n) {
  let individual = 0,
    shared = 0,
    filled = 0;
  for (let i = 0; i < costFields.length; i++) {
    let v = c['v' + i];
    if (v == null || v === '' || !Number.isFinite(+v) || +v < 0) continue;
    filled++;
    if (personalKeys.includes(i)) individual += +v;
    else shared += +v;
  }
  let gas = [c.km, c.fuel, c.price].every(x => x != null && x !== '' && Number.isFinite(+x) && +x >= 0) ? +c.km * +c.fuel * +c.price / 100 : null;
  if (gas !== null) {
    shared += gas;
    filled++
  }
  return {
    filled,
    individual,
    shared,
    gas,
    value: filled ? individual * n + shared : null
  };
}

function budgetFor(p) {
  return planCosts()[p.id] || {
    v0: p.g.entry ?? ''
  }
}

function priceEditor(p) {
  let g = p.g,
    c = budgetFor(p),
    B = read('trook-tr-budget', {}) || {};
  const num = (key, name, v) => `<label class="field">${esc(name)}<input type="number" name="${key}" min="${key==='people'?1:0}" step="${key==='people'?1:'any'}" inputmode="decimal" placeholder="غير متوفر" value="${esc(v??'')}"></label>`;
  return `${parkPrices(p)}<form id="visitCost" data-place="${p.id}"><p>الأسعار في الحاسبة مدخلات تخطيطية إلا رسوم الدخول المسندة إلى مصدر. حقل «انتقالات أخرى» يصلح لدخول السيارة. أدخل ما ينطبق على زيارتك بالليرة. الخانة الفارغة غير محسوبة. اكتب صفرًا فقط للبند المجاني أو الذي لن تستخدمه.</p>${g.entry!=null?sourcePrice(g.source,g.entryLabel||'دخول الفرد',g.entry,g.officialFeeType||'تعرفة رسمية'):''}<div class="formgrid two">${costFields.map((l,i)=>num('v'+i,l,c['v'+i])).join('')}${num('km','كيلومترات القيادة الفعلية',c.km)}${num('fuel','لتر لكل 100 كم',c.fuel??B.fuel)}${num('price','سعر اللتر',c.price??(+B.price>0?B.price:''))}${num('people','أفراد الأسرة بنفس التعرفة',c.people||4)}</div><div class="g-total" id="costResult" aria-live="polite"></div>${fxNote()}<div class="actions"><button type="submit" class="btn gold">احفظ التقدير لرحلاتي</button>${btn('costReset','إعادة ضبط','refresh-cw')}</div></form>`;
}

function costRender() {
  const f = $('#visitCost');
  if (!f) return;
  const c = Object.fromEntries(new FormData(f)),
    n = Math.max(1, Math.floor(+c.people || 1)),
    r = priceSum(c, n);
  $('#costResult').innerHTML = `<b>تكلفة الوقود للمجموعة · ${money(r.gas)}</b><p>${r.filled}/11 بنود · ${r.filled<11?'المجموع الجزئي':'المجموع'} حسب اختياراتك</p><div class="glance">${[1,2,n].map((m,i)=>`<div>${['فرد','شخصان','أسرة من '+m][i]}<strong>${money(priceSum(c,m).value)}</strong></div>`).join('')}</div>`;
}

function sourcePrice(url, what, c, type) {
  return `<p class="sourceprice"><b>${esc(what)} · ${money(c)}</b><br>${ext(url,type,'txt')} · مراجعة ${verificationDay}</p>`
}
const eventList = p => p.g.events || [];

function activityCard(a) {
  const rows = [
    ['الموقع', a.location],
    ['مدة النشاط', a.duration],
    ['التشغيل', a.hours],
    ['الموسم', a.season],
    ['المشاركة', a.rules],
    ['رخصة القيادة', a.license],
    ['مفرد', a.solo],
    ['الحجز', a.reserve],
    ['المعدات', a.gear],
    ['الإلغاء', a.cancel],
    ['التواصل', a.contact],
    ['بديل', a.other]
  ];
  return `<article class="event"><h3>${esc(a.name)}</h3><strong>${esc(a.company)}</strong><small>${esc(a.status)} · ${verificationDay}</small><p>${esc(a.desc)}</p>${a.fees?.length?a.fees.map(([l,x])=>sourcePrice(a.src,l,x,a.type||'تعرفة المشغّل')).join(''):'<p>السعر غير متاح للاعتماد · استفسر مباشرة</p>'}<dl>${rows.filter(r=>r[1]).map(([l,v])=>`<div><dt>${l}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl><small>غير مؤكّد · ${rows.filter(r=>!r[1]).map(r=>r[0]).join('، ')||'لا حقول ناقصة'}</small><div class="actions">${ext(a.src,'المصدر')}${a.second?ext(a.second,'تفاصيل إضافية'):''}${a.book?ext(a.book,'الحجز لدى المورّد','btn gold'):''}${a.location?ext(gm(a.location),'موقع النشاط'):''}${a.fees?.length?btn('fee','انقل السعر الأول إلى الحاسبة','plus',a.fees[0][1],'btn outline','data-field="'+(a.field||3)+'"'):''}</div></article>`;
}

function nearServices(p, types, cap = 5) {
  return (p.g.near || []).filter(x => types.includes(x[0])).sort((a, b) => a[1] - b[1]).slice(0, cap);
}

function amenityItem(s) {
  const [t, d, k, name, y, x, site, kind] = s;
  return `<div class="svc">${ext(gm([y,x]),name||serviceNames[t],'txt')}<small>${esc(kind||serviceNames[t])} · ${d<1000?d+' م':decimal(d/1000)+' كم'} جوًا · ${ext(osmURL(k),'المصدر','txt')} ${site?ext(site,'موقع المنشأة','txt'):''}</small></div>`;
}

function serviceView(p) {
  return `<p>المسافات من نقطة الوجهة بخط مستقيم. النقاط المجاورة من OpenStreetMap بتاريخ ${verificationDay}. لا يضمن ظهور المنشأة أنها مفتوحة. لا يُستنتج الحلال من الموقع.</p><table class="svcs"><thead><tr><th>الخدمة</th><th>الحالة والدليل</th></tr></thead><tbody>${serviceNames.map((l,i)=>{
 let list=nearServices(p,[i],3),v=p.g.services?.[i],s=v??(list.length?2:0);
 return `<tr><td>${ext(mapLink(p,serviceTerms[i]),l,'txt')}</td><td>${labels[s]} ${v?ext(p.g.source,'السند','txt'):''}${list.map(amenityItem).join('')}</td></tr>`
 }).join('')}</tbody></table>`;
}

function localSearch(p) {
  const kinds = [
    ['lokanta', 'مطعم محلي'],
    ['uygun fiyatlı restoran', 'اقتصادي'],
    ['orta fiyat restoran', 'متوسط'],
    ['lüks restoran', 'فاخر'],
    ['helal sertifikalı restoran', 'شهادة حلال'],
    ['manzaralı restoran', 'إطلالة'],
    ['köy kahvaltısı', 'إفطار ريفي'],
    ['dağ kafe', 'مقهى جبلي'],
    ['köy restoranı', 'مطعم ريفي'],
    ['ahşap bungalov', 'أكواخ خشبية'],
    ['orman evi', 'أكواخ غابات'],
    ['dağ evi', 'أكواخ جبلية'],
    ['göl evi', 'أكواخ مطلة على بحيرة'],
    ['tatil köyü', 'منتجع'],
    ['otel', 'فندق'],
    ['apart otel', 'شقق'],
    ['çiftlik evi', 'مزرعة'],
    ['kamp alanı', 'مخيم']
  ];
  const list = nearServices(p, [2, 4, 15, 21, 22, 23, 24], 12).filter(x => x[3]);
  return `<p>الأقرب من الأسماء المرسومة في الخريطة · الأسعار والتوافر يحتاجان اتصالًا.</p>${list.map(amenityItem).join('')||'<p>لم نتحقق من أسماء قريبة.</p>'}<h3>ابحث حسب النمط في الخرائط</h3><div class="actions">${kinds.map(([k,l])=>ext(mapLink(p,k),l)).join('')}</div>`;
}
// NOAA low precision equation of time and solar declination, sea-level horizon, Turkey UTC+3.
function sunTimes([lat, lon], date) {
  let D = new Date(date + 'T12:00:00Z'),
    Y = D.getUTCFullYear(),
    start = Date.UTC(Y, 0, 1),
    day = Math.floor((D - start) / 86400000),
    yr = (Date.UTC(Y + 1, 0, 1) - start) / 86400000;
  const rad = Math.PI / 180,
    g = 2 * Math.PI * day / yr,
    s = Math.sin,
    c = Math.cos;
  let E = 229.18 * (.000075 + .001868 * c(g) - .032077 * s(g) - .014615 * c(2 * g) - .040849 * s(2 * g));
  let dec = .006918 - .399912 * c(g) + .070257 * s(g) - .006758 * c(2 * g) + .000907 * s(2 * g) - .002697 * c(3 * g) + .00148 * s(3 * g);
  let H = Math.acos((c(90.833 * rad) - s(lat * rad) * s(dec)) / (c(lat * rad) * c(dec))) / rad;
  return [-1, 1].map(sign => {
    let m = Math.round(900 - 4 * lon - E + sign * 4 * H);
    return [Math.floor(m / 60), m % 60].map(x => String(x).padStart(2, '0')).join(':')
  })
}

function seasonView(p, date) {
  let g = p.g,
    cl = window.TROOK_DATA.climate[g.pr],
    m = +date.slice(5, 7) - 1;
  if (m < 0 || m > 11) return '';
  let winter = m < 3 || m === 11,
    summer = m >= 5 && m <= 7;
  let warnings = [];
  if (g.season?.length && !g.season.includes(m + 1)) warnings.push('خارج الفترة المقترحة لهذه التجربة. تأكد من التشغيل أولًا.');
  if (g.winter && !winter) warnings.push('لا تفترض وجود ثلج كافٍ لتشغيل المصاعد.');
  if (winter && g.hard) warnings.push('راجع إغلاقات المرتفعات والضباب وتعليمات السلاسل قبل الصعود. صلاحية السيارة الصغيرة غير مؤكدة.');
  if (p.cat.some(x => /شلال|وديان/.test(x))) warnings.push('قد يتغير تدفق الماء بعد المطر. راجع إدارة المسار قبل النزول.' + (summer ? ' لا تعتمد على قوة تدفق الربيع صيفًا.' : ''));
  if (g.restrict) warnings.push('تحقق من تصريح الدخول والجزء المفتوح. استبعدنا الموقع من المسارات التلقائية.');
  let times = geo(p) && sunTimes(geo(p), date);
  return `${times?`<div class="glance"><div>شروق تقريبي<strong>${times[0]}</strong></div><div>غروب تقريبي<strong>${times[1]}</strong></div><div>توقيت تركيا<strong>UTC+3</strong></div></div><small>حساب فلكي محلي لأفق مفتوح. للتصوير جرّب أول ساعة بعد الشروق أو آخر ساعة قبل الغروب ضمن أوقات الدخول.</small>`:'<p>إحداثيات غير كافية لحساب أوقات الشمس.</p>'}
 ${cl?`<p>متوسط الشهر في <b>${esc(g.pr)}</b> · <bdi>${cl.temp[m]} °C</bdi>${cl.rain?' · '+cl.rain[m]+' يوم مطر في المتوسط':''}. محطة المحافظة قد تختلف عن ارتفاع الموقع. ${ext(cl.src,'الأرصاد التركية '+cl.years,'txt')}</p>`:''}
 ${g.season?.length?'<p>أشهر مقترحة للتخطيط · '+g.season.join('، ')+'</p>':''}${warnings.map(note).join('')}`;
}

function disclosure(title, body, key = '') {
  return `<details class="fold" id="${key}"><summary>${esc(title)}</summary><div class="fold-body">${body}</div></details>`
}

function fieldGuide(p) {
  const g = p.g,
    pt = geo(p),
    ist = window.TROOK_DATA.istanbul;
  let act = eventList(p);
  return `<div class="field-guide">${box(`<div class="g-head"><h2>قبل الزيارة</h2><span class="chip">${g.source?'تفاصيل بمصدر':g.match?'مطابقة اسم آلية':pt?'بيانات خريطة':'بانتظار التحقق'}</span></div>${additional(p)}${g.tip?'<p class="g-tip">'+esc(g.tip)+'</p>':''}${g.audience?'<p>'+esc(g.audience)+'</p>':''}
 <div class="g-facts">${pt?`<div>من تقسيم جوًا <strong>${decimal(smartKm(pt,ist.xy))} كم</strong></div>`:''}${g.city?`<div>أقرب مركز مدينة في العينة <strong>${esc(g.city[0])} · ${decimal(smartKm(pt,g.city[1]))} كم جوًا</strong></div>`:''}${g.duration?`<div>وقت مقترح للزيارة <strong>${g.duration} دقيقة</strong></div>`:''}</div>
 ${pt?`<p><bdi>${pt.join(', ')}</bdi> · ${ext(g.geo,g.pointType||'مصدر الإحداثيات','txt')}</p><small>نقطة المعلم أو مركز تقريبي لنطاقه. راجع بوابة الزوار والطريق قبل القيادة.</small>`:'<p>الموقع الدقيق غير مؤكّد. البحث في الخرائط بالاسم التركي.</p>'}
 <div class="actions">${ext(direction(null,p),'بالسيارة مع تجنّب الرسوم والعبّارات','btn gold')}${ext(gm(mapQuery(p)),'خرائط Google')}${ext('https://yol.kgm.gov.tr/','الطرق والإغلاقات')}${ext('https://www.kgm.gov.tr/Sayfalar/KGM/SiteTr/Otoyollar/UcretlerAna.aspx','رسوم الطرق والجسور')}</div>
 <small>قد يتطلب المسار جسرًا أو طريقًا مدفوعًا رغم طلب التجنّب. تحقق من HGS.</small>`)}
 ${disclosure('موعد الزيارة والطقس',`<label class="field">تاريخ الزيارة<input type="date" value="${trDate()}" id="visitDate"></label><div id="seasonPanel">${seasonView(p,trDate())}</div>${monthGrid(p)}`)}
 ${disclosure('الأنشطة والحجوزات'+(act.length?' · '+act.length:''),`<div class="events">${act.map(activityCard).join('')||'<p>لم نوثّق مشغّلًا محددًا لهذا الموقع. أفكار الدليل لا تثبت توافر النشاط.</p>'}</div>${act.length?fxNote():''}<div class="actions">${ext('https://www.klook.com/search/result/?query='+encodeURIComponent(p.local+' Turkey'),'بحث Klook')}${ext('https://www.tripadvisor.com/Search?q='+encodeURIComponent(p.local+' Turkey'),'تجارب Tripadvisor')}${ext(mapLink(p,'tur acentesi'),'منظّمون محليّون')}</div>`)}
 ${disclosure('تكلفة الزيارة بالليرة والريال',priceEditor(p),'visitPricing')}
 ${disclosure('جدول الخدمات · '+serviceNames.length+' خدمة',serviceView(p))}
 ${disclosure('الأكل والسكن القريب',localSearch(p))}
 ${disclosure('المصادر ودرجة التحقق',`<p>تاريخ فحص السجل · ${verificationDay}. ${g.source?'تفاصيل واردة في المرجع، والنصائح والمدة توصيات تحريرية.':'الوصف والاقتراحات للتخطيط. لم تكتمل مراجعتها الميدانية.'}</p><div class="actions">${g.source?ext(g.source,'مرجع الزيارة'):''}${g.match?ext(g.match,'مطابقة الاسم في الدليل المحلي'):''}${g.geo?ext(g.geo,'مرجع جغرافي'):''}${g.city?ext('https://www.geonames.org/'+g.city[2],'مركز المدينة'):''}${ext(ist.src,'مرجع تقسيم')}<a class="btn outline" href="sources.html">المنهج والتراخيص</a></div>${moreReading(p)}<p>بيانات الخرائط مجتمعية ومتوسطة الثقة. لا نستنتج ساعات التشغيل أو صلاحية الطريق أو الازدحام أو الحلال أو قبول البطاقات من الموقع الجغرافي. عند غياب الدليل تبقى المعلومة غير مؤكدة.</p>`)}
 </div>`;
}
document.addEventListener('input', e => {
  if (e.target.form?.id === 'visitCost') costRender();
  if (e.target.id === 'visitDate' && e.target.value) $('#seasonPanel').innerHTML = seasonView(byId.get(id), e.target.value)
});
document.addEventListener('submit', e => {
  if (e.target.id !== 'visitCost') return;
  e.preventDefault();
  pricesCache = {};
  let c = planCosts();
  c[id] = Object.fromEntries(new FormData(e.target));
  if (persist('trook-visit-costs-v1', c)) toast('تم حفظ تقدير الزيارة')
});
document.addEventListener('click', e => {
  let b = e.target.closest('[data-do]');
  if (!b) return;
  if (b.dataset.do === 'costReset') {
    pricesCache = {};
    let c = planCosts();
    delete c[id];
    persist('trook-visit-costs-v1', c);
    $('#visitPricing .fold-body').innerHTML = priceEditor(byId.get(id));
    costRender()
  }
  if (b.dataset.do === 'fee') {
    let f = $('#visitCost');
    $('#visitPricing').open = true;
    f.elements['v' + b.dataset.field].value = b.dataset.id;
    costRender();
    f.scrollIntoView({
      block: 'center'
    });
    toast('نُقل سعر فرد واحد. راجع الفئة قبل الحفظ.')
  }
});

function parkPrices(p) {
  const t = TROOK_DATA.tariffs,
    zone = t.data[p.g.pr];
  if (!p.g.tariffRef || !zone) return '';
  return `<h3>مرجع رسوم المحميات 2026 · ${esc(p.g.pr)}</h3>
 <p>تعرفة الوزارة للمحافظة حسب فئة الموقع. فئة هذه البوابة غير مؤكدة، وقد تختلف تعرفة الأجنبي. دخول السيارة يختلف عن رسم الوقوف. اسأل عن التخييم قبل الحجز. لا تدخل هذه الأرقام تلقائيًا في حسابك.</p>
 <div class="tariffs">${zone.map((v,i)=>v?`<article>${ext(t.urls[i],['دخول الفرد','دخول سيارة','موضع خيمة لأربعة في اليوم'][i],'txt')}${v.map((price,j)=>`<div><small>الفئة ${j+1}</small><b>${money(price)}</b></div>`).join('')}</article>`:'').join('')}</div>
 <small>المصدر الرسمي · الملاحق 2 و3 و4 · ${verificationDay}</small>`
}

function additional(p) {
  const g = p.g,
    cl = TROOK_DATA.climate[g.pr];
  let s = '';
  if (g.hours) s += `<p>الساعات المسجلة على الخريطة · <bdi>${esc(g.hours)}</bdi> · تأكّد من المشغّل.</p>`;
  if (g.belt && p.desc !== g.belt) s += `<p>${esc(g.belt)}</p>`;
  if (g.accessNote) s += `<p>${esc(g.accessNote)}</p>`;
  if (g.island) s += note('وجهة جزيرية. تحقق من ميناء الانطلاق ومواعيد آخر عبّارة ولا تعتمد على مسار السيارة وحده.');
  if (g.short) s += '<small>بطاقة موقع · لا يزال الوصف التفصيلي وشروط الزيارة بحاجة إلى مراجعة.</small>';
  if (g.road === 'paved') s += '<p>وصف المصدر الطريق بالمعبّد، وقد تتغير حالته بعد المطر أو الثلج.</p>';
  if (g.article || g.site || g.research?.length) s += `<div class="actions">${g.site?ext(g.site,'موقع مدرج بالخريطة'):''}${g.article?ext(g.article,'قراءة عن الموقع'):''}</div>`;
  if (g.maxDuration) s += `<p>المدى المقترح في الدليل من ${g.duration} إلى ${g.maxDuration} دقيقة.</p>`;
  if (g.geo && g.xy && g.city) s += disclosure('مسافة الطريق من إسطنبول أو المدينة', `<p>لا تشمل مدة القيادة مواقف السيارة أو انتظار العبارات. نقاط البحيرات والجبال قد تمثل وسط المعلم.</p>${[[TROOK_DATA.istanbul.xy,'تقسيم'],[g.city[1],g.city[0]]].map(([xy,label])=>`<div>${ext('https://www.google.com/maps/dir/?'+new URLSearchParams({api:1,travelmode:'driving',origin:xy.join(','),destination:mapQuery(p),avoid:'tolls,ferries'}),'خرائط من '+label)}${driveBlock([xy,g.xy],'حساب القيادة من '+label)}</div>`).join('')}`);
  return s
}

function monthGrid(p) {
  const g = p.g,
    cl = TROOK_DATA.climate[g.pr];
  if (!cl) return '';
  let mn = 'يناير فبراير مارس أبريل مايو يونيو يوليو أغسطس سبتمبر أكتوبر نوفمبر ديسمبر'.split(' ');
  return `<h3>طقس ${esc(g.pr)} المعتاد</h3><div class="months">${mn.map((m,i)=>`<div><small>${m}</small><bdi>${cl.temp[i]} °C</bdi>${cl.rain?.length===12?'<small>'+decimal(cl.rain[i])+' يوم مطر</small>':''}</div>`).join('')}</div>${g.seasonBasis?'<p>'+esc(g.seasonBasis)+'</p>':''}`
}

function moreReading(p) {
  let l = p.g.research || [];
  const a = p.g;
  return `<h3>حالة السجل</h3><p>${esc(a.status)} · ${esc(a.coordConfidence||'الموضع غير محسوم')}</p>${l.length?'<p>روابط إضافية تطابق الاسم آليًا، وقد تتعلق بموقع مشابه. لا نعتمدها لإثبات الأسعار ولا توافر الأنشطة.</p><div class="actions">'+l.map(([host,url])=>ext(url,host)).join('')+'</div>':''}${a.prior?disclosure('وصف النسخة السابقة',esc(a.prior)):''}`
}
