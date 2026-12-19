{
const sb = window.supabase.createClient(CFG.url, CFG.key), $ = (i) => document.getElementById(i);
const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"), N = (x) => Math.round(x).toLocaleString("en-US"), F = (x) => Math.abs(x) >= 100 ? N(x) : String(+(+x).toFixed(Math.abs(x) >= 1 ? 1 : 2));
const L = { now: ["حالًا", "الإعلانات واقفة أو هتقف"], today: ["النهارده", "مشكلة جديدة، مترتبة بالفلوس"], wait: ["استنى", "اتعدّل قريب، متفتحوش"], scale: ["كبّر", "فوق الهدف ومستقر"], project: ["مشروع", "مشكلة قديمة محتاجة جلسة شغل"], blind: ["مش متوصل", "افتحه بإيدك"], leave: ["سيبه", "مش محتاجك النهارده"] }, ORDER = Object.keys(L);
const DN = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"], CU = { EGP: "جنيه", AED: "درهم", QAR: "ريال", SAR: "ريال" };
const KPI = { purchases: ["الأوردر", "purchases"], messages: ["المحادثة", "messages"], engagement: ["التفاعل", "engagement"], likes: ["اللايك", "likes"], clicks: ["الكليك", "clicks"], leads: ["الـ lead", "leads"] };
let acc = {}, state = {}, done = new Set(), bt = null, chan = null, uid = null, timer = 0, stimer = 0, shops = [], sdays = [], sspend = {}, daily = {}, ready = false, editing = null, round = null, trouble = "";
const flt = { lane: "all", team: "all", q: "" };
const cairo = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d), must = ({ data, error }) => { if (error) throw error; return data; };
const plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), dshort = (iso) => `${+iso.slice(8)}/${+iso.slice(5, 7)}`, dm = (iso) => `${DN[new Date(iso + "T12:00:00Z").getUTCDay()]} ${dshort(iso)}`;
const AC = (n) => n === 1 ? "أكونت واحد" : n === 2 ? "أكونتين" : `${n} ${n <= 10 ? "أكونتات" : "أكونت"}`;
const when = (t) => new Date(t).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(",", " الساعة");
const toast = (s) => { const t = $("toast"); t.textContent = s; t.className = "on"; clearTimeout(toast.t); toast.t = setTimeout(() => (t.className = ""), 3500); };
const fail = (e) => { trouble = "حصلت مشكلة في التحميل: " + (e?.message || e); toast(trouble); };

/* data */
async function load() {
  const [a, s, d, m] = await Promise.all([sb.from("radar_accounts").select("*").eq("enabled", true), sb.from("radar_state").select("*"), sb.from("radar_done").select("account_id").eq("day", cairo()), sb.from("radar_settings").select("value").eq("key", "backtest").maybeSingle()]);
  acc = Object.fromEntries(must(a).map((x) => [x.id, x])); state = Object.fromEntries(must(s).map((x) => [x.account_id, x])); done = new Set(must(d).map((x) => x.account_id)); bt = must(m)?.value || null; ready = true; trouble = ""; draw(); loadShops().catch(fail);
}
async function loadShops() {
  const t = cairo(), from = plus(t, -14), linked = Object.values(acc).filter((a) => a.store && a.platform === "meta"), [s, d, m] = await Promise.all([sb.from("radar_stores").select("*").eq("enabled", true), sb.from("radar_store_daily").select("*").gte("date", from), sb.from("radar_daily").select("account_id,date,spend").in("account_id", linked.map((a) => a.id)).gte("date", from)]);
  shops = must(s); sdays = must(d); sspend = {}; for (const x of must(m)) if (x.date >= plus(t, -7) && x.date < t) { const k = acc[x.account_id]?.store; sspend[k] = (sspend[k] || 0) + +x.spend; } draw();
}
async function loadDaily(id) { daily[id] ||= []; daily[id] = must(await sb.from("radar_daily").select("*").eq("account_id", id).gte("date", plus(cairo(), -60)).order("date")); draw(); }
const rows = () => Object.values(state).filter((r) => acc[r.account_id] && L[r.lane]).map((r) => ({ ...r, id: r.account_id, name: acc[r.account_id].name, team: acc[r.account_id].team, a: acc[r.account_id] })).sort((x, y) => ORDER.indexOf(x.lane) - ORDER.indexOf(y.lane) || y.risk - x.risk || y.per_day - x.per_day);
const needs = (R) => R.filter((r) => r.lane === "now" || r.lane === "today");
const TEAM = { Freelance: "فريلانس" }, company = () => Object.values(acc).find((a) => a.team !== "Freelance")?.team || "", ads = (id) => `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${encodeURIComponent(id)}`;
const tag = (k) => `<span class="tag ${k}">${L[k][0]}</span>`, box = (r) => `<label class="ring ${r.lane}"><input type="checkbox" id="c${E(r.id)}" data-done="${E(r.id)}" aria-label="خلصت ${E(r.name)}"${done.has(r.id) ? " checked" : ""}></label>`;

