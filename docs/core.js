// Data and numbers. Nothing here draws. The sync functions fill the tables; this file reads them and adds them up per brand.
export const sb = window.supabase.createClient(CFG.url, CFG.key), $ = (i) => document.getElementById(i);
export const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"), N = (x) => Math.round(x).toLocaleString("en-US"), F = (x) => Math.abs(x) >= 100 ? N(x) : String(+(+x).toFixed(Math.abs(x) >= 1 ? 1 : 2));
const keep = (k, d) => { try { return localStorage.getItem(k) || d; } catch { return d; } }; export const store = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
export const S = { lang: keep("radar-lang", "ar") === "en" ? "en" : "ar", uid: null, ready: false, acc: {}, state: {}, daily: [], traffic: [], sdays: [], shops: [], edits: {}, notes: [], plans: {}, tasks: [], sent: {}, letters: {}, done: new Set(), me: null, names: [], owner: null, team: keep("radar-space", "all"), cur: keep("scale-cur", "all"), range: "7d", from: "", to: "", brand: null, sort: "spend", open: new Set(), wide: keep("scale-wide", "") === "1", shut: false, alerts: false, note: null, tests: [], creatives: [], test: null, closing: null, editing: null, sure: null, mlang: null, detail: {}, drafts: {} };
export const t = (ar, en) => S.lang === "en" ? en : ar, ro = () => !!S.me?.view_team, canPlan = () => !ro() || S.me.see_plans;
export const cairo = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d), plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10), must = ({ data, error }) => { if (error) throw error; return data; };
export const dpart = (iso, o) => new Date(iso + "T12:00:00Z").toLocaleDateString("en-GB", { timeZone: "UTC", ...o }), dshort = (iso) => t(`${+iso.slice(8)}/${+iso.slice(5, 7)}`, dpart(iso, { day: "numeric", month: "short" })), dm = (iso) => t(`${["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"][new Date(iso + "T12:00:00Z").getUTCDay()]} ${dshort(iso)}`, dpart(iso, { weekday: "short", day: "numeric", month: "short" }));
export const when = (d) => new Date(d).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "numeric", month: t("numeric", "short"), hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).replace(",", "");
const CU = { EGP: "جنيه", AED: "درهم", QAR: "ريال قطري", SAR: "ريال سعودي", USD: "دولار" }; export const FX = { EGP: 1, AED: 13, QAR: 13, SAR: 12.7, USD: 48 }, curName = (k) => t(CU[k], null) || k;
const KPI = { purchases: ["الأوردر", "order"], messages: ["المحادثة", "conversation"], engagement: ["التفاعل", "engagement"], likes: ["اللايك", "like"], clicks: ["الكليك", "click"], leads: ["الـ lead", "lead"] }, MANY = { purchases: ["الأوردرات", "Orders"], messages: ["المحادثات", "Conversations"], engagement: ["التفاعل", "Engagements"], likes: ["لايكات الصفحة", "Page likes"], clicks: ["الكليكات", "Clicks"], leads: ["الـ leads", "Leads"] };
export const unit = (k) => t(...KPI[k]), many = (k) => t(...MANY[k]);

