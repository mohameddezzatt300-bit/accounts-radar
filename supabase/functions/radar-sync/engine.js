// The rules. Pure functions, no network: the same file runs in the cloud and in the tests.
// Priority = daily spend x how far the result is from its target, in EGP.
const RK = { purchases: "purchases", messages: "messages", engagement: "engagement", likes: "likes", clicks: "clicks", leads: "leads" };
export const FX = { EGP: 1, AED: 13, QAR: 13, SAR: 12.7 }; // approximate, used only to rank accounts against each other
const UNIT = { ar: { purchases: "الأوردر", messages: "المحادثة", engagement: "التفاعل", likes: "اللايك", clicks: "الكليك", leads: "الـ lead" }, en: { purchases: "order", messages: "conversation", engagement: "engagement", likes: "like", clicks: "click", leads: "lead" } };
const CUR = { EGP: "جنيه", AED: "درهم", QAR: "ريال", SAR: "ريال" };
const EDIT = ["budget", "run_status", "create_ad", "creative", "targeting", "bid", "create_campaign"];
const TZ = "Africa/Cairo", DAY = 864e5;

export const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const local = (d) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d).map((x) => [x.type, x.value])); return { date: `${p.year}-${p.month}-${p.day}`, dm: `${p.day}/${p.month}`, hm: `${p.hour}:${p.minute}`, hours: +p.hour + p.minute / 60 }; };
export const fmt = (x) => Math.abs(x) >= 100 ? Math.round(x).toLocaleString("en-US") : Math.abs(x) >= 1 ? String(+x.toFixed(1)) : x === 0 ? "0" : x.toFixed(2);
const daysAr = (d) => d < .9 ? "أقل من يوم" : d < 1.3 ? "حوالي يوم" : d < 1.8 ? "حوالي يوم ونص" : d < 2.5 ? "حوالي يومين" : `حوالي ${Math.round(d)} أيام`;
const daysEn = (d) => d < .9 ? "less than a day" : d < 1.3 ? "about a day" : d < 1.8 ? "about a day and a half" : d < 2.5 ? "about two days" : `about ${Math.round(d)} days`;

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
export function classify(...x) {
  const ar = card("ar", ...x), { why, next_step, message, facts, today } = card("en", ...x);
  return { ...ar, en: { why, next_step, message, facts, today } };
}