/* radar: distance from the centre = urgency, side = team, size = daily spend */
const BAND = { now: [0, 112], today: [112, 178], wait: [178, 248], scale: [178, 248], project: [178, 248], blind: [248, 314], leave: [248, 314] };
function scope(inner = "") {
  let t = ""; for (let k = 0; k < 120; k++) { const a = k * Math.PI / 60, q = k % 10 ? 313 : 305; t += `M${(320 + Math.cos(a) * 320).toFixed(1)} ${(320 + Math.sin(a) * 320).toFixed(1)}L${(320 + Math.cos(a) * q).toFixed(1)} ${(320 + Math.sin(a) * q).toFixed(1)}`; }
  return `<div class="beam"></div><svg viewBox="-2 -2 644 644" role="img" aria-label="رادار الأكونتات"><circle class="r4" cx="320" cy="320" r="320"/><circle class="r3" cx="320" cy="320" r="248"/><circle class="r2" cx="320" cy="320" r="178"/><circle class="r1" cx="320" cy="320" r="112"/><path class="tick" d="${t}"/><path class="axis" d="M320 0V640"/>${inner}</svg>`;
}
const ini = (n) => { const w = n.replace(/[()\-.]/g, " ").split(/\s+/).filter((x) => x && x !== "The"); return w.length > 1 ? [...w[0]][0] + (/[\u0600-\u06ff]/.test(n) ? "\u200c" : "") + [...w[1]][0] : w[0].slice(0, 2); };
function place(R) {
  const top = Math.max(1, ...R.map((r) => r.per_day)), P = [];
  for (const side of [1, -1]) for (const band of [["now"], ["today"], ["wait", "scale", "project"], ["blind", "leave"]]) {
    const G = R.filter((r) => band.includes(r.lane) && (r.team !== "Freelance" ? 1 : -1) === side);
    G.forEach((r, i) => { const [a, b] = BAND[r.lane], hot = band[0] === "now" || band[0] === "today", q = (hot ? 17 : 9) + 13 * Math.sqrt(r.per_day / top), d = band[0] === "now" ? 34 + 36 * (i % 2) : (a + b) / 2, g = (-90 + (i + .5) * 180 / G.length) * Math.PI / 180; P.push({ r, q, side, a, b, x: side * Math.cos(g) * d, y: Math.sin(g) * d }); });
  }
  for (let k = 0; k < 240; k++) {
    for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { const u = P[i], v = P[j]; let dx = v.x - u.x, dy = v.y - u.y, d = Math.hypot(dx, dy) || .01; const o = u.q + v.q + 4 - d; if (o > 0) { dx = dx / d * o / 2; dy = dy / d * o / 2; u.x -= dx; u.y -= dy; v.x += dx; v.y += dy; } }
    for (const p of P) { const m = p.q + 4; if (p.side * p.x < m) p.x = p.side * m; const d = Math.hypot(p.x, p.y) || .01, lo = p.a ? p.a + p.q : 0, hi = p.b - p.q - 2, t = lo > hi ? (p.a + p.b) / 2 : Math.min(hi, Math.max(lo, d)); if (t !== d) { p.x *= t / d; p.y *= t / d; } }
  }
  return P;
}
const blips = (R) => place(R).map(({ r, q, x, y }) => `<a href="#/account/${E(r.id)}" class="blip ${r.lane}${done.has(r.id) ? " done" : ""}" data-b="${E(r.id)}" tabindex="-1"><title>${E(r.name)}: ${E(r.next_step || r.why)}</title><circle cx="${(320 + x).toFixed(1)}" cy="${(320 + y).toFixed(1)}" r="${q.toFixed(1)}"/>${r.lane === "now" || r.lane === "today" ? `<text x="${(320 + x).toFixed(1)}" y="${(320 + y + 5).toFixed(1)}">${E(ini(r.name))}</text>` : ""}</a>`).join("");
const HINT = "الأقرب للمركز هو الأعجل. حجم النقطة هو صرف اليوم.";