/* loading */
async function pages(table, cols, key, from) { // one answer holds 1,000 rows at most
  let out = []; for (let i = 0; ; i += 3000) { const R = await Promise.all([0, 1000, 2000].map((o) => sb.from(table).select(cols).gte("date", from).order(key).order("date").range(i + o, i + o + 999))), rows = R.flatMap(must); out = out.concat(rows); if (rows.length < 3000) return out; }
}
const byId = (l, k = "id") => Object.fromEntries(l.map((x) => [x[k], x])), weekKey = () => plus(cairo(), -new Date(cairo() + "T12:00:00Z").getUTCDay());
export async function load() {
  const from = plus(cairo(), -62), q = (x) => sb.from(x).select("*");
  const [a, s, w, set, d, tr, sd, sh, ed, no, dn, pl, ta, up, te, cr] = await Promise.all([q("radar_accounts").eq("enabled", true), q("radar_state"), sb.from("radar_members").select("view_team,see_plans").maybeSingle(), q("radar_settings").in("key", ["teams", "owner_name"]), pages("radar_daily", "*", "account_id", from), pages("scale_traffic", "*", "account_id", from), pages("radar_store_daily", "*", "store", from), q("radar_stores").eq("enabled", true), q("scale_edits"), q("scale_notes").order("created_at", { ascending: false }).limit(1000), sb.from("radar_done").select("account_id").eq("day", cairo()), q("radar_plans"), q("radar_tasks").order("created_at"), q("radar_updates").eq("week", weekKey()), q("scale_tests").order("created_at"), q("scale_creatives")]);
  const st = byId(must(set), "key"); Object.assign(S, { me: must(w), names: st.teams?.value || [], owner: st.owner_name?.value || null, acc: byId(must(a)), state: byId(must(s), "account_id"), daily: d, traffic: tr, sdays: sd, shops: must(sh), edits: Object.fromEntries(must(ed).map((x) => [x.account_id, x.edits])), notes: must(no), done: new Set(must(dn).map((x) => x.account_id)), plans: byId(must(pl), "account_id"), tasks: must(ta), sent: byId(must(up), "client"), tests: must(te), creatives: must(cr), ready: true });
}
export { weekKey };

