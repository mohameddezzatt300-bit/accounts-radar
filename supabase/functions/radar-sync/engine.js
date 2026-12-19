// The rules. Pure functions, no network: the same file runs in the cloud and in the tests.
// Priority = daily spend x how far the result is from its target, in EGP.
const RK = { purchases: "purchases", messages: "messages", engagement: "engagement", likes: "likes", clicks: "clicks", leads: "leads" };
export const FX = { EGP: 1, AED: 13, QAR: 13, SAR: 12.7 }; // approximate, used only to rank accounts against each other
const UNIT = { purchases: "الأوردر", messages: "المحادثة", engagement: "التفاعل", likes: "اللايك", clicks: "الكليك", leads: "الـ lead" };
const CUR = { EGP: "جنيه", AED: "درهم", QAR: "ريال", SAR: "ريال" };
const EDIT = ["budget", "run_status", "create_ad", "creative", "targeting", "bid", "create_campaign"];
const TZ = "Africa/Cairo", DAY = 864e5;

export const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const local = (d) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, dm: `${p.day}/${p.month}`, hm: `${p.hour}:${p.minute}`, hours: +p.hour + p.minute / 60 }; };
export const fmt = (x) => Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-US") : Math.abs(x) >= 1 ? String(+x.toFixed(1)) : x === 0 ? "0" : x.toFixed(2);
const daysAr = (d) => d < .9 ? "أقل من يوم" : d < 1.3 ? "حوالي يوم" : d < 1.8 ? "حوالي يوم ونص" : d < 2.5 ? "حوالي يومين" : `حوالي ${Math.round(d)} أيام`;

function erf(x) { const s = Math.sign(x); x = Math.abs(x); const t = 1 / (1 + .3275911 * x); return s * (1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - .284496736) * t + .254829592) * t * Math.exp(-x * x)); }
function cdf(k, lam) { if (lam > 400) return .5 * (1 + erf((k + .5 - lam) / Math.sqrt(2 * lam))); let t = Math.exp(-lam), s = t; for (let i = 1; i <= Math.floor(k); i++) { t *= lam / i; s += t; } return Math.min(1, s); }
function agg(day, end, n, k) { const o = { sp: 0, n: 0, val: 0, active: 0 }; for (let i = 0; i < n; i++) { const d = day[addDays(end, -i)]; if (!d) continue; o.sp += +d.spend || 0; o.n += +d[RK[k]] || 0; o.val += +d.value || 0; if (+d.spend > 0) o.active++; } return o; }

export function signal(day, end, kpi, bar) {
  const a = agg(day, end, 3, kpi), b = agg(day, addDays(end, -3), 14, kpi), w = agg(day, end, 14, kpi), y = agg(day, end, 1, kpi), p7 = agg(day, addDays(end, -1), 7, kpi);
  const s = { a, b, w, y, avg7: p7.sp / 7, fresh: 0, gap: 0, stop: false, up: false, better: false, chronic: 0, ratio: 0, lvl: 0, lvl3: 0 };
  if (p7.sp > 0 && p7.active >= 5 && y.sp < .25 * p7.sp / 7) s.stop = true;
  if (b.n >= 5 && a.sp > 0 && b.sp > 0) {
    const exp = a.sp / (b.sp / b.n), r = a.n ? exp / a.n : 9; s.ratio = r;
    if (r >= 1.25 && cdf(a.n, exp) < .05) { s.fresh = r; s.gap = Math.min(1, 1 - 1 / r); }
    if (r <= .8 && 1 - cdf(a.n - 1, exp) < .05) s.better = true;
  }
  if (bar && w.sp > 0) {
    const lv = (o) => bar.metric === "cpr" ? (o.n ? o.sp / o.n / bar.value : 9) : (o.val && o.sp ? bar.value / (o.val / o.sp) : 9);
    s.lvl = lv(w); s.lvl3 = lv(a);
    if (s.lvl >= 1.2) s.chronic = Math.min(1, 1 - 1 / s.lvl);
    if (s.lvl <= 1 && s.lvl3 <= .9 && a.n >= 10 && !s.fresh) s.up = true;
  } else if (s.better && a.n >= 10) s.up = true;
  return s;
}