/* The one step of a card. It comes from the cause (which ad, which campaign, or the site) and from the last edit, never from the ratio alone. */
export function advise(t, acc, c, edits, store, spendUp) {
  const q = (x) => `«${x}»`, name = (x) => q(String(x || "").slice(0, 60)), n = (x) => fmt(x);
  if (acc.kpi === "purchases" && store?.meta >= 8 && store.meta > 1.6 * store.week) return t(`صلّح البيكسل الأول: Meta حاسبة ${n(store.meta)} أوردر في 7 أيام والمتجر فيه ${n(store.week)}.`, `Fix the pixel first: Meta counted ${n(store.meta)} orders in 7 days and the store has ${n(store.week)}.`);
  // A raise that is still in place, on a campaign or ad set that the cause points at.
  const latest = {}; for (const e of edits) if (e.what === "budget" || e.what === "off") latest[e.id] ||= e;
  const up = Object.values(latest).filter((e) => e.what === "budget" && !e.life && e.from > 0 && e.to >= 1.2 * e.from).sort((x, y) => (y.to - y.from) - (x.to - x.from))[0];
  if (!c?.kind || c.kind === "ok") return null; const one = c.bad?.[0], top = c.camps?.find((x) => x.hit);
  if (up && spendUp && (c.kind === "mix" || (c.kind === "camp" && up.id === top?.id) || (c.kind === "spread" && !c.why))) return t(`رجّع ميزانية ${name(up.name)} من ${n(up.to)} لـ ${n(up.from)}.`, `Put the budget of ${name(up.name)} back from ${n(up.to)} to ${n(up.from)}.`);
  if (c.kind === "ad") return !one.on ? t(`سيب الأكونت: إعلان ${name(one.ad)} هو السبب واتقفل خلاص.`, `Leave it: the ad ${name(one.ad)} was the cause and it is off now.`) : one.s < .5 ? t(`اقفل إعلان ${name(one.ad)} بس.`, `Turn off only the ad ${name(one.ad)}.`) : c.best?.[0]?.n >= 8 ? t(`انقل ميزانية إعلان ${name(one.ad)} بالتدريج لـ ${name(c.best[0].ad)}.`, `Move the budget of ${name(one.ad)} step by step to ${name(c.best[0].ad)}.`) : t(`شغّل كريتيف جديد جنب إعلان ${name(one.ad)}، وقلّله لما الجديد يثبت.`, `Run new creative beside the ad ${name(one.ad)}, and cut it once the new one proves itself.`);
  if (c.kind === "camp") return top.on ? t(`قلّل ميزانية كامبين ${name(top.camp)} بس.`, `Cut the budget of the campaign ${name(top.camp)} only.`) : t(`سيب الأكونت: كامبين ${name(top.camp)} هو السبب واتقفل خلاص.`, `Leave it: the campaign ${name(top.camp)} was the cause and it is off now.`);
  if (c.kind === "mix") return t("رجّع توزيع الميزانية بين الكامبينات زي ما كان.", "Put the budget split between the campaigns back as it was.");
  if (c.camps?.length && !c.camps.some((x) => x.on)) return t("سيب الأكونت: الكامبينات الغالية اتقفلت خلاص.", "Leave it: the dear campaigns are off now.");
  if (c.why?.k === "cvr") return acc.kpi === "purchases" ? t("اعمل أوردر تجريبي على الموقع، وراجع المخزون والعرض.", "Place a test order on the site, and check stock and the offer.") : t("راجع العرض والرسالة الترحيبية أو الفورم.", "Check the offer and the welcome message or form.");
  if (c.why?.k === "ctr") return t("نزّل كريتيف جديد.", "Launch new creative.");
  if (c.why?.k === "cpm") return t("هدّي الميزانية لحد ما سعر الظهور ينزل.", "Ease the budget until the price per thousand views drops.");
  const live = c.bad?.find((x) => x.on); return live ? t(`اقفل إعلان ${name(live.ad)}، هو الأغلى.`, `Turn off the ad ${name(live.ad)}, it is the dearest.`) : t("جهّز عرض أو كريتيف جديد.", "Prepare a new offer or new creative.");
}