/* brands: accounts that sell for the same store in the same market are one brand */
export const teamOf = () => { const on = new Set(Object.values(S.acc).map((a) => a.team)); return [...new Set([...S.names.map((x) => x[0]), ...on])].filter((k) => k && on.has(k)); }, team = (k) => t(S.names.find((x) => x[0] === k)?.[1] || k, k);
const base = (n) => n.replace(/\s*\(.*\)\s*$/, "").replace(/\s+-\s+.*$/, "").trim();
export function brands(every) {
  const G = {}, A = Object.values(S.acc).filter((a) => S.state[a.id]).sort((x, y) => x.sort - y.sort), meta = A.filter((a) => a.platform === "meta");
  for (const a of meta) (G[a.store || a.id] ||= { key: a.store || a.id, A: [], M: [] }).A.push(a);
  for (const a of A.filter((x) => x.platform !== "meta")) { const m = meta.find((x) => base(x.name) === base(a.name)); (G[m ? m.store || m.id : a.id] ||= { key: a.id, A: [], M: [] }).M.push(a); }
  return Object.values(G).map((g) => {
    const first = g.A[0] || g.M[0], R = [...g.A, ...g.M].map((a) => ({ a, ...S.state[a.id], ...(S.lang === "en" && S.state[a.id].en) })), shop = S.shops.find((s) => s.id === g.key && s.updated_at) || null;
    const b = { ...g, name: g.A.length > 1 ? base(first.name) : first.name, team: first.team, kpi: first.kpi, cur: g.A.map((a) => S.state[a.id].week?.currency).find(Boolean) || shop?.currency || null, R, shop, ids: g.A.map((a) => a.id), cpaGoal: num(first.target_cpa), roasGoal: num(first.be_roas), lpvMin: num(first.lpv_min) ?? 70, over: num(first.cpa_over) ?? 20 };
    b.m3 = metrics(b, plus(cairo(), -3), plus(cairo(), -1)); b.alerts = alertsOf(b); b.status = statusOf(b); return b;
  }).filter((b) => every || ((S.team === "all" || b.team === S.team) && (S.cur === "all" || b.cur === S.cur))).sort((x, y) => RANK[x.status] - RANK[y.status] || y.m3.sp * (FX[y.cur] || 1) - x.m3.sp * (FX[x.cur] || 1));
}
const num = (x) => x === null || x === undefined || x === "" ? null : +x, div = (a, b) => b > 0 && a ? a / b : null;
export function metrics(b, from, to) {
  const o = { sp: 0, n: 0, val: 0, ck: 0, im: 0, lp: 0, orders: 0, rev: 0, ses: 0, buy: 0 }, inn = (x) => x.date >= from && x.date <= to, my = new Set(b.ids);
  for (const d of S.daily) if (my.has(d.account_id) && inn(d)) { o.sp += +d.spend; o.n += +d[b.kpi] || 0; o.val += +d.value || 0; o.ck += +d.clicks || 0; }
  for (const d of S.traffic) if (my.has(d.account_id) && inn(d)) { o.im += +d.impressions; o.lp += +d.lpv; }
  if (b.shop) for (const d of S.sdays) if (d.store === b.shop.id && inn(d)) { o.orders += +d.orders; o.rev += +d.gross - +d.discounts; o.ses += +d.sessions; o.buy += +d.completed; }
  if (!b.shop) { o.orders = o.n; o.rev = o.val; }
  return { ...o, mer: div(o.rev, o.sp), cpa: div(o.sp, o.orders), cpm: div(o.sp * 1000, o.im), ctr: o.im ? o.ck / o.im * 100 : null, cpc: div(o.sp, o.ck), lpr: o.lp && o.ck ? o.lp / o.ck * 100 : null, cvr: b.shop ? (o.ses ? o.buy / o.ses * 100 : null) : o.lp && b.kpi === "purchases" ? o.n / o.lp * 100 : null, aov: div(o.rev, o.orders) };
}
/* green, yellow, red against the brand's own reference values */
export function health(b, k, v) {
  if (v === null || v === undefined) return ""; const lim = 1 + b.over / 100;
  if (k === "cpa" && b.cpaGoal) return v <= b.cpaGoal ? "good" : v <= b.cpaGoal * lim ? "warn" : "bad";
  if (k === "mer" && b.roasGoal) return v >= b.roasGoal ? "good" : v >= b.roasGoal * .85 ? "warn" : "bad";
  if (k === "lpr" && b.kpi === "purchases") return v >= b.lpvMin + 5 ? "good" : v >= b.lpvMin ? "warn" : "bad"; return "";
}
export function alertsOf(b) {
  const L = [], m = b.m3, big = m.sp / 3 * (FX[b.cur] || 1) >= 200, cool = b.R.some((r) => r.lane === "wait"), c = curName(b.cur), main = b.R[0];
  for (const r of b.R) if (r.lane === "now" || r.lane === "today") L.push({ id: r.a.id, r, risk: +r.risk, sev: r.lane === "now" ? 2 : 1, step: r.next_step || r.why, why: r.why, acc: b.A.length > 1 ? r.a.name : "" });
  if (!L.length && big && b.kpi === "purchases") {
    const step = b.R.find((r) => r.lane === "wait" || r.lane === "project")?.next_step || t("افتح التشخيص وشوف أنهي مرحلة نزلت.", "Open the diagnosis and find the stage that dropped.");
    if (health(b, "cpa", m.cpa) === "bad") L.push({ id: main.a.id, r: main, risk: m.sp / 3 * (1 - b.cpaGoal / m.cpa) * (FX[b.cur] || 1), sev: 1, step, why: t(`الأوردر بـ ${F(m.cpa)} ${c} في آخر 3 أيام، والهدف ${F(b.cpaGoal)}.`, `${F(m.cpa)} ${c} per order in the last 3 days, against a target of ${F(b.cpaGoal)}.`) });
    else if (health(b, "mer", m.mer) === "bad") L.push({ id: main.a.id, r: main, risk: m.sp / 3 * (1 - m.mer / b.roasGoal) * (FX[b.cur] || 1), sev: 1, step, why: t(`${b.shop ? "MER" : "ROAS"} ${F(m.mer)} في آخر 3 أيام، والحد ${F(b.roasGoal)}.`, `${b.shop ? "MER" : "ROAS"} is ${F(m.mer)} over the last 3 days, against a limit of ${F(b.roasGoal)}.`) });
    else if (m.ck >= 100 && m.lpr !== null && m.lpr < b.lpvMin) L.push({ id: main.a.id, r: main, risk: 0, sev: 1, step: t("افتح الصفحة من موبايل وشوف سرعة تحميلها.", "Open the page on a phone and check how fast it loads."), why: t(`${Math.round(m.lpr)}% بس من الكليكات بتوصل للصفحة، والحد ${b.lpvMin}%.`, `Only ${Math.round(m.lpr)}% of clicks reach the page, against a limit of ${b.lpvMin}%.`) });
  }
  if (cool) for (const x of L) if (x.sev === 1 && x.r.lane !== "today") x.sev = 0; // over target, but an edit is still settling
  return L.sort((x, y) => y.sev - x.sev || y.risk - x.risk);
}
const RANK = { alert: 0, scaling: 1, testing: 2, keep: 3, off: 4, blind: 5 };
export const STATUS = { alert: "Alert", scaling: "Scaling", testing: "Testing", keep: "Maintaining", off: "Off", blind: "Not connected" };
function statusOf(b) {
  if (!b.A.length) return "blind"; if (b.alerts.length) return "alert"; const now = cairo(); if (!b.m3.sp && !metrics(b, now, now).sp) return "off";
  const p = metrics(b, plus(now, -10), plus(now, -4)), week = Date.now() - 7 * 864e5; if (b.R.some((r) => r.lane === "scale") || (p.sp && b.m3.sp / 3 > 1.2 * p.sp / 7 && health(b, "cpa", b.m3.cpa) !== "bad" && health(b, "mer", b.m3.mer) !== "bad" && !b.R.some((r) => r.lane === "wait"))) return "scaling";
  return b.ids.some((i) => (S.edits[i] || []).some((e) => e.what === "new" && e.level !== "ad" && Date.parse(e.at) > week)) ? "testing" : "keep";
}
/* the chosen period and the same length before it */
export function period() {
  const d = cairo(), y = plus(d, -1), [from, to] = S.range === "today" ? [d, d] : S.range === "yday" ? [y, y] : S.range === "30d" ? [plus(d, -30), y] : S.range === "custom" && S.from ? [S.from, S.to] : [plus(d, -7), y], n = Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1;
  return { from, to, n, pf: plus(from, -n), pt: plus(from, -1), part: to === d };
}
export const both = (b) => { const p = period(); return [metrics(b, p.from, p.to), metrics(b, p.pf, p.pt), p]; };