/* views */
const V = {
  home() {
    const R = rows(), Q = needs(R), left = Q.filter((r) => !done.has(r.id)), n = left.length, risk = left.reduce((t, r) => t + r.risk, 0), min = left.reduce((t, r) => t + r.minutes, 0);
    const line = (r) => `<li class="${done.has(r.id) ? "done" : ""}" data-b="${E(r.id)}">${box(r)}<a href="#/account/${E(r.id)}"><b><bdi>${E(r.name)}</bdi></b><span>${E(r.next_step || r.why)}</span></a><p class="money">${r.risk ? `<b>${N(r.risk)}</b><span>جنيه/يوم</span>` : ""}</p></li>`;
    return `<div class="home"><section class="queue"><h1>${n ? `${AC(n)} محتاجينك${n === Q.length ? " النهارده" : " لسه"}` : Q.length ? "خلّصت كل اللي محتاجك" : "مفيش أكونت محتاجك دلوقتي"}</h1>
<p class="lead">${n ? `${N(risk)} جنيه في اليوم في خطر.` : "الباقي ماشي في مستواه الطبيعي."}${Q.length && n < Q.length ? ` خلّصت ${Q.length - n} من ${Q.length}.` : ""}</p>${n ? `<a class="go" href="#/round">ابدأ الجولة، حوالي ${min} دقيقة</a>` : ""}<ul>${[...left, ...Q.filter((r) => done.has(r.id))].map(line).join("")}</ul></section>
<section class="disc"><div class="sides"><span>فريلانس</span><span>${E(company())}</span></div><div class="scope" id="scope">${scope(blips(R))}</div><p class="hint" id="hint">${HINT}</p><p class="key">${ORDER.map((k) => [k, R.filter((r) => r.lane === k).length]).filter((x) => x[1]).map(([k, c]) => `<a class="${k}" href="#/accounts" data-lane="${k}">${L[k][0]} ${c}</a>`).join("")}</p></section></div>`;
  },
  accounts() {
    const A = rows(), R = A.filter((r) => (flt.lane === "all" || r.lane === flt.lane) && (flt.team === "all" || r.team === flt.team) && r.name.toLowerCase().includes(flt.q.trim().toLowerCase())), chip = (k, l, c) => `<button type="button" data-lane="${k}" class="${k}" aria-pressed="${flt.lane === k}">${l} ${c}</button>`;
    return `<h1>الأكونتات</h1><div class="tools"><input id="q" type="search" placeholder="دوّر باسم الأكونت" aria-label="دوّر باسم الأكونت" value="${E(flt.q)}"><div class="seg" role="group" aria-label="الفريق">${[["all", "الكل"], [E(company()), E(company())], ["Freelance", "فريلانس"]].map(([k, l]) => `<button type="button" data-team="${k}" aria-pressed="${flt.team === k}">${l}</button>`).join("")}</div></div><div class="chips">${chip("all", "الكل", A.length)}${ORDER.map((k) => [k, A.filter((r) => r.lane === k).length]).filter((x) => x[1]).map(([k, c]) => chip(k, L[k][0], c)).join("")}</div>
${R.length ? `<ul class="list">${R.map((r) => `<li class="${done.has(r.id) ? "done" : ""}"><a href="#/account/${E(r.id)}"><span class="nm"><b><bdi>${E(r.name)}</bdi></b><small>${E(TEAM[r.team] || r.team)}</small></span>${tag(r.lane)}<span class="why">${E(r.why)}</span><span class="money">${r.per_day ? `<b>${N(r.per_day)}</b><small>جنيه صرف/يوم</small>` : ""}</span></a></li>`).join("")}</ul>` : `<p class="none">مفيش أكونت بالاختيارات دي. <button type="button" data-reset>امسح الاختيارات</button></p>`}`;
  },
  account(id) {
    const r = rows().find((x) => x.id === id); if (!r) return `<a class="back" href="#/accounts">كل الأكونتات</a><h1>الأكونت ده مش في القايمة</h1>`;
    const a = r.a, meta = a.platform === "meta", goal = a.bar_value ? (a.bar_metric === "roas" ? `ROAS ${+a.bar_value} على الأقل` : `${KPI[a.kpi][0]} بـ ${+a.bar_value} بالكتير`) : "مستواه المعتاد", s = shops.find((x) => x.id === a.store);
    return `<a class="back" href="#/accounts">كل الأكونتات</a><header class="ah ${r.lane}"><div><h1><bdi>${E(r.name)}</bdi></h1><p>${tag(r.lane)} <span>${E(TEAM[r.team] || r.team)}</span></p></div><label class="fin"><input type="checkbox" id="c${E(id)}" data-done="${E(id)}"${done.has(id) ? " checked" : ""}>خلّصته النهارده</label></header>
<div class="split"><section><h2>${r.next_step ? E(r.next_step) : "مش محتاج حاجة دلوقتي"}</h2><p class="lead">${E(r.why)}</p><p class="facts">${E(r.facts)}${r.today ? "<br>" + E(r.today) : ""}</p>${r.error ? `<p class="err">آخر سحب فشل، والأرقام دي من ${E(when(r.updated_at))}.</p>` : ""}${r.message ? `<blockquote>${E(r.message)}</blockquote>` : ""}<p class="acts">${r.message ? `<button type="button" class="go" data-copy="${E(id)}">انسخ رسالة العميل</button>` : ""}${meta ? `<a class="btn" href="${ads(id)}" target="_blank" rel="noopener noreferrer">افتح Ads Manager</a>` : ""}</p></section>
<dl>${meta ? `<div><dt>الهدف</dt><dd>${E(goal)} <button type="button" class="link" data-edit="${E(id)}" aria-expanded="${editing === id}">غيّره</button></dd></div>` : ""}${r.risk ? `<div><dt>في خطر</dt><dd>${N(r.risk)} جنيه/يوم</dd></div>` : ""}${r.per_day ? `<div><dt>الصرف</dt><dd>${N(r.per_day)} جنيه/يوم</dd></div>` : ""}${r.free_at && Date.parse(r.free_at) > Date.now() ? `<div><dt>متلمسوش قبل</dt><dd>${E(when(r.free_at))}</dd></div>` : ""}${r.creative_age !== null ? `<div><dt>آخر إعلان جديد</dt><dd>${r.creative_age ? `من ${r.creative_age} يوم` : "النهارده"}</dd></div>` : ""}</dl></div>
${editing === id ? `<form class="edit" data-save="${E(id)}"><label>نوع الهدف<select id="gm"><option value="cpr"${a.bar_metric !== "roas" ? " selected" : ""}>تكلفة ${KPI[a.kpi][0]}، أقصى رقم</option><option value="roas"${a.bar_metric === "roas" ? " selected" : ""}>ROAS، أقل رقم</option></select></label><label>الرقم بعملة الحساب<input id="gv" type="number" inputmode="decimal" min="0" step="any" value="${a.bar_value ?? ""}"></label><button class="go">احفظ الهدف</button><p>سيب الرقم فاضي لو عايزه يتقاس على مستواه المعتاد.</p></form>` : ""}${meta ? charts(a) : ""}${s ? `<section class="shopbox"><h2>المتجر، آخر 7 أيام كاملة</h2>${shop(s)}</section>` : ""}`;
  },
  stores() {
    const R = shops.map((s) => [s, week7(s.id).w.orders]).sort((x, y) => y[1] - x[1]);
    return `<h1>المتاجر</h1><p class="lead">أرقام Shopify لآخر 7 أيام كاملة، مقارنة بالـ7 اللي قبلهم. المبيعات بعد الخصم وقبل المرتجع، والمرتجع بيتسجّل في يوم حصوله حتى لو الأوردر أقدم.</p>${R.length ? R.map(([s]) => shop(s, true)).join("") : `<p class="none">لسه مفيش متاجر متوصلة.</p>`}`;
  },
  week() {
    const R = rows(), tier = (r) => r.per_day >= 4000 ? "A" : r.per_day >= 1000 ? "B" : "C", P = R.filter((r) => r.a.platform === "meta" && r.per_day > 0 && !(r.lane === "leave" && /واقف/.test(r.why))), by = (x, y) => (y.lane === "project") - (x.lane === "project") || y.chronic - x.chronic || (y.creative_age || 0) - (x.creative_age || 0);
    const part = (t, f) => { const l = P.filter((r) => tier(r) === t).sort(by); return l.slice(0, Math.ceil(l.length / f)); }, pick = [...part("A", 1), ...part("B", 2), ...part("C", 4)].sort(by), t = cairo(), wd = new Date(t + "T12:00:00Z").getUTCDay(), start = plus(t, wd > 4 ? 7 - wd : -wd), days = [0, 1, 2, 3, 4].map((i) => plus(start, i)), S = Object.fromEntries(days.map((d) => [d, []])), cap = Math.max(3, Math.ceil(pick.length / 5));
    for (const r of pick) { const f = r.free_at ? cairo(new Date(r.free_at)) : days[0], d = days.find((x) => x >= f && S[x].length < cap) || days.find((x) => S[x].length < cap); if (d) S[d].push(r); }
    return `<h1>الجلسات العميقة الأسبوع ده</h1><p class="lead">جلسة واحدة لكل أكونت: عرض أو كريتيف أو صفحة. الأكبر من 4,000 جنيه في اليوم كل أسبوع، ومن 1,000 لـ 4,000 كل أسبوعين، والأصغر مرة في الشهر.</p><div class="days">${days.map((d) => `<section class="${d === t ? "on" : ""}"><h2>${dm(d)}</h2>${S[d].map((r) => `<a href="#/account/${E(r.id)}" class="${r.lane}"><b><bdi>${E(r.name)}</bdi></b><span>${r.lane === "project" ? "مشكلة قديمة محتاجة حل" : r.creative_age > 20 ? `آخر إعلان جديد من ${r.creative_age} يوم` : `${N(r.per_day)} جنيه/يوم`}</span></a>`).join("")}</section>`).join("")}</div>`;
  },
  rules() {
    const W = 780, bars = bt ? bt.hits.map((h, i) => { const x = i * W / bt.hits.length, w = W / bt.hits.length - 4, a = h / bt.max * 150, f = bt.first[i] / bt.max * 150; return `<rect class="b0" x="${x.toFixed(1)}" y="${150 - a}" width="${w}" height="${a - f}"/><rect class="b1" x="${x.toFixed(1)}" y="${150 - f}" width="${w}" height="${f}"/>`; }).join("") : "";
    return `<h1>الأولوية = صرف اليوم × نسبة البعد عن الهدف</h1><p class="lead">النتيجة بالجنيه: كام جنيه في اليوم في خطر. رقم واحد بيقارن أكونت كبير بأكونت صغير.</p><div class="split"><ul class="laws">${[["اللي هيقف بيسبق أي حاجة.", "رصيد خلصان أو دفعة متأخرة أو إعلانات مرفوضة، مهما كان الأكونت صغير."], ["لازم التغيير يكون أكبر من الصدفة.", "آخر 3 أيام كاملة قصاد الـ14 يوم اللي قبلهم، مع اختبار إحصائي."], ["بعد أي تعديل، 72 ساعة من غير لمس.", "إلا لو النتيجة بقت أسوأ مرتين."], ["المشكلة القديمة مشروع، مش إنذار.", "بتاخد جلسة واحدة في الأسبوع بدل ما تشغلك كل يوم."], ["أقل من 200 جنيه في اليوم بيستنى.", "بيتراجع في المراجعة الأسبوعية."]].map((x) => `<li><b>${x[0]}</b> ${x[1]}</li>`).join("")}</ul>
<section><h2>يومك مع 30 أكونت</h2><ol class="plan">${[["10 د", "افتح الرادار", "قبل ما تفتح Ads Manager."], ["25 د", "حالًا", "رسايل الشحن والدفع، وأي حساب واقف."], ["55 د", "النهارده", "تعديل واحد في كل أكونت."], ["85 د", "3 جلسات عميقة", "الشغل اللي بيكبّر النتيجة."], ["30 د", "العملاء", "سطرين لكل عميل اتعدّل حسابه."]].map((x) => `<li><strong>${x[0]}</strong><span><b>${x[1]}</b>${x[2]}</span></li>`).join("")}</ol><p class="facts">الدقايق دي تقدير، مش قياس.</p></section></div>${bt ? `<section class="chart"><h2>القواعد دي كانت هتنبّهك كام مرة؟</h2><svg viewBox="0 0 ${W} 150" preserveAspectRatio="none" aria-hidden="true">${bars}</svg><p class="facts">آخر ${bt.days} يوم على ${bt.n} أكونت: في المتوسط ${bt.avg} عليهم إنذار في اليوم، منهم ${bt.fresh} جديد (بالبرتقالي)، وأسوأ يوم كان ${bt.max}. إنذارات الرصيد مش محسوبة.</p></section>` : ""}<p class="facts">السحب من Meta وShopify كل 5 دقايق. Meta بتتأخر شوية في تسجيل الأرقام، ونتايج آخر 3 أيام ممكن تزيد. الدرهم والريال محسوبين بحوالي 13 جنيه، للترتيب بس.</p><p class="acts mob"><button type="button" data-app="th">غيّر الألوان، فاتح أو غامق</button><button type="button" data-app="out">خروج</button></p>`;
  },
  round() {
    round ||= { ids: needs(rows()).filter((r) => !done.has(r.id)).map((r) => r.id), i: 0 };
    const { ids, i } = round, all = rows(), r = all.find((x) => x.id === ids[i]), bar = `<div class="prog" role="img" aria-label="${Math.min(i + 1, ids.length)} من ${ids.length}">${ids.map((x, k) => `<i class="${done.has(x) ? "ok" : k === i ? "cur" : ""}"></i>`).join("")}</div>`;
    if (!r) { const d = ids.filter((x) => done.has(x)).length; return `<div class="round">${bar}<div class="card"><h1>${ids.length ? `خلّصت ${d} من ${ids.length}` : "مفيش حاجة مستنياك"}</h1><p class="lead">${d < ids.length ? "اللي أجّلته لسه في القايمة." : "باقي اليوم للشغل العميق."}</p><p class="acts"><a class="go" href="#/week">شوف جلسات الأسبوع</a><a class="btn" href="#/">ارجع للرادار</a></p></div></div>`; }
    return `<div class="round">${bar}<div class="card ${r.lane}"><p>${tag(r.lane)} <span>${i + 1} من ${ids.length}</span></p><h1><bdi>${E(r.name)}</bdi></h1><p class="step">${E(r.next_step || r.why)}</p><p class="lead">${E(r.next_step ? r.why : "")}</p><p class="facts">${E(r.today || r.facts)}</p>${r.message ? `<blockquote>${E(r.message)}</blockquote>` : ""}<p class="acts">${r.message ? `<button type="button" class="btn" data-copy="${E(r.id)}">انسخ الرسالة</button>` : ""}${r.a.platform === "meta" ? `<a class="btn" href="${ads(r.id)}" target="_blank" rel="noopener noreferrer">افتح Ads Manager</a>` : ""}</p></div><p class="acts next"><button type="button" class="go" id="rok" data-ok="${E(r.id)}">خلص، اللي بعده</button><button type="button" class="btn" data-later>أجّله</button><a class="link" href="#/">اخرج من الجولة</a></p></div>`;
  },
};

