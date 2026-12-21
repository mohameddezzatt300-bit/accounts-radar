// Extra read-only numbers for the diagnosis and campaign screens. It is separate from radar-sync, so the main pull stays as it is.
const G = "https://graph.facebook.com/v21.0/", DAY = 864e5;
export const addDays = (iso, n) => new Date(Date.parse(iso + "T00:00:00Z") + n * DAY).toISOString().slice(0, 10);
export const cairo = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(d);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, token, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(40000) }), j = await r.json(); if (!j.error) return j;
      const e = new Error(`Meta ${j.error.code}: ${j.error.message}`.slice(0, 200)); e.final = [190, 200, 100, 10, 17, 80004].includes(j.error.code); throw e;
    } catch (e) { if (e.final || i >= tries) throw e; await sleep(1500 * i); }
  }
}
async function all(path, params, token, pages = 8) {
  let url = G + path + "?" + new URLSearchParams(params), out = [];
  for (let p = 0; url && p < pages; p++) { const j = await get(url, token); out = out.concat(j.data || []); url = j.paging?.next?.replace(/([?&])access_token=[^&]*&?/, "$1"); }
  return out;
}
const act = (l, ...k) => (l || []).reduce((t, a) => k.includes(a.action_type) ? t + +a.value : t, 0), pick = (l, ...k) => { for (const x of k) { const v = act(l, x); if (v) return v; } return 0; };
const clean = (n) => (n || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim(), LPV = ["landing_page_view", "omni_landing_page_view"];
const TYPES = { purchases: ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"], messages: ["onsite_conversion.messaging_conversation_started_7d"], leads: ["lead", "onsite_conversion.lead_grouped"], engagement: ["page_engagement"], likes: ["like"], clicks: ["link_click"] };
// Accounts limited to one group of campaigns are limited here in the same way.
const scope = (acc) => acc.name_prefix ? [{ field: "campaign.name", operator: "CONTAIN", value: acc.name_prefix }] : [], inScope = (acc) => (r) => !acc.name_prefix || clean(r.campaign_name).toLowerCase().startsWith(acc.name_prefix);

/** Views of the ad and of the landing page, per day. */
export async function traffic(acc, days, token, now) {
  const today = cairo(now), px = acc.name_prefix, by = {};
  const rows = await all(`act_${acc.id}/insights`, { level: px ? "campaign" : "account", time_increment: "1", time_range: JSON.stringify({ since: addDays(today, -days), until: today }), fields: (px ? "campaign_name," : "") + "impressions,actions", limit: "500",
    filtering: JSON.stringify([...scope(acc), { field: "action_type", operator: "IN", value: LPV }]) }, token);
  for (const r of rows.filter(inScope(acc))) { const d = by[r.date_start] ||= { account_id: acc.id, date: r.date_start, impressions: 0, lpv: 0 }; d.impressions += +r.impressions || 0; d.lpv += pick(r.actions, ...LPV); }
  return Object.values(by);
}

/** Meta's change log as short lines: one line per object and hour, with the first old value and the last new one. */
export function lines(rows) {
  const G = {}, T = (e) => Date.parse(e.event_time.replace(/\+0000$/, "Z")), amount = (v) => v && typeof v === "object" ? (+(v.old_value ?? v.new_value) || 0) / 100 : null;
  for (const e of [...rows].sort((a, b) => T(a) - T(b))) {
    const k = e.event_type || "", who = e.actor_name; if (!who || who === "Meta" || /after_review|_images|_name$|scheduling|value_rules|user/.test(k)) continue;
    const what = /^create_/.test(k) ? "new" : /budget$/.test(k) ? "budget" : /run_status$/.test(k) ? "status" : /target_spec/.test(k) ? "audience" : /bid|optimization/.test(k) ? "bid" : /creative/.test(k) ? "creative" : null; if (!what) continue;
    let x = {}; try { x = JSON.parse(e.extra_data || "{}"); } catch {}
    const level = /ad_set/.test(k) ? "adset" : /campaign/.test(k) ? "camp" : "ad", id = e.object_id, h = (G[id] ||= []); let g = h.at(-1); if (!g || T(e) - g.t0 > 36e5 || g.who !== who) h.push(g = { t0: T(e), who, id, level, name: clean(e.object_name).slice(0, 90) });
    g.at = T(e); if (what === "new") g.isNew = true; else if (what === "budget") { g.from ??= amount(x.old_value); g.to = amount(x.new_value); g.life = /life/i.test(x.new_value?.additional_value || ""); } else if (what === "status") { g.s0 ??= x.old_value; g.s1 = x.new_value; } else g[what] = true;
  }
  const out = [];
  for (const g of Object.values(G).flat()) {
    const o = { at: new Date(g.at).toISOString(), who: g.who, id: g.id, level: g.level, name: g.name }, on = g.s1 === "Active", off = /Inactive|Deleted|Removed/.test(g.s1 || "");
    if (g.isNew) out.push({ ...o, what: "new" });
    else {
      if (g.to != null && g.from != null && g.to !== g.from) out.push({ ...o, what: "budget", from: g.from, to: g.to, ...(g.life && { life: true }) });
      if (off && g.s0 !== g.s1) out.push({ ...o, what: "off" }); else if (on && g.s0 !== "Active" && !(g.to != null && /Pending/.test(g.s0 || ""))) out.push({ ...o, what: "on" });
      if (g.audience) out.push({ ...o, what: "audience" }); else if (g.creative) out.push({ ...o, what: "creative" }); else if (g.bid) out.push({ ...o, what: "bid" });
    }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}
export const edits = async (acc, token, now) => lines((await get(G + `act_${acc.id}/activities?` + new URLSearchParams({ since: addDays(cairo(now), -14), fields: "event_time,event_type,actor_name,object_id,object_name,extra_data", limit: "300" }), token)).data || []).slice(0, 60);

/** Campaigns, ad sets and ads of one account for a period, and the same length before it. */
export async function detail(acc, since, until, token) {
  const id = `act_${acc.id}`, n = Math.round((Date.parse(until) - Date.parse(since)) / DAY) + 1, k = acc.kpi, types = TYPES[k];
  const ins = async (a, b, full) => (await all(id + "/insights", { level: "ad", time_range: JSON.stringify({ since: a, until: b }), limit: "300", fields: (full ? "campaign_name,adset_name,ad_name,frequency," : "campaign_name,") + "campaign_id,adset_id,ad_id,optimization_goal,spend,impressions,inline_link_clicks,actions,video_play_actions,video_thruplay_watched_actions" + (k === "purchases" ? ",action_values" : ""),
    filtering: JSON.stringify([...scope(acc), { field: "action_type", operator: "IN", value: [...types, ...LPV, "video_view"] }]) }, token)).filter(inScope(acc)).map((r) => ({
      ad: r.ad_id, set: r.adset_id, camp: r.campaign_id, goal: r.optimization_goal, sp: +r.spend || 0, im: +r.impressions || 0, ck: +r.inline_link_clicks || 0, lp: pick(r.actions, ...LPV), pl: act(r.video_play_actions, "video_view"), v3: act(r.actions, "video_view"), tp: act(r.video_thruplay_watched_actions, "video_view"), n: k === "clicks" ? +r.inline_link_clicks || 0 : k === "leads" ? Math.max(...types.map((x) => act(r.actions, x))) : pick(r.actions, ...types), val: pick(r.action_values, ...types),
      ...(full && { fr: +(+r.frequency || 0).toFixed(1), names: [clean(r.campaign_name), clean(r.adset_name), clean(r.ad_name)] }) }));
  const st = (path, fields, status) => all(`${id}/${path}`, { fields, effective_status: JSON.stringify(status), limit: "300" }, token, 4);
  const [cur, prev, ads, sets, camps] = await Promise.all([ins(since, until, true), ins(addDays(since, -n), addDays(since, -1), false), st("ads", "effective_status,created_time,creative{video_id,product_set_id,effective_object_story_id}", ["ACTIVE", "DISAPPROVED", "WITH_ISSUES", "PENDING_REVIEW", "IN_PROCESS"]), st("adsets", "daily_budget,lifetime_budget,created_time", ["ACTIVE"]), st("campaigns", "daily_budget,lifetime_budget,created_time", ["ACTIVE"])]);
  const money = (x) => ({ b: (+x.daily_budget || +x.lifetime_budget || 0) / 100, born: x.created_time?.slice(0, 10), ...(!+x.daily_budget && +x.lifetime_budget && { life: true }) });
  // Copies of one ad share a key: the catalog set, the video, or the post behind it
  const key = ({ id: i, creative: c = {} }) => c.product_set_id ? "c" + c.product_set_id : c.video_id ? "v" + c.video_id : c.effective_object_story_id ? "s" + c.effective_object_story_id : "a" + i;
  return { cur, prev, ads: Object.fromEntries(ads.map((x) => [x.id, [x.effective_status, x.created_time?.slice(0, 10), key(x)]])), sets: Object.fromEntries(sets.map((x) => [x.id, money(x)])), camps: Object.fromEntries(camps.map((x) => [x.id, money(x)])) };
}

/** One test, read from its own campaign or ad set, from its first day to its deadline. Clicks and views are kept apart. */
export async function reading(acc, test, log, token, now) {
  const today = cairo(now), until = test.deadline < today ? test.deadline : today, types = TYPES[acc.kpi], o = { sp: 0, n: 0, val: 0, nc: 0, valc: 0, im: 0, ck: 0 }; if (test.started > today) return null;
  const [rows, me] = await Promise.all([all(`${test.object_id}/insights`, { level: "ad", time_range: JSON.stringify({ since: test.started, until }), limit: "300", fields: "adset_id,ad_id,ad_name,spend,impressions,inline_link_clicks,actions,action_values", action_attribution_windows: JSON.stringify(["default", "7d_click"]) }, token), get(G + `${test.object_id}?fields=effective_status,account_id`, token)]); if (String(me.account_id) !== String(acc.id)) throw new Error("The test points at another account");
  const click = (l) => (l || []).map((a) => ({ action_type: a.action_type, value: a["7d_click"] || 0 })), res = (l) => acc.kpi === "leads" ? Math.max(...types.map((x) => act(l, x))) : pick(l, ...types); let top = null;
  for (const r of rows) { const sp = +r.spend || 0; o.sp += sp; o.im += +r.impressions || 0; o.ck += +r.inline_link_clicks || 0; o.n += acc.kpi === "clicks" ? +r.inline_link_clicks || 0 : res(r.actions); o.nc += res(click(r.actions)); o.val += pick(r.action_values, ...types); o.valc += pick(click(r.action_values), ...types); if (!top || sp > top.sp) top = { sp, name: clean(r.ad_name) }; }
  const mine = new Set([test.object_id, ...rows.flatMap((r) => [r.adset_id, r.ad_id])]), touched = log.filter((e) => mine.has(e.id) && e.what !== "new" && !(e.id === test.object_id && /^(on|off)$/.test(e.what)) && cairo(new Date(e.at)) > test.started && cairo(new Date(e.at)) <= until);
  // Meta's change log reaches back 14 days, so an older start keeps the count it had, or says it is not known
  const seen = Date.parse(test.started) > now - 13 * DAY, was = test.live?.edits ?? null, changed = seen ? touched.length : was === null ? null : Math.max(was, touched.length);
  return { ...o, ads: rows.filter((r) => +r.spend > 0).length, top: top && o.sp ? { name: top.name, share: Math.round(top.sp / o.sp * 100) } : null, edits: changed, on: me.effective_status === "ACTIVE", until, at: now.toISOString() };
}
