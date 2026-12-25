import { createHash, timingSafeEqual } from "node:crypto";
import { HTTPException } from "hono/http-exception";
import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { basicAuth } from "hono/basic-auth";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { db, history, env, hash, migrate, open, sql } from "./db";
import { deliveryDates, desk, receive, start, reconcile } from "./engine";
import { category } from "./tms";
await migrate();
if (env.SANDBOX_DEMO === "true") {
  if (env.TMS_KEY || !env.OPS_PASSWORD)
    throw Error("Demo requires its own tenant and desk password");
  const { demoKey, seedDemo } = await import("./demo");
  env.TMS_KEY = await demoKey();
  void seedDemo(env.TMS_KEY).catch(() =>
    console.warn("Sandbox examples unavailable"),
  );
}
const app = new Hono<{ Variables: { reviewer: boolean; deskKey: string } }>();
const uuid = z.uuid(),
  awb = z.string().regex(/^[\w-]{1,80}$/),
  message = z.string().trim().min(1).max(1500);
app.onError((e, c) => {
  if (e instanceof HTTPException) return e.getResponse();
  if (e instanceof z.ZodError || e instanceof SyntaxError)
    return c.json({ error: "invalid request" }, 400);
  const code = category(e);
  return c.json(
    { error: code },
    code === "missing"
      ? 404
      : code === "transport" || code.startsWith("http_")
        ? 503
        : 400,
  );
});
app.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  c.header("Referrer-Policy", "no-referrer");
  c.header(
    "Content-Security-Policy",
    "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'",
  );
  if (
    c.req.method === "POST" &&
    !c.req.header("Content-Type")?.startsWith("application/json")
  )
    return c.body(null, 415);
  await next();
});
app.use("/api/*", bodyLimit({ maxSize: 12000 }));
app.get("/health", async (c) => {
  await sql`select 1`;
  return c.json({ ok: true });
});
if (env.EVAL_ENABLED === "true") {
  // Bound unauthenticated evaluation traffic on this single-instance sandbox.
  let windowStart = Date.now(),
    requests = 0;
  app.use("/api/eval/*", async (c, next) => {
    if (Date.now() - windowStart >= 60000) {
      windowStart = Date.now();
      requests = 0;
    }
    if (++requests > 180) return c.json({ error: "retry later" }, 429);
    await next();
  });
  app.post("/api/eval/conversations", async (c) => {
    const b = z
      .object({ awb, tms_api_key: z.string().min(1).max(512) })
      .parse(await c.req.json());
    return c.json(await start(b.tms_api_key, b.awb));
  });
  app.post("/api/eval/conversations/:id/messages", async (c) =>
    c.json({
      messages: await receive(
        uuid.parse(c.req.param("id")),
        message.parse((await c.req.json<any>()).text),
      ),
    }),
  );
}
if (env.OPS_PASSWORD && env.TMS_KEY) {
  const digest = (text: string) => createHash("sha256").update(text).digest();
  const ops = digest(env.OPS_PASSWORD);
  const reviewer =
    env.SANDBOX_DEMO === "true" &&
    env.RENDER_SERVICE_ID &&
    /^[a-f0-9]{64}$/.test(env.JUDGE_VERIFIER || "")
      ? Buffer.from(env.JUDGE_VERIFIER!, "hex")
      : null;
  const auth = basicAuth({
    verifyUser(username, password) {
      if (username === "ops") return timingSafeEqual(ops, digest(password));
      return (
        username === "judge" &&
        !!reviewer &&
        timingSafeEqual(
          reviewer,
          digest(env.RENDER_SERVICE_ID + ":" + password),
        )
      );
    },
    onAuthSuccess(c, username) {
      c.set("reviewer", username === "judge");
    },
  });

  app.use("/", auth);
  app.use("/api/ops/*", auth);
  app.use("/api/ops/*", async (c, next) => {
    c.set(
      "deskKey",
      c.get("reviewer")
        ? await (await import("./demo")).judgeKey()
        : env.TMS_KEY!,
    );
    await next();
  });
  app.post("/api/ops/example", async (c) => {
    if (!c.get("reviewer")) return c.notFound();
    return c.json(await (await import("./demo")).nextExample(c.get("deskKey")));
  });
  app.post("/api/ops/import", async (c) => {
    if (c.get("reviewer")) return c.notFound();
    return c.json(
      await start(c.get("deskKey"), awb.parse((await c.req.json<any>()).awb)),
    );
  });
  app.get("/api/ops/inbox", async (c) => {
    const rows =
      await sql`select id,awb,brand,reason,lang,status,human,started,attempted,finished,reminded,
 (select count(*)::int from history where cid=id and event='message' and actor<>'customer') outbound,
 (select coalesce(sum(cost),0) from usage_log where cid=id) cost,
 (select json_agg(json_build_object('kind',kind,'status',a.status)) from actions a where cid=cases.id) actions
 from cases where tenant=${hash(c.get("deskKey"))} order by started desc`;
    return c.json({
      rows,
      reviewer: c.get("reviewer"),
      rate: Number(env.MESSAGE_INR || 0),
      conversion: Number(env.CONVERSION || 0),
    });
  });
  app.use("/api/ops/case/:id", async (c, next) => {
    if (
      !(
        await sql`select 1 from cases where id=${uuid.parse(c.req.param("id"))} and tenant=${hash(c.get("deskKey"))}`
      ).length
    )
      return c.notFound();
    await next();
  });
  app.get("/api/ops/case/:id", async (c) => {
    const id = c.req.param("id");
    const [row] =
      await sql`select data from cases where id=${id} and tenant=${hash(c.get("deskKey"))}`;
    const actions =
      await sql`select id,kind,payload,status,revision,attempts,error,evidence,created from actions where cid=${id} order by created`;
    return c.json({
      memory: open(row.data),
      history: await timeline(id),
      actions: actions.map((a) => ({ ...a, payload: open(a.payload) })),
    });
  });
  app.post("/api/ops/case/:id", async (c) => {
    const { op, text, actionId } = z
      .object({
        actionId: uuid.optional(),
        op: z.enum(["take", "release", "approve", "send", "reconcile"]),
        text: message.optional(),
      })
      .parse(await c.req.json());
    if ((op === "approve" || op === "reconcile") && !actionId)
      return c.body(null, 400);
    if (op === "reconcile") await reconcile(c.req.param("id"), actionId!);
    else await desk(c.req.param("id"), op, text, actionId);
    return c.json({ ok: true });
  });
}
async function timeline(id: string) {
  const rows = await db
    .select()
    .from(history)
    .where(eq(history.cid, id))
    .orderBy(history.seq);
  return rows.map((x) => ({ ...x, body: x.body ? open(x.body) : null }));
}
app.get("/api/chat/:id", async (c) => {
  const id = uuid.parse(c.req.param("id"));
  const [row] =
    await sql`select brand,status,lang,human from cases where id=${id}`;
  if (!row) return c.notFound();
  return c.json({
    brand: row.brand,
    status: row.status,
    lang: row.lang,
    dates: deliveryDates(row.brand, row.status, row.human),
    messages: (await timeline(id)).filter((x) => x.event === "message"),
  });
});
app.post("/api/chat/:id", async (c) =>
  c.json({
    messages: await receive(
      uuid.parse(c.req.param("id")),
      message.parse((await c.req.json<any>()).text),
    ),
  }),
);
app.use("/assets/*", serveStatic({ root: "./dist" }));
app.get("/", serveStatic({ path: "./dist/index.html" }));
app.get("/chat/:id", serveStatic({ path: "./dist/index.html" }));
serve({
  fetch: app.fetch,
  port: Number(env.PORT || 3100),
  hostname: env.HOST || "127.0.0.1",
});
if (env.RUN_JOBS === "true") await import("./worker");