function card(lang, acc, daily, live, store, now, owner, extra0 = {}) {
  const edits = extra0.edits || [], cs = extra0.cause;
  const t = (ar, en) => lang === "en" ? en : ar, note = t(acc.note, acc.note_en || acc.note), days = t(daysAr, daysEn);
  if (acc.platform === "manual") return { lane: "blind", why: note, next_step: t(acc.next_step, acc.next_step_en || acc.next_step) || null, message: null, facts: "", today: "", minutes: 0, risk: 0, per_day: 0, chronic: 0, creative_age: null, free_at: null };
  const T = local(now), yest = addDays(T.date, -1), day = Object.fromEntries(daily.map((x) => [x.date, x])), bar = acc.bar_metric && +acc.bar_value ? { metric: acc.bar_metric, value: +acc.bar_value } : null;
  const s = signal(day, yest, acc.kpi, bar), { a, b } = s, u = UNIT[lang][acc.kpi], c = t(CUR[live.currency], null) || live.currency, fx = FX[live.currency] || 1, n = (x) => x == null ? "" : fmt(x); // both languages are built each time, so a missing number must not throw
  const pace = live.full3 / 3, perDay = a.sp / 3 * fx, left = live.cap ? live.cap - live.spent : null, dl = left !== null && pace > 0 ? left / pace : null;
  const human = live.events.filter((e) => e[2] && e[2] !== "Meta" && EDIT.some((k) => e[1].includes(k)));
  const edited = human.length ? new Date(human[0][0].replace(/\+0000$/, "Z")) : null, hrs = edited ? (now - edited) / 36e5 : 1e4, cool = hrs < 72, free = edited ? new Date(+edited + 72 * 36e5) : null;
  const stopper = human.find((e) => e[1].includes("run_status"))?.[2] || null, ed = edited ? local(edited).dm : "", fr = free ? `${local(free).dm} ${t("الساعة", "at")} ${local(free).hm}` : "";
  const cpr = a.n ? a.sp / a.n : null, was = b.n ? b.sp / b.n : null, age = live.newest ? Math.round((Date.parse(T.date) - Date.parse(live.newest.slice(0, 10))) / DAY) : null;
  const td = day[T.date] || {}, tsp = +td.spend || 0, tn = +td[RK[acc.kpi]] || 0, last = daily.filter((x) => +x.spend > 5).map((x) => x.date).sort().pop(), idle = last ? Math.round((Date.parse(T.date) - Date.parse(last)) / DAY) : null;
  const bad = live.bad.length, slow = T.hours >= 12 && s.y.sp > 20 && live.ads > 0 && tsp < .15 * s.avg7 * T.hours / 24, roas3 = a.sp ? a.val / a.sp : 0;
  const recent = edits.filter((e) => +now - Date.parse(e.at) < 72 * 36e5), down = recent.filter((e) => e.what === "off" ? e.level === "adset" || (e.level === "camp" && (!cs?.camps || cs.camps.some((x) => x.id === e.id))) : e.what === "budget" && e.to < e.from), raised = recent.some((e) => e.what === "budget" && e.to > e.from), calmed = cool && down.length && !raised ? down[0] : null;
  const rejected = live.ads === 0 && bad > 0, step = () => advise(t, acc, cs, edits, store, b.active && a.sp / 3 > 1.2 * b.sp / b.active);
  let risk = perDay * Math.min(1, Math.max(s.gap, s.lvl3 > 1 ? 1 - 1 / s.lvl3 : 0)), lane = "", why = "", next = null, msg = null, min = 0;
  const topup = dl !== null ? t(`مساء الخير، محتاجين نشحن حساب الإعلانات عشان الحملات متقفش. الرصيد الحالي ${n(left)} ${c} وبنصرف حوالي ${n(pace)} في اليوم.`, `Hi, we need to top up the ad account so the campaigns don't stop. The current balance is ${n(left)} ${c} and we spend about ${n(pace)} a day.`) : null;

  if (!last || idle > 21) { lane = "leave"; why = note || (last ? t(`مفيش صرف من ${idle} يوم.`, `No spend for ${idle} days.`) : t("مفيش صرف مسجّل.", "No spend on record.")); risk = 0; }
  else if (dl !== null && dl <= 2) { lane = "now"; min = 5; risk = pace * fx; why = t(`فاضل ${n(left)} ${c} في حد الصرف، `, `${n(left)} ${c} left on the spending limit, `) + (dl < .5 ? t("يعني ساعات والإعلانات تقف.", "so the ads stop within hours.") : t(`يعني ${days(dl)}.`, `${days(dl)} of spend.`)); next = t("ابعت للعميل يشحن قبل أي تعديل.", "Ask the client to top up before any edit."); msg = topup; }
  else if (rejected) { lane = "now"; min = 10; risk = s.avg7 * fx; why = t(`مفيش إعلان شغال: Meta رفضت ${bad} في آخر 7 أيام، والكامبين لسه مفتوح.`, `No ad is running: Meta rejected ${bad} in the last 7 days, while the campaign is still on.`); next = t("افتح سبب الرفض، وعدّل الإعلان أو اطلب مراجعة.", "Open the rejection reason, then fix the ad or request a review."); }
  else if (slow && !(stopper === owner && hrs < 48 && !bad)) { lane = "now"; min = 10; risk = s.avg7 * fx; why = t(`الصرف وقف النهارده: ${n(tsp)} ${c} لحد ${T.hm}، والمتوسط ${n(s.avg7)} في اليوم.`, `Spend stalled today: ${n(tsp)} ${c} by ${T.hm}, against ${n(s.avg7)} a day.`); next = t("افتح الإعلانات وشوف فيها رفض أو مراجعة أو إيقاف.", "Open the ads and look for a rejection, a review or a pause.");
    if (bad) { why += t(` السبب الأقرب: ${bad} إعلانات اترفضت من Meta في آخر 7 أيام، والكامبين لسه باين Active.`, ` Likely cause: Meta rejected ${bad} ad${bad > 1 ? "s" : ""} in the last 7 days, while the campaign still shows Active.`); next = t("افتح سبب الرفض، وعدّل الإعلان أو اطلب مراجعة.", "Open the rejection reason, then fix the ad or request a review."); } }
  else if (live.status !== 1 && perDay > 0) { lane = "now"; min = 5; risk = perDay; why = t("الحساب عليه مشكلة دفع أو تقييد، ولسه كان بيصرف.", "The account has a payment problem or a restriction, and it was still spending."); next = t("كلّم العميل يسدد أو يغيّر الكارت قبل ما يتقفل.", "Ask the client to pay or change the card before it gets disabled."); msg = t("مساء الخير، فيه دفعة على حساب الإعلانات ما اتحصّلتش من الكارت. محتاجين نسددها عشان الحملات متقفش.", "Hi, a payment on the ad account did not go through on the card. We need to settle it so the campaigns don't stop."); }
  else if (left !== null && left <= 1) { lane = "now"; min = 5; risk = 0; why = t(`حد الصرف خلص، والحساب واقف بقاله ${idle} يوم.`, `The spending limit is used up, and nothing has run for ${idle} days.`); next = t("اسأل العميل: نشحن ونكمّل، ولا نقفل الحساب رسمي؟", "Ask the client: top up and continue, or close the account?"); msg = t(`مساء الخير، رصيد حساب الإعلانات خلص والحملات واقفة من ${idle} يوم. تحبوا نشحن ونكمّل ولا نأجل؟`, `Hi, the ad account balance has run out and the campaigns have been off for ${idle} days. Would you like to top up and continue, or hold for now?`); }
  else if ((live.ads === 0 || s.stop) && stopper === owner) { lane = "leave"; why = t(`متوقف بقرار مننا (${ed}).`, `Off, paused by our own decision (${ed}).`); risk = 0; }
  else if (live.ads === 0 || s.stop) { lane = "now"; min = 10; risk = s.avg7 * fx; why = live.ads === 0 ? t("مفيش ولا إعلان شغال", "No ad is running") : t(`الصرف نزل امبارح لـ ${n(s.y.sp)} ${c} والمتوسط ${n(s.avg7)}`, `Spend fell to ${n(s.y.sp)} ${c} yesterday, against ${n(s.avg7)} a day`); why += live.ads === 0 && stopper ? t(`، والإيقاف اتعمل من حساب ${stopper} يوم ${ed}.`, `. It was paused from ${stopper}'s login on ${ed}.`) : "."; next = t("اعرف السبب: إيقاف مقصود ولا غلطة؟", "Find out why: was the pause intended or a mistake?"); msg = t("مساء الخير، لقيت الحملات اتوقفت. ده مقصود من عندكم ولا نرجّعها؟", "Hi, I noticed the campaigns were paused. Was that intended, or should we turn them back on?"); }
  if (lane === "now" && perDay > 0 && s.lvl3 > 1.2 && cpr) why += t(` وكمان ${u} بـ ${n(cpr)} ${c}`, ` Also, cost per ${u} is ${n(cpr)} ${c}`) + (bar.metric === "cpr" ? t(` والهدف ${n(bar.value)}.`, ` against a target of ${n(bar.value)}.`) : t(` و ROAS ${roas3.toFixed(1)} والهدف ${n(bar.value)}.`, ` and ROAS is ${roas3.toFixed(1)} against a target of ${n(bar.value)}.`));

  if (!lane) {
    let extra = "", floorHit = false;
    if (store && store.orders) {
      extra = t(` المتجر: ${n(store.orders)} أوردر في 3 أيام، الأوردر بـ ${n(store.spend / store.orders)} ${c}.`, ` Store: ${n(store.orders)} orders in 3 days at ${n(store.spend / store.orders)} ${c} each.`);
      if (+acc.store_roas_floor && store.spend) { const f = +acc.store_roas_floor, r = store.sales / store.spend; s.fresh = 0; floorHit = r < f; risk = store.spend / 3 * fx * Math.max(0, 1 - r / f); extra = t(` ROAS المتجر ${r.toFixed(1)}، والحد الأدنى ${n(f)}.`, ` Store ROAS is ${r.toFixed(1)}, and the floor is ${n(f)}.`) + (note ? ` ${note}` : ""); }
    }
    const warn = dl !== null && dl <= 5 ? t(` وحد الصرف يكفّي ${days(dl)} بس.`, ` The spending limit covers only ${days(dl)}.`) : "", own = +acc.store_roas_floor && store; if (warn) msg = topup;
    let w2 = "";
    if (a.sp > 0 && !a.n) w2 = t("صرف من غير ولا نتيجة في آخر 3 أيام.", "Spend with no results in the last 3 days.");
    else if (s.fresh) w2 = t(`تكلفة ${u} زادت من ${n(was)} لـ ${n(cpr)} ${c} في آخر 3 أيام.`, `Cost per ${u} rose from ${n(was)} to ${n(cpr)} ${c} in the last 3 days.`);
    else if (bar && cpr && s.lvl3 > 1.2) w2 = bar.metric === "cpr" ? t(`${u} بـ ${n(cpr)} ${c} والهدف ${n(bar.value)}.`, `Cost per ${u} is ${n(cpr)} ${c} against a target of ${n(bar.value)}.`) : t(`${u} بـ ${n(cpr)} ${c}، و ROAS ${roas3.toFixed(1)} والهدف ${n(bar.value)}.`, `Cost per ${u} is ${n(cpr)} ${c}, and ROAS is ${roas3.toFixed(1)} against a target of ${n(bar.value)}.`);
    const isBad = own ? floorHit : s.fresh || (bar && cpr && s.lvl3 > 1.2) || (a.sp > 0 && !a.n && s.ratio >= 1.25);
    if (isBad && risk < 200) { lane = "leave"; why = w2 + t(" المبلغ صغير، يستنى المراجعة الأسبوعية.", " The amount is small, so it waits for the weekly review."); }
    else if (isBad && calmed) { lane = "wait"; min = 1; why = (own ? "" : w2) + extra + (calmed.what === "off" ? t(` وقفنا «${calmed.name}» يوم ${ed}.`, ` We paused “${calmed.name}” on ${ed}.`) : t(` قللنا «${calmed.name}» من ${n(calmed.from)} لـ ${n(calmed.to)} يوم ${ed}.`, ` We cut “${calmed.name}” from ${n(calmed.from)} to ${n(calmed.to)} on ${ed}.`)); next = t(`سيبه لحد ${fr}، وبعدها قارن قبل التقليل وبعده.`, `Leave it until ${fr}, then compare before and after the cut.`); }
    else if (isBad && cool && s.ratio < 2 && s.lvl3 < 3) { lane = "wait"; min = 1; why = (own ? "" : w2) + extra + t(` اتعدّل ${ed}.`, ` Edited on ${ed}.`); next = t(`متلمسوش قبل ${fr}، التعديل لسه بياخد وقته.`, `Leave it until ${fr}. The edit still needs time.`); }
    else if (s.fresh) { lane = "today"; min = 15; why = w2 + extra; next = step() || (s.ratio < 1.5 ? t("شوف أنهي كامبين رفع المتوسط، وقلّله بس.", "Find the campaign that raised the average, and cut only that one.") : s.ratio >= 3 && acc.kpi === "purchases" && a.n < 5 ? t("اختبر أوردر على الموقع والبيكسل الأول، وبعدها الإعلانات.", "Place a test order to check the site and pixel first, then the ads.") : t("ارجع لآخر تعديل في الميزانية أو الإعلانات، وقلّل الزيادة لحد ما التكلفة ترجع.", "Go back to the last budget or ad change, and trim the increase until cost recovers.")); }
    else if (isBad) { lane = "project"; min = 45; why = w2 + extra + t(" المشكلة قديمة مش جديدة.", " This is an old problem, not a new one."); next = step() || t("مش محتاج فتحة كل يوم. محتاج جلسة شغل واحدة: عرض أو كريتيف أو صفحة.", "No need to open it daily. It needs one work session: offer, creative or landing page."); }
    else if (s.up && acc.bar_source && acc.kpi === "purchases") { lane = cool ? "wait" : "scale"; min = cool ? 1 : 5; risk = 0; why = bar.metric === "roas" ? t(`ROAS ${roas3.toFixed(1)} في 3 أيام والهدف ${n(bar.value)}.`, `ROAS is ${roas3.toFixed(1)} over 3 days against a target of ${n(bar.value)}.`) : t(`${u} بـ ${n(cpr)} ${c} والهدف ${n(bar.value)}.`, `Cost per ${u} is ${n(cpr)} ${c} against a target of ${n(bar.value)}.`); next = cool ? t(`كويس، بس اتعدّل ${ed}. ينفع يتزوّد بعد ${fr}.`, `Doing well, but edited on ${ed}. You can raise it after ${fr}.`) : warn ? t("اشحن الأول، وبعدها زوّد 15–20%.", "Top up first, then raise it 15–20%.") : t("زوّد 15–20% خطوة واحدة.", "Raise it 15–20% in one step."); }
    else { lane = "leave"; why = a.sp ? t("ماشي في مستواه الطبيعي.", "Running at its normal level.") : t(`مفيش صرف من ${idle} يوم.`, `No spend for ${idle} days.`); risk = 0; }
    why += warn; if (bad) why += t(` وفيه ${bad} إعلانات مرفوضة من Meta.`, ` Meta rejected ${bad} ad${bad > 1 ? "s" : ""}.`);
    if (lane === "today" && tn >= 5 && tsp / tn <= .6 * cpr && tsp / tn <= 1.1 * was) next = t(`النهارده أحسن (${u} بـ ${n(tsp / tn)}). راجع آخر اليوم قبل ما تقلّل حاجة.`, `Today looks better (${n(tsp / tn)} per ${u}). Check again tonight before you cut anything.`);
  }
  return { lane, why: why.trim(), next_step: next, message: msg, minutes: min, risk: Math.round(risk), per_day: Math.round(perDay), chronic: Math.round(perDay * s.chronic), creative_age: age, free_at: cool && free ? free.toISOString() : null,
    facts: a.sp ? t(`صرف ${n(a.sp / 3)} ${c}/يوم`, `${n(a.sp / 3)} ${c}/day spend`) + (cpr ? t(`، ${u} بـ ${n(cpr)}`, `, ${n(cpr)} per ${u}`) + (was ? t(` (كان ${n(was)})`, ` (was ${n(was)})`) : "") : "") : t("مفيش صرف في آخر 3 أيام", "No spend in the last 3 days"),
    today: tsp ? t(`النهارده لحد ${T.hm}: صرف ${n(tsp)} ${c}، والنتايج ${Math.round(tn).toLocaleString("en-US")}`, `Today by ${T.hm}: ${n(tsp)} ${c} spend, ${Math.round(tn).toLocaleString("en-US")} result${Math.round(tn) === 1 ? "" : "s"}`) : "" };
}