/* stores */
const net = (o) => o.gross - o.discounts;
function week7(id) { const t = cairo(), sum = (a, b) => sdays.filter((x) => x.store === id && x.date >= a && x.date < b).reduce((o, x) => { for (const k in o) o[k] += +x[k] || 0; return o; }, { orders: 0, gross: 0, discounts: 0, returns: 0, sessions: 0, completed: 0 }); return { n: sum(t, plus(t, 1)), w: sum(plus(t, -7), t), p: sum(plus(t, -14), plus(t, -7)) }; }
function shop(s, title) {
  const c = CU[s.currency] || s.currency, nm = title ? `<h2><bdi>${E(s.name)}</bdi></h2>` : "", { n, w, p } = week7(s.id), sp = sspend[s.id] || 0; if (!s.updated_at) return `<article class="shop">${nm}<p class="err">لسه ما اتسحبش${s.error ? ". مفتاح المتجر مش شغال" : ""}.</p></article>`;
  const dl = (a, b) => { if (!b) return ""; const d = Math.round((a / b - 1) * 100); return `<small class="${d > 4 ? "up" : d < -4 ? "down" : ""}"><bdi dir="ltr">${d > 0 ? "+" : ""}${d}%</bdi> عن الأسبوع اللي قبله</small>`; }, cell = (l, v, x) => `<div><dt>${l}</dt><dd>${v}</dd>${x || ""}</div>`, cv = (o) => o.sessions ? o.completed / o.sessions * 100 : 0;
  const t = cairo(), D = Array.from({ length: 14 }, (_, i) => +(sdays.find((x) => x.store === s.id && x.date === plus(t, i - 14))?.orders || 0)), mx = Math.max(1, ...D), spark = `<svg class="spark" viewBox="0 0 140 48" preserveAspectRatio="none" role="img" aria-label="أوردرات آخر 14 يوم">${D.map((v, i) => `<rect class="${i > 6 ? "b1" : "b0"}" x="${i * 10}" y="${(48 - Math.max(1, v / mx * 48)).toFixed(1)}" width="7" height="${Math.max(1, v / mx * 48).toFixed(1)}"/>`).join("")}</svg>`;
  return `<article class="shop"><header>${nm}<p>النهارده ${N(n.orders)} أوردر بـ ${N(net(n))} ${c}</p>${spark}</header><dl>${cell("الأوردرات", N(w.orders), dl(w.orders, p.orders))}${cell(`المبيعات (${c})`, N(net(w)), dl(net(w), net(p)))}${cell("مرتجع وإلغاء", `<bdi dir="ltr">${N(w.returns)}</bdi>`, net(w) > 0 ? `<small>${Math.round(w.returns / net(w) * 100)}% من المبيعات</small>` : "")}${cell("معدل الشراء", cv(w).toFixed(1) + "%", `<small>كان ${cv(p).toFixed(1)}%، من ${N(w.sessions)} زيارة</small>`)}${cell("ROAS قبل المرتجع", sp ? (net(w) / sp).toFixed(1) : "من غير صرف", sp && w.orders ? `<small>الأوردر بـ ${N(sp / w.orders)} ${c}</small>` : "")}</dl>${s.error ? `<p class="err">آخر سحب من Shopify فشل، والأرقام من قبله.</p>` : ""}</article>`;
}

