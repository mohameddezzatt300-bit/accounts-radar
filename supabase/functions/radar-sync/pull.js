// Reads Meta and Shopify. GET requests and one read-only ShopifyQL report; nothing here can change an ad account or a store.
import { addDays, local } from "./engine.js";
const G = "https://graph.facebook.com/v21.0/";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, token, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(40000) }), j = await r.json();
      if (!j.error) return j;
      const e = new Error(`Meta ${j.error.code}: ${j.error.message}`.slice(0, 200)); e.final = [190, 200, 100, 10, 17, 80004].includes(j.error.code); throw e;
    } catch (e) { if (e.final || i >= tries) throw e; await sleep(1500 * i); }
  }
}
async function all(path, params, token, maxPages = 12) {
  let url = G + path + "?" + new URLSearchParams(params), out = [];
  for (let p = 0; url && p < maxPages; p++) { const j = await get(url, token); out = out.concat(j.data || []); url = j.paging?.next?.replace(/([?&])access_token=[^&]*&?/, "$1"); }
  return out;
}
const act = (list, ...keys) => (list || []).reduce((t, a) => keys.includes(a.action_type) ? t + +a.value : t, 0);
const clean = (n) => (n || "").replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "").trim().toLowerCase();

/** One account: daily rows for the last `days` days, plus what is live right now. */
export async function pullMeta(acc, days, token, now) {
  const id = "act_" + acc.id, today = local(now).date, range = (d) => JSON.stringify({ since: addDays(today, -d), until: today }), px = acc.name_prefix;
  const [info, rows, ads, activity, three] = await Promise.all([
    get(G + id + "?" + new URLSearchParams({ fields: "currency,account_status,spend_cap,amount_spent" }), token),
    all(id + "/insights", { level: px ? "campaign" : "account", time_increment: "1", time_range: range(days), fields: (px ? "campaign_name," : "") + "spend,inline_link_clicks,actions,action_values", limit: "500" }, token),
    all(id + "/ads", { fields: "name,effective_status,created_time,updated_time,campaign{effective_status},adset{effective_status}", effective_status: '["ACTIVE","DISAPPROVED","WITH_ISSUES"]', limit: "200" }, token),
    get(G + id + "/activities?" + new URLSearchParams({ since: addDays(today, -30), fields: "event_time,event_type,actor_name", limit: "200" }), token),
    px ? all(id + "/insights", { date_preset: "last_3d", fields: "spend" }, token) : null]);
  const by = {};
  for (const r of rows) {
    if (px && !clean(r.campaign_name).startsWith(px)) continue;
    const a = r.actions, v = r.action_values, buy = ["purchase", "offsite_conversion.fb_pixel_purchase"], d = by[r.date_start] ||= { account_id: acc.id, date: r.date_start, spend: 0, purchases: 0, value: 0, messages: 0, leads: 0, engagement: 0, likes: 0, clicks: 0 };
    d.spend += +r.spend || 0; d.clicks += +r.inline_link_clicks || 0; d.purchases += act(a, "omni_purchase") || act(a, ...buy); d.value += act(v, "omni_purchase") || act(v, ...buy);
    d.messages += act(a, "onsite_conversion.messaging_conversation_started_7d"); d.leads += Math.max(act(a, "lead"), act(a, "onsite_conversion.lead_grouped")); d.engagement += act(a, "page_engagement"); d.likes += act(a, "like");
  }
  const daily = Object.values(by).map((d) => ({ ...d, spend: +d.spend.toFixed(2), value: +d.value.toFixed(2) })), last3 = [1, 2, 3].map((i) => addDays(today, -i)), cut = +now - 7 * 864e5;
  const live = ads.filter((x) => x.effective_status === "ACTIVE"), on = (x) => x.campaign?.effective_status === "ACTIVE" && x.adset?.effective_status === "ACTIVE";
  return { daily, live: { currency: info.currency, status: info.account_status, cap: +(info.spend_cap || 0) / 100, spent: +(info.amount_spent || 0) / 100,
    full3: three ? three.reduce((t, x) => t + +x.spend, 0) : daily.filter((d) => last3.includes(d.date)).reduce((t, d) => t + d.spend, 0),
    ads: live.length, on: live.filter(on).map((x) => x.id), newest: live.map((x) => x.created_time).sort().pop() || "", bad: ads.filter((x) => x.effective_status !== "ACTIVE" && on(x) && Date.parse(x.updated_time.replace("+0000", "Z")) >= cut).map((x) => x.name),
    events: (activity.data || []).map((e) => [e.event_time, e.event_type, e.actor_name || ""]) } };
}