/** How many accounts the performance rules would have raised on each of the last 39 full days. */
export function backtest(accounts, dailyBy, now) {
  const t = local(now).date, hits = [], first = [];
  for (let k = 39; k >= 1; k--) { let h = 0, f = 0; const e = addDays(t, -k); for (const acc of accounts) { const day = dailyBy[acc.id] || {}, bar = acc.bar_metric && +acc.bar_value ? { metric: acc.bar_metric, value: +acc.bar_value } : null, s = signal(day, e, acc.kpi, bar), p = signal(day, addDays(e, -1), acc.kpi, bar), x = !!(s.fresh || s.stop); h += x; f += x && !(p.fresh || p.stop); } hits.push(h); first.push(f); }
  const avg = (v) => +(v.reduce((x, y) => x + y, 0) / v.length).toFixed(1); return { hits, first, avg: avg(hits), fresh: avg(first), max: Math.max(...hits), days: hits.length, n: accounts.length };
}

/* Which campaign and which ad made the result worse. Rows are ads: {cid,camp,id,ad,goal,sp,im,ck,n,val}, a = last 3 full days, b = the 14 before.
   Extra cost = spend minus what its results were worth at the reference price, so the parts add up to the whole account.
   Campaigns that were never meant to bring this result (messages, engagement, page likes) are counted apart, not blamed. */