/* campaigns, ad sets and ads: read live when a brand is opened */
const GOAL = { purchases: /^(OFFSITE_CONVERSIONS|ONSITE_CONVERSIONS|RETURN_ON_AD_SPEND|VALUE|CONVERSIONS)$/, messages: /REPLIES|CONVERSATION/, engagement: /ENGAGEMENT/, likes: /LIKES/, clicks: /CLICKS|VISIT/, leads: /LEAD|CONVERSIONS/ };
export const dkey = (b) => { const p = period(); return [b.key, p.from, p.to].join("|"); };
export async function loadDetail(b) { const k = dkey(b), p = period(); if (S.detail[k]) return; S.detail[k] = { busy: true }; try { const { data, error } = await sb.functions.invoke("scale-detail", { body: { ids: b.ids, since: p.from, until: p.to } }); if (error) throw error; S.detail[k] = { L: data.accounts, at: Date.now() }; } catch (e) { S.detail[k] = { error: e?.message || String(e) }; } }
const KEYS = ["sp", "im", "ck", "lp", "n", "val", "pl", "v3", "tp"], zero = () => Object.fromEntries(KEYS.map((k) => [k, 0])), addTo = (o, r) => { for (const k of KEYS) o[k] += r[k] || 0; }, calc = (o) => ({ cpa: div(o.sp, o.n), roas: div(o.val, o.sp), ctr: o.im ? o.ck / o.im * 100 : null, lpr: o.lp && o.ck ? o.lp / o.ck * 100 : null });
export function tree(b) {
  const D = S.detail[dkey(b)]; if (!D?.L) return []; const today = cairo(), out = [];
  for (const d of D.L.filter((x) => x.cur)) {
    const C = {}, log = d.edits || S.edits[d.id] || [], P = { camp: {}, set: {}, ad: {} }; for (const r of d.prev) for (const k in P) addTo(P[k][r[k]] ||= zero(), r);
    const mk = (id, level, name, on, extra) => ({ id, acc: d.id, level, name, on, kids: {}, ...zero(), ...extra });
    for (const r of d.cur) {
      const c = C[r.camp] ||= mk(r.camp, "camp", r.names[0], !!d.camps[r.camp], d.camps[r.camp]), s = c.kids[r.set] ||= mk(r.set, "set", r.names[1], !!(d.camps[r.camp] && d.sets[r.set]), d.sets[r.set]), st = d.ads[r.ad];
      const a = s.kids[r.ad] = mk(r.ad, "ad", r.names[2], !!(d.camps[r.camp] && d.sets[r.set] && st?.[0] === "ACTIVE"), { bad: /DISAPPROVED|ISSUES/.test(st?.[0] || ""), age: st?.[1] ? Math.round((Date.parse(today) - Date.parse(st[1])) / 864e5) : null, fr: r.fr, ckey: st?.[2] || "" }); for (const x of [c, s, a]) { addTo(x, r); x.fit ||= GOAL[b.kpi].test(r.goal || ""); }
    }
    const fin = (x) => { Object.assign(x, calc(x), { p: P[x.level][x.id] ? { ...P[x.level][x.id], ...calc(P[x.level][x.id]) } : null }); x.kids = Object.values(x.kids).map(fin); const ids = new Set([x.id, ...x.kids.flatMap((k) => [k.id, ...k.kids.map((z) => z.id)])]); x.edit = log.find((e) => ids.has(e.id)) || null; x.big = log.find((e) => ids.has(e.id) && e.what !== "off" && !(e.what === "budget" && Math.abs(e.to / e.from - 1) < .1)) || null; return x; };
    out.push(...Object.values(C).map(fin));
  }
  const fits = out.filter((x) => x.fit), avg = div(fits.reduce((s, x) => s + x.sp, 0), fits.reduce((s, x) => s + x.n, 0)), ref = b.cpaGoal || avg, order = (L) => L.sort((x, y) => S.sort === "cpa" ? score(y) - score(x) : y.sp - x.sp), score = (x) => x.fit ? (x.cpa ?? x.sp * 1e6) : -1;
  for (const c of order(out)) for (const s of order(c.kids)) for (const a of order(s.kids)) a.tag = tagOf(a, ref); return out;
}
/* two target costs of spend is the least that says anything about an ad */
function tagOf(a, ref) {
  if (!a.on || !a.fit || !ref) return ""; const p = a.p, worn = p && p.sp >= 2 * ref && p.ctr && a.ctr !== null && a.ctr <= .75 * p.ctr && a.sp >= ref && (!a.n || !p.cpa || a.cpa >= 1.2 * p.cpa);
  if (worn) return "fatigue"; if (a.n >= 3 && a.cpa <= ref) return "winning"; if (a.sp < 2 * ref || (a.age !== null && a.age <= 3)) return "testing"; return !a.n || a.cpa > 1.3 * ref ? "weak" : "";
}
export const TAG = { winning: "Winning", fatigue: "Fatigue", testing: "Testing", weak: "Weak" };