/* account charts: 60 full days. The cost line is a rolling 7 days, so one quiet day does not shake it. */
let C = null;
function charts(a) {
  const rowsD = daily[a.id]; if (!rowsD?.length) return `<section class="chart"><p class="facts">${rowsD ? "بيحمّل آخر 60 يوم" : ""}</p></section>`;
  const t = cairo(), by = Object.fromEntries(rowsD.map((d) => [d.date, d])), D = Array.from({ length: 60 }, (_, i) => by[plus(t, i - 60)] || { date: plus(t, i - 60), spend: 0 }), k = KPI[a.kpi][1], roas = a.bar_metric === "roas", W = 900, H = 170;
  const roll = D.map((_, i) => { if (i < 6) return null; const w = D.slice(Math.max(0, i - 6), i + 1), sp = w.reduce((s, d) => s + +d.spend, 0), n = w.reduce((s, d) => s + (+d[k] || 0), 0), v = w.reduce((s, d) => s + (+d.value || 0), 0); return roas ? (sp ? v / sp : null) : n ? sp / n : null; });
  const ms = Math.max(1, ...D.map((d) => +d.spend)), bar = +a.bar_value || 0, ok = roll.filter((x) => x !== null).sort((x, y) => x - y), cap = Math.max(bar * 1.3, (ok[Math.floor(ok.length * .95)] || 1) * 1.15), X = (i) => (i + .5) * W / 60, Y = (v) => H - Math.min(v, cap) / cap * H;
  let path = "", pen = 0; roll.forEach((v, i) => { if (v === null) { pen = 0; return; } path += `${pen ? "L" : "M"}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`; pen = 1; }); C = { D, roll, k, roas, u: KPI[a.kpi][0] };
  const axis = `<p class="ax" dir="ltr"><span>${dshort(D[0].date)}</span><span>${dshort(D[59].date)}</span></p>`;
  return `<section class="chart" data-chart><h2>${roas ? "ROAS حسب Meta" : `تكلفة ${C.u}`}، متوسط 7 أيام</h2><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="آخر 60 يوم">${bar ? `<path class="goal" d="M0 ${Y(bar).toFixed(1)}H${W}"/>` : ""}<path class="ln" d="${path}"/><path class="cur" d=""/></svg>${bar ? `<p class="facts">الخط المتقطع هو الهدف: ${bar}.</p>` : ""}<h2>الصرف في اليوم</h2><svg viewBox="0 0 ${W} 90" preserveAspectRatio="none" aria-hidden="true">${D.map((d, i) => `<rect class="b1" x="${(i * W / 60 + 1.5).toFixed(1)}" y="${(90 - d.spend / ms * 90).toFixed(1)}" width="12" height="${(d.spend / ms * 90).toFixed(1)}"/>`).join("")}<path class="cur" d=""/></svg>${axis}<p class="read" id="read">مرّر على الرسم عشان تشوف أي يوم.</p></section>`;
}