const GOAL = { purchases: /^(OFFSITE_CONVERSIONS|ONSITE_CONVERSIONS|RETURN_ON_AD_SPEND|VALUE|CONVERSIONS)$/, messages: /REPLIES|CONVERSATION/, engagement: /ENGAGEMENT/, likes: /LIKES/, clicks: /CLICKS|VISIT/, leads: /LEAD|CONVERSIONS/ };
export function cause(a, b, acc, on) {
  const k = acc.kpi, fits = (r) => GOAL[k].test(r.goal || ""), A = a.filter(fits), B = b.filter(fits), sum = (R) => R.reduce((o, r) => { for (const f of ["sp", "im", "ck", "n", "val"]) o[f] += r[f]; return o; }, { sp: 0, im: 0, ck: 0, n: 0, val: 0 });
  const t = sum(A), w = sum(B), all = a.reduce((x, r) => x + r.sp, 0), r2 = (x) => x == null ? null : +x.toFixed(x >= 100 ? 0 : 2); if (!t.sp) return null;
  const cur = t.n ? t.sp / t.n : null, was = w.n >= 5 ? w.sp / w.n : null, roas = acc.bar_metric === "roas", aov = t.n ? t.val / t.n : w.n ? w.val / w.n : 0, bar = +acc.bar_value ? (roas ? (aov ? aov / acc.bar_value : null) : +acc.bar_value) : null;
  const low = (n, exp) => exp >= 2 && n < .8 * exp && cdf(n, exp) < .1, worse = was && t.sp / was >= 2 && (!t.n || cur / was >= 1.2) && low(t.n, t.sp / was), mode = worse || !bar ? "was" : "bar", ref = mode === "was" ? was : bar;
  if (!ref) return null;
  const group = (R, key) => { const m = {}; for (const r of R) { const o = m[r[key]] ||= { ...r, sp: 0, n: 0, val: 0, ids: new Set() }; o.sp += r.sp; o.n += r.n; o.val += r.val; o.ids.add(r.id); } return m; };
  const cw = group(B, "cid"), aw = group(B, "id");
  // After a rise each campaign is measured against itself (some are dearer by nature); against a target all share the target.
  const base = (cid) => mode === "was" && cw[cid]?.n >= 5 ? cw[cid].sp / cw[cid].n : ref, extra = (o) => o.sp - (mode === "bar" && roas ? o.val / acc.bar_value : o.n * base(o.cid)), bad = (o) => o.e > 0 && low(o.n, o.sp / base(o.cid));
  const C = Object.values(group(A, "cid")).filter((o) => o.sp > 0).map((o) => ({ ...o, e: extra(o), hit: false, live: [...o.ids].some((i) => on.has(i)) })).sort((x, y) => y.e - x.e);
  const D = Object.values(group(A, "id")).filter((o) => o.sp > 0).map((o) => ({ ...o, e: extra(o), live: on.has(o.id), isNew: !aw[o.id] })).sort((x, y) => y.e - x.e);
  const net = t.sp - (mode === "bar" && roas ? t.val / acc.bar_value : t.n * ref), poor = net > .1 * t.sp, own = C.reduce((x, o) => x + o.e, 0);
  // One campaign or ad is the cause only when everything else is back near normal without it.
  const rest = (o) => { const R = C.reduce((x, c) => x + c.sp, 0) - o.sp, want = C.reduce((x, c) => x + (mode === "bar" && roas ? c.val / acc.bar_value : c.n * base(c.cid)), 0) - (o.sp - o.e); return R > 0 && want > 0 && R <= 1.2 * want; };
  let kind = "ok", badAds = D.filter(bad);
  if (poor) {
    const one = D[0], top = C[0]; kind = own < .4 * net ? "mix" : "spread";
    if (D.length > 1 && bad(one) && rest(one)) { kind = "ad"; badAds = [one, ...badAds.filter((o) => o !== one)]; }
    else if (C.length > 1 && bad(top) && rest(top)) { kind = "camp"; top.hit = true; }
  }
  let why = null;
  if (/purchases|messages|leads/.test(k) && worse && t.n && t.ck && w.ck && t.im && w.im) {
    const parts = [["cpm", w.sp / w.im * 1000, t.sp / t.im * 1000, 1], ["ctr", w.ck / w.im * 100, t.ck / t.im * 100, -1], ["cvr", w.n / w.ck * 100, t.n / t.ck * 100, -1]].map(([k2, f, g, s]) => ({ k: k2, from: r2(f), to: r2(g), z: s * Math.log(g / f) })), up = parts.reduce((x, p) => x + Math.max(0, p.z), 0), m = parts.sort((x, y) => y.z - x.z)[0];
    if (m.z > .1 && m.z >= .5 * up) why = { k: m.k, from: m.from, to: m.to };
  }
  const cut = (x) => String(x || "").slice(0, 90), row = (o) => ({ id: o.id, ad: cut(o.ad), camp: cut(o.camp), sp: r2(o.sp), n: r2(o.n), x: o.n ? r2(o.sp / o.n) : null, m: r2(o.sp / base(o.cid)), s: r2(o.sp / t.sp), on: o.live, ...(o.isNew && { isNew: true }) });
  return { kind, mode, ref: r2(ref), cur: r2(cur), was: r2(was), off: all > t.sp * 1.02 ? r2((all - t.sp) / all) : 0, why,
    camps: C.slice(0, 6).map((o) => ({ id: o.cid, camp: cut(o.camp), d: r2(o.sp / 3), n: r2(o.n), x: o.n ? r2(o.sp / o.n) : null, w: cw[o.cid]?.n >= 3 ? r2(cw[o.cid].sp / cw[o.cid].n) : null, hit: o.hit, on: o.live })), more: Math.max(0, C.length - 6),
    bad: poor ? badAds.slice(0, 3).map(row) : badAds.filter((o) => o.live).slice(0, 2).map(row), best: D.filter((o) => o.live && o.e < 0 && o.n >= 3).sort((x, y) => x.e - y.e).slice(0, 3).map(row) };
}

/** What the owner did in this account in the last 7 full days, for the weekly client message. */
export function week(live, owner, now) {
  const T = local(now).date, from = addDays(T, -7), mine = live.events.filter((e) => e[2] === owner && local(new Date(e[0].replace(/\+0000$/, "Z"))).date >= from), n = (re) => mine.filter((e) => re.test(e[1])).length, left = live.cap ? live.cap - live.spent : null, pace = live.full3 / 3;
  return { ads: n(/^create_ad$/), budget: n(/budget$/), audience: n(/target_spec/), camps: n(/^create_campaign_group$/), part: live.events.length >= 200 && local(new Date(live.events.at(-1)[0].replace(/\+0000$/, "Z"))).date > from, days: left !== null && pace > 0 && left / pace <= 5 ? +(left / pace).toFixed(1) : null, left: left === null ? null : Math.max(0, Math.round(left)), currency: live.currency };
}