const TYPES = { purchases: ["omni_purchase", "purchase", "offsite_conversion.fb_pixel_purchase"], messages: ["onsite_conversion.messaging_conversation_started_7d"], leads: ["lead", "onsite_conversion.lead_grouped"], engagement: ["page_engagement"], likes: ["like"], clicks: ["link_click"] };
/** Every ad's result over the last 3 full days and over the 14 before. */
export async function pullAds(acc, token, now) {
  const today = local(now).date, px = acc.name_prefix, types = TYPES[acc.kpi], k = acc.kpi;
  const one = async (from, to) => (await all(`act_${acc.id}/insights`, { level: "ad", time_range: JSON.stringify({ since: addDays(today, -from), until: addDays(today, -to) }), limit: "300",
    fields: "campaign_id,campaign_name,ad_id,ad_name,optimization_goal,spend,impressions,inline_link_clicks" + (k === "clicks" ? "" : ",actions" + (k === "purchases" ? ",action_values" : "")), ...(k !== "clicks" && { filtering: JSON.stringify([{ field: "action_type", operator: "IN", value: types }]) }) }, token))
    .filter((r) => !px || clean(r.campaign_name).startsWith(px)).map((r) => {
      const a = r.actions, v = r.action_values, n = k === "purchases" ? act(a, "omni_purchase") || act(a, ...types.slice(1)) : k === "leads" ? Math.max(...types.map((x) => act(a, x))) : k === "clicks" ? +r.inline_link_clicks || 0 : act(a, ...types);
      return { cid: r.campaign_id, camp: r.campaign_name, id: r.ad_id, ad: r.ad_name, goal: r.optimization_goal, sp: +r.spend || 0, im: +r.impressions || 0, ck: +r.inline_link_clicks || 0, n, val: k === "purchases" ? act(v, "omni_purchase") || act(v, ...types.slice(1)) : 0 };
    });
  const [a, b] = await Promise.all([one(3, 1), one(17, 4)]); return { a, b };
}

async function shopql(store, shop, q) {
  const r = await fetch(`https://${shop.domain}/admin/api/2025-10/graphql.json`, { method: "POST", signal: AbortSignal.timeout(30000), headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": shop.token },
    body: JSON.stringify({ query: "query($q:String!){shopifyqlQuery(query:$q){tableData{rows}parseErrors}}", variables: { q } }) });
  const j = await r.json().catch(() => ({})), d = j.data?.shopifyqlQuery; if (!d?.tableData) throw new Error(`Shopify ${store}: ${r.status} ${JSON.stringify(j.errors || d?.parseErrors || "").slice(0, 120)}`);
  return d.tableData.rows;
}
/** Sales and the visitor funnel per day. shop = {domain, token} */
export async function pullStore(store, shop, days) {
  const span = `TIMESERIES day SINCE -${days}d UNTIL today ORDER BY day`, n = (x) => +x || 0, day = (x) => String(x.day).slice(0, 10);
  const [sales, visits] = await Promise.all([
    shopql(store, shop, `FROM sales SHOW orders, gross_sales, discounts, returns, total_sales ${span}`),
    shopql(store, shop, `FROM sessions SHOW sessions, sessions_with_cart_additions, sessions_that_reached_checkout, sessions_that_completed_checkout ${span}`)]);
  const v = Object.fromEntries(visits.map((x) => [day(x), x]));
  return sales.map((x) => { const s = v[day(x)] || {}; return { store, date: day(x), orders: n(x.orders), sales: n(x.total_sales), gross: n(x.gross_sales), discounts: -n(x.discounts) || 0, returns: -n(x.returns) || 0,
    sessions: n(s.sessions), carts: n(s.sessions_with_cart_additions), checkouts: n(s.sessions_that_reached_checkout), completed: n(s.sessions_that_completed_checkout) }; });
}