/* shell */
const route = () => { const [v, id] = location.hash.replace(/^#\/?/, "").split("/"); return V[v] ? [v, id && decodeURIComponent(id)] : ["home"]; };
let last = "";
function draw() {
  if (!uid) return; const [v, id] = route(), key = v + (id || ""), el = $("view"), keep = {}, f = document.activeElement, fid = f && el.contains(f) ? f.id : "", pos = fid && f.type === "search" ? f.selectionStart : null;
  if (v !== "round") round = null; if (key !== last) editing = null;
  if (key === last) for (const x of el.querySelectorAll("input[id]:not([type=checkbox]),select[id]")) keep[x.id] = x.value;
  el.className = "v-" + v; el.innerHTML = !ready ? `<h1>بيحمّل</h1>` : !Object.keys(state).length ? `<h1>لسه مفيش أرقام</h1><p class="lead">دوس «حدّث دلوقتي» لأول سحب. بياخد حوالي دقيقة.</p>` : V[v](id);
  for (const k in keep) if ($(k)) $(k).value = keep[k]; if (fid && $(fid)) { $(fid).focus({ preventScroll: true }); if (pos !== null) $(fid).setSelectionRange(pos, pos); }
  for (const x of $("nav").children) x.toggleAttribute("aria-current", x.dataset.v === v || (v === "account" && x.dataset.v === "accounts") || (v === "round" && x.dataset.v === "home"));
  document.body.classList.toggle("focus", v === "round"); const moved = key !== last; if (moved) { last = key; scrollTo(0, 0); } if (v === "account" && acc[id]?.platform === "meta" && (moved || !daily[id])) loadDaily(id).catch(fail); tick();
}
function tick() { const t = Math.max(0, ...Object.values(state).map((r) => Date.parse(r.updated_at))); if (!t) return; const m = Math.round((Date.now() - t) / 6e4); $("ago").textContent = m < 1 ? "اتحدّث دلوقتي" : m < 60 ? `من ${m} دقيقة${m > 15 ? "، متأخر" : ""}` : `من ${Math.round(m / 60)} ساعة، السحب واقف`; }
const soon = () => { clearTimeout(timer); timer = setTimeout(() => { draw(); const b = document.querySelector("#scope .beam"); if (b) b.classList.add("spin"); }, 400); };
function listen() {
  if (chan) sb.removeChannel(chan); let first = true;
  chan = sb.channel("radar").on("postgres_changes", { event: "*", schema: "public", table: "radar_state" }, (p) => { const r = p.new; if (!r?.account_id) return; state[r.account_id] = r; soon(); if (route()[1] === r.account_id) loadDaily(r.account_id).catch(fail); })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "radar_done" }, (p) => { if (p.new.day === cairo() && !done.has(p.new.account_id)) { done.add(p.new.account_id); soon(); } })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "radar_stores" }, () => { clearTimeout(stimer); stimer = setTimeout(() => loadShops().catch(fail), 1500); })
    .subscribe((s) => { const on = s === "SUBSCRIBED"; $("live").className = on ? "on" : ""; $("live").textContent = on ? "متصل لحظيًا" : "بيتوصل"; if (on && !first) load().catch(fail); if (on) first = false; });
}
async function sync(bodies) { const r = await Promise.all(bodies.map((body) => sb.functions.invoke("radar-sync", { body }))), bad = r.find((x) => x.error); if (bad) throw bad.error; return r.flatMap((x) => x.data?.errors || []); }
async function mark(i, on) { const day = cairo(); on ? done.add(i) : done.delete(i); draw(); const { error } = on ? await sb.from("radar_done").upsert({ user_id: uid, account_id: i, day }, { ignoreDuplicates: true }) : await sb.from("radar_done").delete().eq("account_id", i).eq("day", day); if (error) { on ? done.delete(i) : done.add(i); draw(); toast("العلامة ما اتحفظتش، جرّب تاني."); } }
async function copy(b) { const x = state[b.dataset.copy].message; try { await navigator.clipboard.writeText(x); toast("الرسالة اتنسخت"); } catch { const q = document.querySelector("blockquote"); if (q) getSelection().selectAllChildren(q); toast("حدّدتلك الرسالة، انسخها بإيدك"); } }
const hot = (id) => { for (const x of document.querySelectorAll("[data-b]")) x.classList.toggle("hot", x.dataset.b === id); const h = $("hint"), r = id && state[id]; if (h) h.textContent = r ? `${acc[id].name}: ${r.next_step || r.why}` : HINT; };