/* weekly client message */
export function letter(b, l) {
  const T = (ar, en) => l === "en" ? en : ar, c = T(CU[b.cur]?.split(" ")[0], null) || b.cur, day = (iso) => l === "en" ? dpart(iso, { day: "numeric", month: "short" }) : `${+iso.slice(8)}/${+iso.slice(5, 7)}`, now = cairo(), w = metrics(b, plus(now, -7), plus(now, -1)), p = metrics(b, plus(now, -14), plus(now, -8)), k = b.kpi;
  const vs = (x, y) => { if (!y) return ""; const d = Math.round((x / y - 1) * 100); return Math.abs(d) < 3 ? T(" (زي الأسبوع اللي قبله)", " (same as the week before)") : T(` (${d > 0 ? "أعلى" : "أقل"} ${Math.abs(d)}% من الأسبوع اللي قبله)`, ` (${d > 0 ? "up" : "down"} ${Math.abs(d)}% on the week before)`); };
  const L = [T("مساء الخير،", "Hello,"), T(`ملخص آخر 7 أيام، من ${day(plus(now, -7))} لـ ${day(plus(now, -1))}:`, `Here is the summary of the last 7 days, ${day(plus(now, -7))} to ${day(plus(now, -1))}:`), "", `${T("صرف إعلانات Meta", "Meta ad spend")}: ${N(w.sp)} ${c}${vs(w.sp, p.sp)}`];
  L.push(`${b.shop ? T("أوردرات المتجر", "Store orders") : k === "purchases" ? T("الأوردرات حسب Meta", "Orders reported by Meta") : T(...MANY[k])}: ${N(w.orders)}${p.orders >= 5 ? vs(w.orders, p.orders) : ""}`);
  if (w.cpa) L.push(`${T(`تكلفة ${KPI[k][0]}`, `Cost per ${KPI[k][1]}`)}: ${F(w.cpa)} ${c}${p.orders >= 5 && p.cpa ? T(` (كانت ${F(p.cpa)})`, ` (was ${F(p.cpa)})`) : ""}`);
  if (b.shop) L.push(`${T("مبيعات المتجر قبل المرتجع", "Store sales before returns")}: ${N(w.rev)} ${c}${vs(w.rev, p.rev)}`);
  const W = b.A.map((a) => S.state[a.id].week).filter(Boolean), tot = (x) => W.reduce((s, o) => s + (o[x] || 0), 0), ads = tot("ads"), part = W.some((o) => o.part), mine = S.tasks.filter((x) => b.ids.includes(x.account_id));
  const did = mine.filter((x) => x.done_at && cairo(new Date(x.done_at)) >= plus(now, -7)).map((x) => x.title);
  if (tot("camps")) did.push(T("بدأنا حملة جديدة", "Started a new campaign")); if (ads) did.push(part || ads === 1 ? T("ضفنا إعلانات جديدة", "Added new ads") : T(`ضفنا ${ads} ${ads > 10 || ads === 2 ? "إعلان جديد" : "إعلانات جديدة"}`, `Added ${ads} new ads`)); if (tot("audience")) did.push(T("عدّلنا الجمهور المستهدف", "Adjusted the audience")); if (tot("budget")) did.push(T("عدّلنا توزيع الميزانية حسب النتايج", "Adjusted the budget split based on results"));
  if (did.length) L.push("", T("اللي اتعمل:", "What we did:"), ...did.map((y) => "- " + y));
  const next = mine.filter((x) => !x.done_at).sort(byDue).slice(0, 4); if (next.length) L.push("", T("الخطوات الجاية:", "What comes next:"), ...next.map((x) => `- ${x.title}${x.due && x.due >= now ? ` (${day(x.due)})` : ""}`));
  const dry = W.find((o) => o.days !== null && o.days !== undefined); if (dry) L.push("", T("محتاجين منكم:", "What we need from you:"), "- " + T(`نشحن حساب الإعلانات، المتبقي ${N(dry.left)} ${c}`, `A top-up of the ad account, ${N(dry.left)} ${c} is left`));
  return L.join("\n");
}
export const byDue = (a, b) => (a.due || "9999").localeCompare(b.due || "9999") || a.created_at.localeCompare(b.created_at);
