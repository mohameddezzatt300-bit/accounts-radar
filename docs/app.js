{
const sb = window.supabase.createClient(CFG.url, CFG.key), $ = (i) => document.getElementById(i);
const E = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";"), N = (x) => Math.round(x).toLocaleString("en-US");
const L = { now: ["حالًا", "الإعلانات واقفة أو هتقف. أغلبها رسالة للعميل."], today: ["النهارده", "مشكلة جديدة، مترتبة بالفلوس."], wait: ["استنى", "اتعدّل قريب. متفتحوش."], scale: ["كبّر", "فوق الهدف ومستقر."], project: ["مشروع الأسبوع", "مشكلة قديمة، محتاجة جلسة شغل واحدة."], blind: ["مش شايفه", "حسابات بتاعتك من غير ربط. افتحها بإيدك."], leave: ["سيبه", "مش محتاجك النهارده."] }, ORDER = Object.keys(L);
const DN = ["الأحد", "الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت"];
let acc = {}, state = {}, done = new Set(), bt = null, chan = null, uid = null, changed = new Set(), editing = null, timer = 0, stimer = 0, shops = [], sdays = [], sspend = {};
const cairo = (d = new Date()) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d), must = ({ data, error }) => { if (error) throw error; return data; };
const dm = (iso) => { const d = new Date(iso + "T12:00:00Z"); return `${DN[d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`; }, plus = (iso, n) => new Date(Date.parse(iso + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);

async function load() {
  const day = cairo(), [a, s, d, m] = await Promise.all([sb.from("radar_accounts").select("*").eq("enabled", true), sb.from("radar_state").select("*"), sb.from("radar_done").select("account_id").eq("day", day), sb.from("radar_settings").select("value").eq("key", "backtest").maybeSingle()]);
  acc = Object.fromEntries(must(a).map((x) => [x.id, x])); state = Object.fromEntries(must(s).map((x) => [x.account_id, x])); done = new Set(must(d).map((x) => x.account_id)); bt = must(m)?.value || null; draw(); loadShops().catch(fail);
}
async function loadShops() {
  const t = cairo(), from = plus(t, -14), linked = Object.values(acc).filter((a) => a.store && a.platform === "meta"), [s, d, m] = await Promise.all([sb.from("radar_stores").select("*").eq("enabled", true), sb.from("radar_store_daily").select("*").gte("date", from),
    sb.from("radar_daily").select("account_id,date,spend").in("account_id", linked.map((a) => a.id)).gte("date", from)]);
  shops = must(s); sdays = must(d); sspend = {}; for (const x of must(m)) if (x.date >= plus(t, -7) && x.date < t) { const k = acc[x.account_id]?.store; sspend[k] = (sspend[k] || 0) + +x.spend; } drawShops();
}
const CU = { EGP: "جنيه", AED: "درهم", QAR: "ريال", SAR: "ريال" };
function drawShops() {
  const t = cairo(), sum = (id, a, b) => sdays.filter((x) => x.store === id && x.date >= a && x.date < b).reduce((o, x) => { for (const k of ["orders", "gross", "discounts", "returns", "sessions", "completed"]) o[k] += +x[k] || 0; return o; }, { orders: 0, gross: 0, discounts: 0, returns: 0, sessions: 0, completed: 0 });
  const R = shops.map((s) => { const n = sum(s.id, t, plus(t, 1)), w = sum(s.id, plus(t, -7), t), p = sum(s.id, plus(t, -14), plus(t, -7)), net = (o) => o.gross - o.discounts; return { s, n, w, p, net, sp: sspend[s.id] || 0 }; }).sort((x, y) => y.w.orders - x.w.orders);
  const dl = (a, b) => { if (!b) return ""; const d = Math.round((a / b - 1) * 100); return `<small class="${d > 4 ? "up" : d < -4 ? "down" : ""}"><bdi dir="ltr">${d > 0 ? "+" : ""}${d}%</bdi> عن الأسبوع اللي قبله</small>`; }, cell = (l, v, x) => `<div><small>${l}</small><b>${v}</b>${x || ""}</div>`, cv = (o) => o.sessions ? o.completed / o.sessions * 100 : 0;
  $("shopsec").hidden = !R.length;
  $("shops").innerHTML = R.map(({ s, n, w, p, net, sp }) => { const c = CU[s.currency] || s.currency; if (!s.updated_at) return `<div class="shop"><h3 class="n"><bdi>${E(s.name)}</bdi></h3><p class="err">لسه ما اتسحبش${s.error ? ": مفتاح المتجر مش على Supabase أو مش شغال" : ""}.</p></div>`;
    return `<div class="shop"><div class="n"><h3><bdi>${E(s.name)}</bdi></h3><small>${c}</small></div>${cell("النهارده", `${N(n.orders)} أوردر`, `<small>${N(net(n))} ${c}</small>`)}${cell("أوردرات 7 أيام", N(w.orders), dl(w.orders, p.orders))}${cell("مبيعات 7 أيام", N(net(w)), dl(net(w), net(p)))}${cell("مرتجع وإلغاء", N(w.returns), net(w) ? `<small>${Math.round(w.returns / net(w) * 100)}% من المبيعات</small>` : "")}${cell("معدل الشراء", cv(w).toFixed(1) + "%", `<small>كان ${cv(p).toFixed(1)}%، من ${N(w.sessions)} زيارة</small>`)}${cell("ROAS قبل المرتجع", sp ? (net(w) / sp).toFixed(1) : "مفيش صرف", sp && w.orders ? `<small>صرف Meta ${N(sp)}، الأوردر بـ ${N(sp / w.orders)}</small>` : "")}${s.error ? `<p class="err">آخر سحب من Shopify فشل، والأرقام من قبله.</p>` : ""}</div>`; }).join("");
}
const rows = () => Object.values(state).filter((r) => acc[r.account_id] && L[r.lane]).map((r) => ({ ...r, id: r.account_id, name: acc[r.account_id].name, team: acc[r.account_id].team, a: acc[r.account_id] })).sort((x, y) => ORDER.indexOf(x.lane) - ORDER.indexOf(y.lane) || y.risk - x.risk || y.per_day - x.per_day);

function card(r, k) {
  const bar = r.a.bar_value ? `${r.a.bar_metric === "roas" ? "ROAS" : "تكلفة النتيجة"} ${+r.a.bar_value}` : "مستواه المعتاد";
  return `<div class="row${done.has(r.id) ? " done" : ""}${changed.has(r.id) ? " flash" : ""}" id="a${E(r.id)}"><label><input type="checkbox" id="c${E(r.id)}" data-i="${E(r.id)}" aria-label="خلصت ${E(r.name)}"${done.has(r.id) ? " checked" : ""}></label><div><b><bdi>${E(r.name)}</bdi></b> <small>${E(r.team)}</small><p>${E(r.why)}</p>${r.next_step ? `<p class="do">${E(r.next_step)}</p>` : ""}${k === "leave" ? "" : `<small>${E(r.facts)}${r.today ? "<br>" + E(r.today) : ""}</small>`}${r.error ? `<p class="err">آخر سحب فشل، والأرقام دي من ${E(new Date(r.updated_at).toLocaleString("en-GB", { timeZone: "Africa/Cairo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }))}.</p>` : ""}<div>${r.message ? `<button type="button" data-m="${E(r.id)}">انسخ رسالة العميل</button> ` : ""}${r.a.platform === "meta" ? `<button type="button" class="link" data-e="${E(r.id)}">الهدف: ${E(bar)}</button>` : ""}</div>${editing === r.id ? `<form class="edit" data-f="${E(r.id)}"><label>نوع الهدف<select id="em_${E(r.id)}"><option value="cpr"${r.a.bar_metric !== "roas" ? " selected" : ""}>تكلفة النتيجة، أقصى رقم</option><option value="roas"${r.a.bar_metric === "roas" ? " selected" : ""}>ROAS، أقل رقم</option></select></label><label>الرقم (سيبه فاضي لمستواه المعتاد)<input id="ev_${E(r.id)}" type="number" inputmode="decimal" min="0" step="any" value="${r.a.bar_value ?? ""}"></label><button>احفظ</button></form>` : ""}</div><div class="m">${r.risk && k !== "leave" ? `<b>${N(r.risk)}</b><small>جنيه/يوم في خطر</small>` : ""}</div></div>`;
}
function draw() {
  const R = rows(), nw = R.filter((r) => r.lane === "now").length, td = R.filter((r) => r.lane === "today").length, bl = R.filter((r) => r.lane === "blind").length, n = nw + td;
  if (!R.length) { $("t").textContent = "لسه مفيش أرقام"; $("s").textContent = "دوس «حدّث دلوقتي» لأول سحب. بياخد حوالي دقيقة أول مرة."; $("map").innerHTML = $("lanes").innerHTML = ""; return; }
  $("t").textContent = n ? `النهارده ${n} ${n > 10 ? "أكونت" : "أكونتات"} محتاجينك من ${R.length}` : "مفيش أكونت محتاجك دلوقتي";
  $("s").textContent = `${dm(cairo())}. ${nw} منهم إعلاناتهم واقفة أو هتقف، و${td} عندهم مشكلة جديدة.` + (bl ? ` وفيه ${bl} حسابات مش متوصلة، بص عليها بإيدك.` : "");
  $("map").innerHTML = R.map((r) => `<a class="${r.lane}${done.has(r.id) ? " done" : ""}" href="#a${E(r.id)}"><bdi>${E(r.name)}</bdi><span>${L[r.lane][0]}</span></a>`).join("");
  const draft = editing && $("ev_" + editing) ? [$("em_" + editing).value, $("ev_" + editing).value] : null, focus = document.activeElement?.id;
  $("lanes").innerHTML = ORDER.map((k) => { const G = R.filter((r) => r.lane === k); return G.length ? `<section class="lane ${k}"><div><h3>${L[k][0]} (${G.length})</h3><p>${L[k][1]}</p></div>${G.map((r) => card(r, k)).join("")}</section>` : ""; }).join("");
  if (draft && $("ev_" + editing)) { $("em_" + editing).value = draft[0]; $("ev_" + editing).value = draft[1]; } if (focus) $(focus)?.focus({ preventScroll: true });
  changed.clear(); week(R); tick();
  if (bt) {
    $("bt").replaceChildren(...bt.hits.map((h, i) => { const b = document.createElement("i"), u = document.createElement("u"), s = document.createElement("s"); u.style.height = (h - bt.first[i]) / bt.max * 100 + "%"; s.style.height = bt.first[i] / bt.max * 100 + "%"; b.append(u, s); return b; }));
    $("btx").textContent = `على آخر ${bt.days} يوم من أكونتات Meta الـ${bt.n}: في المتوسط ${bt.avg} أكونت في اليوم عليهم إنذار أداء، منهم ${bt.fresh} جديد، وأسوأ يوم كان ${bt.max}. إنذارات الرصيد مش محسوبة.`;
  }
}
// A (4,000+ EGP/day) weekly, B every two weeks, C monthly; old problems and old creative first
function week(R) {
  const tier = (r) => r.per_day >= 4000 ? "A" : r.per_day >= 1000 ? "B" : "C", P = R.filter((r) => r.a.platform === "meta" && r.per_day > 0 && !(r.lane === "leave" && /واقف/.test(r.why))), by = (x, y) => (y.lane === "project") - (x.lane === "project") || y.chronic - x.chronic || (y.creative_age || 0) - (x.creative_age || 0);
  const half = (t, part, f) => { const l = P.filter((r) => tier(r) === t).sort(by); return l.slice(0, Math.ceil(l.length / f)); }, pick = [...half("A", 1, 1), ...half("B", 1, 2), ...half("C", 1, 4)].sort(by);
  const t = cairo(), wd = new Date(t + "T12:00:00Z").getUTCDay(), start = plus(t, wd > 4 ? 7 - wd : -wd), days = [0, 1, 2, 3, 4].map((i) => plus(start, i)), S = Object.fromEntries(days.map((d) => [d, []])), cap = Math.max(3, Math.ceil(pick.length / 5));
  for (const r of pick) { const f = r.free_at ? cairo(new Date(r.free_at)) : days[0], d = days.find((x) => x >= f && S[x].length < cap) || days.find((x) => S[x].length < cap); if (d) S[d].push(r); }
  $("week").innerHTML = days.map((d) => `<div><h3>${dm(d)}</h3>${S[d].map((r) => `<p><bdi>${E(r.name)}</bdi><small>فئة ${tier(r)}${r.creative_age > 20 ? `، آخر إعلان جديد من ${r.creative_age} يوم` : ""}</small></p>`).join("")}</div>`).join("");
}
function tick() { const t = Math.max(0, ...Object.values(state).map((r) => Date.parse(r.updated_at))); if (!t) return; const m = Math.round((Date.now() - t) / 6e4); $("ago").textContent = m < 1 ? "اتحدّث دلوقتي" : m < 60 ? `آخر تحديث من ${m} دقيقة` + (m > 15 ? "، ومتأخر عن العادي" : "") : `آخر تحديث من ${Math.round(m / 60)} ساعة، والسحب واقف`; }
const soon = () => { clearTimeout(timer); timer = setTimeout(draw, 250); };
function listen() {
  if (chan) sb.removeChannel(chan); let first = true;
  chan = sb.channel("radar").on("postgres_changes", { event: "*", schema: "public", table: "radar_state" }, (p) => { const r = p.new; if (!r?.account_id) return; const o = state[r.account_id]; if (!o || o.lane !== r.lane || o.why !== r.why) changed.add(r.account_id); state[r.account_id] = r; soon(); })
    .on("postgres_changes", { event: "INSERT", schema: "public", table: "radar_done" }, (p) => { if (p.new.day === cairo()) { done.add(p.new.account_id); soon(); } })
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "radar_stores" }, () => { clearTimeout(stimer); stimer = setTimeout(() => loadShops().catch(fail), 1500); })
    .subscribe((s) => { const on = s === "SUBSCRIBED"; $("live").className = on ? "on" : ""; $("live").textContent = on ? "متصل لحظيًا" : "بيتوصل"; if (on && !first) load().catch(fail); if (on) first = false; });
}
const fail = (e) => { $("s").textContent = "حصلت مشكلة في التحميل: " + (e?.message || e); };
async function sync(bodies) { const r = await Promise.all(bodies.map((body) => sb.functions.invoke("radar-sync", { body }))); const bad = r.find((x) => x.error); if (bad) throw bad.error; const errs = r.flatMap((x) => x.data?.errors || []); return errs; }

$("rf").onclick = async () => { const b = $("rf"); b.disabled = true; b.textContent = "بيسحب"; try { const e = await sync([0, 1, 2, 3].map((batch) => ({ batch, of: 4 }))); await load(); b.textContent = e.length ? `اتحدّث، وفيه ${e.length} أخطاء` : "اتحدّث"; } catch (e) { b.textContent = "السحب فشل، جرّب تاني"; } setTimeout(() => { b.disabled = false; b.textContent = "حدّث دلوقتي"; }, 4000); };
$("out").onclick = () => sb.auth.signOut();
$("lanes").addEventListener("change", async (e) => { const i = e.target.dataset?.i; if (!i) return; const on = e.target.checked, day = cairo(); on ? done.add(i) : done.delete(i); draw(); const { error } = on ? await sb.from("radar_done").upsert({ user_id: uid, account_id: i, day }, { ignoreDuplicates: true }) : await sb.from("radar_done").delete().eq("account_id", i).eq("day", day); if (error) { on ? done.delete(i) : done.add(i); draw(); fail(error); } });
$("lanes").addEventListener("click", async (e) => {
  const m = e.target.closest("[data-m]"), t = e.target.closest("[data-e]");
  if (t) { editing = editing === t.dataset.e ? null : t.dataset.e; draw(); if (editing) $("ev_" + editing).focus(); }
  if (m) { const x = state[m.dataset.m].message; try { await navigator.clipboard.writeText(x); m.textContent = "اتنسخت"; } catch { const p = document.createElement("p"); p.className = "msg"; p.textContent = x; m.replaceWith(p); } }
});
$("lanes").addEventListener("submit", async (e) => { e.preventDefault(); const i = e.target.dataset.f, v = parseFloat($("ev_" + i).value), ok = v > 0, patch = { bar_metric: ok ? $("em_" + i).value : null, bar_value: ok ? v : null, bar_source: ok ? "rule" : "" }; const { data, error } = await sb.from("radar_accounts").update(patch).eq("id", i).select("id"); if (error || !data.length) return fail(error || "الهدف ما اتحفظش"); Object.assign(acc[i], patch); editing = null; draw(); try { await sync([{ ids: [i] }]); } catch (x) { fail(x); } });
$("lf").onsubmit = async (e) => { e.preventDefault(); $("le").textContent = ""; const { error } = await sb.auth.signInWithPassword({ email: $("em").value.trim(), password: $("pw").value }); $("pw").value = ""; if (error) $("le").textContent = error.status === 400 ? "الإيميل أو الباسورد مش صح." : "مش قادر أوصل للسيرفر. جرّب تاني."; };
document.addEventListener("visibilitychange", () => { if (!document.hidden && uid) load().catch(fail); });
setInterval(tick, 30000);
$("steps").innerHTML = [["10 د", "افتح الرادار", "اقرا أول خانتين بس. متفتحش Ads Manager قبلها."], ["25 د", "حالًا", "رسايل الشحن والدفع، وأي حساب واقف."], ["55 د", "النهارده", "الإنذار الجديد 15 دقيقة، والمكمّل 5. تعديل واحد في كل أكونت."], ["85 د", "3 جلسات عميقة", "كريتيف أو عرض أو صفحة. ده الشغل اللي بيكبّر النتيجة."], ["30 د", "العملاء", "تحديث سطرين لكل عميل اتعمل عنده تعديل النهارده."]].map((x) => `<div><strong>${x[0]}</strong><p><b>${x[1]}</b>${x[2]}</p></div>`).join("");
sb.auth.onAuthStateChange((ev, ses) => { const id = ses?.user?.id || null; $("login").hidden = !!id; $("app").hidden = !id; if (id === uid) return; uid = id; if (id) setTimeout(() => { load().catch(fail); listen(); }, 0); else { if (chan) sb.removeChannel(chan); chan = null; acc = {}; state = {}; done.clear(); $("lanes").innerHTML = $("map").innerHTML = $("shops").innerHTML = ""; shops = []; sdays = []; } });
}