const view = $("view");
view.addEventListener("click", (e) => {
  const t = e.target.closest("[data-app],[data-lane],[data-team],[data-reset],[data-copy],[data-edit],[data-ok],[data-later]"); if (!t) return; const d = t.dataset;
  if ("app" in d) $(d.app).click(); else if ("lane" in d) { flt.lane = d.lane; if (t.tagName === "BUTTON") draw(); } else if ("team" in d) { flt.team = d.team; draw(); } else if ("reset" in d) { Object.assign(flt, { lane: "all", team: "all", q: "" }); if ($("q")) $("q").value = ""; draw(); }
  else if ("copy" in d) copy(t); else if ("edit" in d) { editing = editing === d.edit ? null : d.edit; draw(); $("gv")?.focus(); }
  else if ("ok" in d) { round.i++; mark(d.ok, true); scrollTo(0, 0); $("rok")?.focus({ preventScroll: true }); } else if ("later" in d) { round.i++; draw(); scrollTo(0, 0); $("rok")?.focus({ preventScroll: true }); }
});
view.addEventListener("change", (e) => { if (e.target.dataset?.done) mark(e.target.dataset.done, e.target.checked); });
view.addEventListener("input", (e) => { if (e.target.id === "q") { flt.q = e.target.value; draw(); } });
view.addEventListener("submit", async (e) => { e.preventDefault(); const i = e.target.dataset.save, v = parseFloat($("gv").value), ok = v > 0, patch = { bar_metric: ok ? $("gm").value : null, bar_value: ok ? v : null, bar_source: ok ? "rule" : "" }, { data, error } = await sb.from("radar_accounts").update(patch).eq("id", i).select("id"); if (error || !data.length) return toast("الهدف ما اتحفظش، جرّب تاني."); Object.assign(acc[i], patch); editing = null; draw(); toast("الهدف اتحفظ، والترتيب بيتحسب من جديد"); try { await sync([{ ids: [i] }]); } catch (x) { fail(x); } });
for (const ev of ["mouseover", "focusin"]) view.addEventListener(ev, (e) => { if (route()[0] === "home") hot(e.target.closest("[data-b]")?.dataset.b); });
view.addEventListener("mouseleave", () => hot());
for (const ev of ["pointermove", "pointerdown"]) view.addEventListener(ev, (e) => { const b = e.target.closest("[data-chart]"); if (!b || !C) return; const s = b.querySelector("svg").getBoundingClientRect(), i = Math.min(59, Math.max(0, Math.floor((e.clientX - s.left) / s.width * 60))), d = C.D[i], v = C.roll[i]; for (const c of b.querySelectorAll(".cur")) c.setAttribute("d", `M${(i + .5) * 15} 0V170`); $("read").textContent = `${dm(d.date)}: صرف ${F(+d.spend)}، والنتايج ${N(+d[C.k] || 0)}${v === null ? "" : `، ${C.roas ? "ROAS" : C.u} على 7 أيام ${F(v)}`}`; });
$("rf").onclick = async () => { const b = $("rf"); b.disabled = true; b.textContent = "بيسحب"; document.querySelector("#scope .beam")?.classList.add("spin"); try { const e = await sync([0, 1, 2, 3].map((batch) => ({ batch, of: 4 }))); await load(); toast(e.length ? `اتحدّث، و${e.length} مصادر فيها خطأ` : "كل الأرقام اتحدّثت"); } catch { toast("السحب فشل، جرّب تاني بعد دقيقة."); } b.disabled = false; b.textContent = "حدّث دلوقتي"; };
const theme = (t) => { document.documentElement.dataset.theme = t; $("th").textContent = t === "light" ? "غامق" : "فاتح"; try { localStorage.setItem("radar-theme", t); } catch {} };
let saved = "dark"; try { saved = localStorage.getItem("radar-theme") || "dark"; } catch {} theme(saved); $("th").onclick = () => theme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
$("out").onclick = () => sb.auth.signOut(); $("lr").innerHTML = scope();
$("lf").onsubmit = async (e) => { e.preventDefault(); $("le").textContent = ""; const { error } = await sb.auth.signInWithPassword({ email: $("em").value.trim(), password: $("pw").value }); $("pw").value = ""; if (error) $("le").textContent = error.status === 400 ? "الإيميل أو الباسورد مش صح." : "مش قادر أوصل للسيرفر. جرّب تاني."; };
addEventListener("hashchange", () => { draw(); $("view").focus({ preventScroll: true }); });
document.addEventListener("visibilitychange", () => { if (!document.hidden && uid) load().catch(fail); });
setInterval(tick, 30000);
sb.auth.onAuthStateChange((ev, ses) => { const id = ses?.user?.id || null; $("login").hidden = !!id; $("app").hidden = !id; if (id === uid) return; uid = id; if (id) { draw(); setTimeout(() => { load().catch(fail); listen(); }, 0); } else { if (chan) sb.removeChannel(chan); chan = null; acc = {}; state = {}; daily = {}; shops = []; sdays = []; sspend = {}; done.clear(); ready = false; last = ""; $("view").innerHTML = ""; } });
}
