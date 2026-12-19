// Called every 5 minutes by the cron job, and by the Refresh button of the owner (a viewer cannot start a pull).
import { withSupabase } from "npm:@supabase/server@1";
import { run } from "./run.js";

export default {
  fetch: withSupabase({ auth: ["user", "none"] }, async (req: Request, ctx: any) => {
    const db = ctx.supabaseAdmin;
    let ok = false;
    if (ctx.authMode === "user" && ctx.userClaims?.id) {
      const { data } = await db.from("radar_members").select("user_id").eq("user_id", ctx.userClaims.id).is("view_team", null).maybeSingle();
      ok = !!data;
    } else {
      const secret = req.headers.get("x-radar-cron");
      if (secret) ok = (await db.rpc("radar_check_cron", { secret })).data === true;
    }
    if (!ok) return Response.json({ error: "not allowed" }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const env = { meta: Deno.env.get("META_ACCESS_TOKEN") ?? "", shops: JSON.parse(Deno.env.get("SHOPIFY_STORES") || "{}") };
    return Response.json(await run(db, env, body, new Date()));
  }),
};
