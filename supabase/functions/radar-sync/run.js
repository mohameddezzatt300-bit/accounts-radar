// One sync: pull, save, classify. Each account is saved as soon as it is ready, so cards change one by one on open pages.
import { addDays, backtest, classify, local } from "./engine.js";
import { pullMeta, pullStore } from "./pull.js";
const must = ({ data, error }) => { if (error) throw new Error(error.message); return data; };

export async function run(db, env, { batch, of, ids } = {}, now = new Date()) {
  const t0 = Date.now(), today = local(now).date, T3 = [1, 2, 3].map((i) => addDays(today, -i));
  const accounts = must(await db.from("radar_accounts").select("*").eq("enabled", true).order("sort")), settings = Object.fromEntries(must(await db.from("radar_settings").select("*")).map((s) => [s.key, s.value]));
  const shops = must(await db.from("radar_stores").select("*").eq("enabled", true)).map((s) => s.id);
  // accounts that share a store stay in the same batch, because the store's ROAS needs the spend of all of them
  const groups = [...new Set([...accounts.map((a) => a.store || a.id), ...shops])], inBatch = (g) => Number.isInteger(batch) && of > 0 ? groups.indexOf(g) % of === batch : true;
  const mine = accounts.filter((a) => Array.isArray(ids) ? ids.includes(a.id) : inBatch(a.store || a.id)), errors = [];
  const stores = shops.filter((s) => Array.isArray(ids) ? mine.some((a) => a.store === s) : inBatch(s));
  const storeJobs = Object.fromEntries(stores.map((s) => [s, (async () => {
    try {
      if (!env.shops[s]) throw new Error(`Shopify ${s}: no key in SHOPIFY_STORES`);
      const old = must(await db.from("radar_store_daily").select("date").eq("store", s).order("date").limit(1))[0]?.date;
      const r = await pullStore(s, env.shops[s], old && old <= addDays(today, -30) ? 8 : 60);
      must(await db.from("radar_store_daily").upsert(r)); must(await db.from("radar_stores").update({ error: null, updated_at: new Date().toISOString() }).eq("id", s)); return r;
    } catch (e) { errors.push(String(e.message)); must(await db.from("radar_stores").update({ error: String(e.message).slice(0, 200) }).eq("id", s)); return null; }
  })()]));

  const pulled = {}, meta = mine.filter((a) => a.platform === "meta");
  const pull = (a) => pulled[a.id] ||= (async () => {
    const have = must(await db.from("radar_daily").select("date").eq("account_id", a.id).order("date").limit(1)), full = !have.length && !must(await db.from("radar_state").select("account_id").eq("account_id", a.id)).length;
    const p = await pullMeta(a, full ? 60 : 8, env.meta, now);
    if (p.daily.length) must(await db.from("radar_daily").upsert(p.daily));
    p.daily = must(await db.from("radar_daily").select("*").eq("account_id", a.id).gte("date", addDays(today, -60)).order("date")).map((d) => ({ ...d, spend: +d.spend, value: +d.value }));
    return p;
  })();
  const save = async (a, row) => must(await db.from("radar_state").upsert({ account_id: a.id, error: null, ...row, updated_at: new Date().toISOString() }));
  const one = async (a) => {
    try {
      if (a.platform === "manual") return await save(a, classify(a, [], null, null, now, settings.owner_name));
      const p = await pull(a); let store = null; const rows = a.store && storeJobs[a.store] ? await storeJobs[a.store] : null;
      if (rows) {
        const r = rows.filter((x) => T3.includes(x.date)), peers = accounts.filter((x) => x.store === a.store && x.platform === "meta");
        if (r.length === 3) { const sp = await Promise.all(peers.map(async (x) => (await pull(x)).daily.filter((d) => T3.includes(d.date)).reduce((t, d) => t + d.spend, 0))); store = { orders: r.reduce((t, x) => t + x.orders, 0), sales: r.reduce((t, x) => t + x.sales, 0), spend: sp.reduce((t, x) => t + x, 0) }; }
      }
      await save(a, classify(a, p.daily, p.live, store, now, settings.owner_name));
    } catch (e) { // keep the last good card, and say that it is old
      errors.push(`${a.id}: ${e.message}`);
      must(await db.from("radar_state").update({ error: String(e.message).slice(0, 200) }).eq("account_id", a.id));
    }
  };
  const queue = [...mine]; await Promise.all(Array.from({ length: 5 }, async () => { for (let a; (a = queue.shift());) await one(a); }));

  await Promise.all(Object.values(storeJobs));

  // once a day is enough for the 39-day test of the rules
  if ((batch ?? 0) === 0 && !ids && settings.backtest?.on !== today) {
    const ms = accounts.filter((a) => a.platform === "meta"), by = {};
    await Promise.all(ms.map(async (a) => { by[a.id] = Object.fromEntries(must(await db.from("radar_daily").select("*").eq("account_id", a.id).gte("date", addDays(today, -60))).map((d) => [d.date, d])); }));
    if (ms.filter((a) => Object.keys(by[a.id]).length).length >= ms.length * .8) must(await db.from("radar_settings").upsert({ key: "backtest", value: { ...backtest(ms, by, now), on: today } }));
  }
  return { accounts: mine.length, meta: meta.length, stores: stores.length, ms: Date.now() - t0, errors };
}
