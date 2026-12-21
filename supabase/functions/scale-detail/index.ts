// Two uses. The cron job saves daily traffic and the change log. A signed-in person opens one brand and gets its campaigns live.
import { withSupabase } from "npm:@supabase/server@1";
import { addDays, cairo, detail, edits, reading, traffic } from "./detail.js";

export default {
  fetch: withSupabase({ auth: ["user", "none"] }, async (req: Request, ctx: any) => {
    const db = ctx.supabaseAdmin, token = Deno.env.get("META_ACCESS_TOKEN") ?? "", body = await req.json().catch(() => ({})), now = new Date(), today = cairo(now);
    const fields = "id,kpi,name_prefix", bad = (error: string, status: number) => Response.json({ error }, { status });
    if (ctx.authMode === "user" && ctx.userClaims?.id) {
      if (body.test) { // read one test now, right after it was written
        const { data: x } = await ctx.supabase.from("scale_tests").select("*").eq("id", String(body.test)).maybeSingle(); if (!x || !x.object_id || x.status !== "running") return bad("not allowed", 403);
        const { data: a } = await ctx.supabase.from("radar_accounts").select(fields).eq("id", x.account_id).maybeSingle(); if (!a) return bad("not allowed", 403);
        try { const live = await reading(a, x, await edits(a, token, now), token, now), { error } = await db.from("scale_tests").update({ live }).eq("id", x.id); return error ? bad(error.message, 500) : Response.json({ live }); } catch (e) { return bad(String((e as Error).message), 502); }
      }
      const day = /^\d{4}-\d\d-\d\d$/, { ids, since, until } = body;
      if (!Array.isArray(ids) || !ids.length || ids.length > 4 || !day.test(since) || !day.test(until) || since > until || since < addDays(today, -95) || until > today) return bad("bad request", 400);
      // Row security answers "may this person see this account?"
      const { data, error } = await ctx.supabase.from("radar_accounts").select(fields).in("id", ids.map(String)).eq("platform", "meta");
      if (error || !data?.length) return bad("not allowed", 403);
      const accounts = await Promise.all(data.map(async (a: any) => { try { const [d, e] = await Promise.all([detail(a, since, until, token), edits(a, token, now)]); return { id: a.id, ...d, edits: e }; } catch (e) { return { id: a.id, error: String((e as Error).message) }; } }));
      return Response.json({ accounts });
    }
    const secret = req.headers.get("x-radar-cron");
    if (!secret || (await db.rpc("radar_check_cron", { secret })).data !== true) return bad("not allowed", 401);
    const { data: accounts, error } = await db.from("radar_accounts").select(fields).eq("enabled", true).eq("platform", "meta").order("sort"); if (error) return bad(error.message, 500);
    const { batch = 0, of = 1 } = body, queue = accounts.filter((_: any, i: number) => i % of === batch), errors: string[] = [], must = (r: any) => { if (r.error) throw new Error(r.error.message); return r.data; };
    const one = async (a: any) => {
      try {
        const have = must(await db.from("scale_traffic").select("date").eq("account_id", a.id).limit(1)).length, [t, e] = await Promise.all([traffic(a, have ? 7 : 60, token, now), edits(a, token, now)]);
        if (t.length) must(await db.from("scale_traffic").upsert(t)); must(await db.from("scale_edits").upsert({ account_id: a.id, edits: e, updated_at: new Date().toISOString() }));
        for (const x of must(await db.from("scale_tests").select("*").eq("account_id", a.id).eq("status", "running").neq("object_id", ""))) if (!(x.live?.until === x.deadline && today > addDays(x.deadline, 3))) try { // three days of late conversions, then the reading stands
          must(await db.from("scale_tests").update({ live: await reading(a, x, e, token, now) }).eq("id", x.id)); } catch (e) { errors.push(`test ${x.id}: ${(e as Error).message}`); }
      } catch (e) { errors.push(`${a.id}: ${(e as Error).message}`); }
    };
    const n = queue.length; await Promise.all(Array.from({ length: 4 }, async () => { for (let a; (a = queue.shift());) await one(a); }));
    return Response.json({ accounts: n, errors });
  }),
};