/** acc: radar_accounts row · daily: rows · live: {currency,status,cap,spent,full3,ads,newest,bad[],events[]} · store: {orders,sales,spend}|null over the last 3 full days */
export function classify(acc, daily, live, store, now, owner) {
  if (acc.platform === "manual") return { lane: "blind", why: acc.note, next_step: acc.next_step || null, message: null, facts: "", today: "", minutes: 0, risk: 0, per_day: 0, chronic: 0, creative_age: null, free_at: null };
  const T = local(now), yest = addDays(T.date, -1), day = Object.fromEntries(daily.map((x) => [x.date, x])), bar = acc.bar_metric && +acc.bar_value ? { metric: acc.bar_metric, value: +acc.bar_value } : null;
  const s = signal(day, yest, acc.kpi, bar), { a, b } = s, u = UNIT[acc.kpi], c = CUR[live.currency] || live.currency, fx = FX[live.currency] || 1, n = fmt;
  const pace = live.full3 / 3, perDay = a.sp / 3 * fx, left = live.cap ? live.cap - live.spent : null, dl = left !== null && pace > 0 ? left / pace : null;
  const human = live.events.filter((e) => e[2] && e[2] !== "Meta" && EDIT.some((k) => e[1].includes(k)));
  const edited = human.length ? new Date(human[0][0].replace(/\+0000$/, "Z")) : null, hrs = edited ? (now - edited) / 36e5 : 1e4, cool = hrs < 72, free = edited ? new Date(+edited + 72 * 36e5) : null;
  const stopper = human.find((e) => e[1].includes("run_status"))?.[2] || null, ed = edited ? local(edited).dm : "", fr = free ? `${local(free).dm} الساعة ${local(free).hm}` : "";
  const cpr = a.n ? a.sp / a.n : null, was = b.n ? b.sp / b.n : null, age = live.newest ? Math.round((Date.parse(T.date) - Date.parse(live.newest.slice(0, 10))) / DAY) : null;
  const td = day[T.date] || {}, tsp = +td.spend || 0, tn = +td[RK[acc.kpi]] || 0, last = daily.filter((x) => +x.spend > 5).map((x) => x.date).sort().pop(), idle = last ? Math.round((Date.parse(T.date) - Date.parse(last)) / DAY) : null;
  const bad = live.bad.length, slow = T.hours >= 12 && s.y.sp > 20 && live.ads > 0 && tsp < .15 * s.avg7 * T.hours / 24, roas3 = a.sp ? a.val / a.sp : 0;
  let risk = perDay * Math.min(1, Math.max(s.gap, s.lvl3 > 1 ? 1 - 1 / s.lvl3 : 0)), lane = "", why = "", next = null, msg = null, min = 0;
  const topup = dl !== null ? `مساء الخير، محتاجين نشحن حساب الإعلانات عشان الحملات متقفش. الرصيد الحالي ${n(left)} ${c} وبنصرف حوالي ${n(pace)} في اليوم.` : null;

  if (!last || idle > 21) { lane = "leave"; why = acc.note || (last ? `مفيش صرف من ${idle} يوم.` : "مفيش صرف مسجّل."); risk = 0; }
  else if (dl !== null && dl <= 2) { lane = "now"; min = 5; risk = pace * fx; why = `فاضل ${n(left)} ${c} في حد الصرف، ` + (dl < .5 ? "يعني ساعات والإعلانات تقف." : `يعني ${daysAr(dl)}.`); next = "ابعت للعميل يشحن قبل أي تعديل."; msg = topup; }
  else if (slow && !(stopper === owner && hrs < 48 && !bad)) { lane = "now"; min = 10; risk = s.avg7 * fx; why = `الصرف وقف النهارده: ${n(tsp)} ${c} لحد ${T.hm}، والمتوسط ${n(s.avg7)} في اليوم.`; next = "افتح الإعلانات وشوف فيها رفض أو مراجعة أو إيقاف.";
    if (bad) { why += ` السبب الأقرب: ${bad} إعلانات اترفضت من Meta في آخر 7 أيام، والكامبين لسه باين Active.`; next = "افتح سبب الرفض، وعدّل الإعلان أو اطلب مراجعة."; } }
  else if (live.status !== 1 && perDay > 0) { lane = "now"; min = 5; risk = perDay; why = "الحساب عليه مشكلة دفع أو تقييد، ولسه كان بيصرف."; next = "كلّم العميل يسدد أو يغيّر الكارت قبل ما يتقفل."; msg = "مساء الخير، فيه دفعة على حساب الإعلانات ما اتحصّلتش من الكارت. محتاجين نسددها عشان الحملات متقفش."; }
  else if (left !== null && left <= 1) { lane = "now"; min = 5; risk = 0; why = `حد الصرف خلص، والحساب واقف بقاله ${idle} يوم.`; next = "اسأل العميل: نشحن ونكمّل، ولا نقفل الحساب رسمي؟"; msg = `مساء الخير، رصيد حساب الإعلانات خلص والحملات واقفة من ${idle} يوم. تحبوا نشحن ونكمّل ولا نأجل؟`; }
  else if ((live.ads === 0 || s.stop) && stopper === owner) { lane = "leave"; why = `واقف لأنك وقفته بنفسك (${ed}).`; risk = 0; }
  else if (live.ads === 0 || s.stop) { lane = "now"; min = 10; risk = s.avg7 * fx; why = live.ads === 0 ? "مفيش ولا إعلان شغال" : `الصرف نزل امبارح لـ ${n(s.y.sp)} ${c} والمتوسط ${n(s.avg7)}`; why += live.ads === 0 && stopper ? `، والإيقاف اتعمل من حساب ${stopper} يوم ${ed}.` : "."; next = "اعرف السبب: إيقاف مقصود ولا غلطة؟"; msg = "مساء الخير، لقيت الحملات اتوقفت. ده مقصود من عندكم ولا نرجّعها؟"; }
  if (lane === "now" && perDay > 0 && s.lvl3 > 1.2 && cpr) why += ` وكمان ${u} بـ ${n(cpr)} ${c}` + (bar.metric === "cpr" ? ` والهدف ${n(bar.value)}.` : ` و ROAS ${roas3.toFixed(1)} والهدف ${n(bar.value)}.`);

  if (!lane) {
    let extra = "", floorHit = false;
    if (store && store.orders) {
      extra = ` المتجر: ${n(store.orders)} أوردر في 3 أيام، الأوردر بـ ${n(store.spend / store.orders)} ${c}.`;
      if (+acc.store_roas_floor && store.spend) { const f = +acc.store_roas_floor, r = store.sales / store.spend; s.fresh = 0; floorHit = r < f; risk = store.spend / 3 * fx * Math.max(0, 1 - r / f); extra = ` ROAS المتجر ${r.toFixed(1)}، والحد بتاعك ${n(f)}.` + (acc.note ? ` ${acc.note}` : ""); }
    }
    const warn = dl !== null && dl <= 5 ? ` وحد الصرف يكفّي ${daysAr(dl)} بس.` : "", own = +acc.store_roas_floor && store; if (warn) msg = topup;
    let w2 = "";
    if (a.sp > 0 && !a.n) w2 = "صرف من غير ولا نتيجة في آخر 3 أيام.";
    else if (s.fresh) w2 = `تكلفة ${u} زادت من ${n(was)} لـ ${n(cpr)} ${c} في آخر 3 أيام.`;
    else if (bar && s.lvl3 > 1.2) w2 = bar.metric === "cpr" ? `${u} بـ ${n(cpr)} ${c} والهدف ${n(bar.value)}.` : `${u} بـ ${n(cpr)} ${c}، و ROAS ${roas3.toFixed(1)} والهدف ${n(bar.value)}.`;
    const isBad = own ? floorHit : s.fresh || (bar && s.lvl3 > 1.2) || (a.sp > 0 && !a.n && s.ratio >= 1.25);
    if (isBad && risk < 200) { lane = "leave"; why = w2 + " المبلغ صغير، يستنى المراجعة الأسبوعية."; }
    else if (isBad && cool && s.ratio < 2 && s.lvl3 < 3) { lane = "wait"; min = 1; why = (own ? "" : w2) + extra + ` اتعدّل ${ed}.`; next = `متلمسوش قبل ${fr}، التعديل لسه بياخد وقته.`; }
    else if (s.fresh) { lane = "today"; min = 15; why = w2 + extra; next = s.ratio < 1.5 ? "شوف أنهي كامبين رفع المتوسط، وقلّله بس." : s.ratio >= 3 && acc.kpi === "purchases" && a.n < 5 ? "اختبر أوردر على الموقع والبيكسل الأول، وبعدها الإعلانات." : "ارجع لآخر تعديل في الميزانية أو الإعلانات، وقلّل الزيادة لحد ما التكلفة ترجع."; }
    else if (isBad) { lane = "project"; min = 45; why = w2 + extra + " المشكلة قديمة مش جديدة."; next = "مش محتاج فتحة كل يوم. محتاج جلسة شغل واحدة: عرض أو كريتيف أو صفحة."; }
    else if (s.up && acc.bar_source && acc.kpi === "purchases") { lane = cool ? "wait" : "scale"; min = cool ? 1 : 5; risk = 0; why = bar.metric === "roas" ? `ROAS ${roas3.toFixed(1)} في 3 أيام والهدف ${n(bar.value)}.` : `${u} بـ ${n(cpr)} ${c} والهدف ${n(bar.value)}.`; next = cool ? `كويس، بس اتعدّل ${ed}. ينفع يتزوّد بعد ${fr}.` : warn ? "اشحن الأول، وبعدها زوّد 15–20%." : "زوّد 15–20% خطوة واحدة."; }
    else { lane = "leave"; why = "ماشي في مستواه الطبيعي."; risk = 0; }
    why += warn; if (bad) why += ` وفيه ${bad} إعلانات مرفوضة من Meta.`;
    if (lane === "today" && tn >= 5 && tsp / tn <= .6 * cpr && tsp / tn <= 1.1 * was) next = `النهارده أحسن (${u} بـ ${n(tsp / tn)}). راجع آخر اليوم قبل ما تقلّل حاجة.`;
  }
  return { lane, why: why.trim(), next_step: next, message: msg, minutes: min, risk: Math.round(risk), per_day: Math.round(perDay), chronic: Math.round(perDay * s.chronic), creative_age: age, free_at: cool && free ? free.toISOString() : null,
    facts: a.sp ? `صرف ${n(a.sp / 3)} ${c}/يوم` + (cpr ? ` · ${u} بـ ${n(cpr)}` + (was ? ` (كان ${n(was)})` : "") : "") : "مفيش صرف في آخر 3 أيام",
    today: tsp ? `النهارده لحد ${T.hm}: صرف ${n(tsp)} ${c}، والنتايج ${Math.round(tn).toLocaleString("en-US")}` : "" };
}

/** How many accounts the performance rules would have raised on each of the last 39 full days. */
export function backtest(accounts, dailyBy, now) {
  const t = local(now).date, hits = [], first = [];
  for (let k = 39; k >= 1; k--) { let h = 0, f = 0; const e = addDays(t, -k); for (const acc of accounts) { const day = dailyBy[acc.id] || {}, bar = acc.bar_metric && +acc.bar_value ? { metric: acc.bar_metric, value: +acc.bar_value } : null, s = signal(day, e, acc.kpi, bar), p = signal(day, addDays(e, -1), acc.kpi, bar), x = !!(s.fresh || s.stop); h += x; f += x && !(p.fresh || p.stop); } hits.push(h); first.push(f); }
  const avg = (v) => +(v.reduce((x, y) => x + y, 0) / v.length).toFixed(1); return { hits, first, avg: avg(hits), fresh: avg(first), max: Math.max(...hits), days: hits.length, n: accounts.length };
}
