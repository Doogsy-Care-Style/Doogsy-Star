// Doogsy Star · aplica en Stripe los cambios que se aprueban en Gestión
// (nueva cuota + saldo a favor, pausar, reanudar, cancelar o reactivar).
// Solo funciona con la sesión de gestión iniciada (lo comprueba la propia función).
// Secretos necesarios: STRIPE_SECRET_KEY (clave restringida rk_live_…). Opcional: STRIPE_PRODUCT.
import { createClient } from "jsr:@supabase/supabase-js@2";

const STRIPE = (Deno.env.get("STRIPE_SECRET_KEY") ?? Deno.env.get("Stripe_Secret_Key") ?? "").trim();
const PRODUCT = Deno.env.get("STRIPE_PRODUCT") ?? "prod_VksyfnlQgzXjeH";
function adminKey() {
  try {
    const ks = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const v = ks.default ?? Object.values(ks)[0];
    if (typeof v === "string" && v) return v;
  } catch (_) { /* sin claves nuevas */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

type P = Record<string, string | number | boolean>;
async function stripe(method: "GET" | "POST", path: string, params: P = {}, idem?: string) {
  const qs = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const url = `https://api.stripe.com/v1/${path}${method === "GET" && Object.keys(params).length ? "?" + qs : ""}`;
  const headers: Record<string, string> = { Authorization: `Bearer ${STRIPE}`, "Content-Type": "application/x-www-form-urlencoded" };
  if (idem) headers["Idempotency-Key"] = idem;
  const r = await fetch(url, { method, headers, body: method === "POST" ? qs : undefined });
  const j = await r.json();
  if (!r.ok) throw new Error(j?.error?.message ?? `Stripe ${r.status}`);
  return j;
}

// deno-lint-ignore no-explicit-any
type Sub = Record<string, any>;
async function findIds(s: Sub) {
  if (s.stripeIds?.subscription && s.stripeIds?.customer) return s.stripeIds as { customer: string; subscription: string };
  const mail = s.owner?.mail;
  if (!mail) throw new Error("El cliente no tiene email para buscarlo en Stripe");
  const cs = await stripe("GET", "customers", { email: mail, limit: 5 });
  for (const c of cs.data ?? []) {
    const ss = await stripe("GET", "subscriptions", { customer: c.id, status: "all", limit: 10 });
    const sub = (ss.data ?? []).find((x: Sub) => x.status !== "canceled" && x.status !== "incomplete_expired");
    if (sub) return { customer: c.id as string, subscription: sub.id as string };
  }
  throw new Error(`No encuentro una suscripción activa en Stripe con el email ${mail}`);
}

async function priceFor(cents: number) {
  const key = `star_${cents}`;
  const ex = await stripe("GET", "prices", { "lookup_keys[]": key, active: true, limit: 1 });
  if (ex.data?.length) return ex.data[0].id as string;
  const p = await stripe("POST", "prices", {
    unit_amount: cents, currency: "eur", "recurring[interval]": "month", product: PRODUCT, lookup_key: key,
    nickname: `Cliente Star ${(cents / 100).toFixed(2).replace(".", ",")} €/mes`,
  }, `price_${key}`);
  return p.id as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    if (!STRIPE) return out({ error: "Falta la clave de Stripe en los secretos de Supabase" }, 500);
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return out({ error: "Inicia sesión en gestión" }, 401);
    const { data: me } = await db.from("staff").select("rol,activo").eq("user_id", u.user.id).maybeSingle();
    if (!me || !me.activo || me.rol !== "admin") return out({ error: "Solo un administrador puede aplicar cambios en Stripe" }, 403);

    const { id, kind } = await req.json();
    const { data: row } = await db.from("subs").select("data").eq("id", id).maybeSingle();
    if (!row) return out({ error: "Cliente no encontrado" }, 404);
    const s: Sub = row.data ?? {};
    const ids = await findIds(s);
    const now = new Date().toISOString();
    let msg = "";
    const upd: Sub = { stripeIds: ids };

    if (kind === "cuota") {
      const x = s.stripe;
      if (!x || x.done) return out({ msg: "No hay cambio de cuota pendiente" });
      const cents = Math.round(Number(x.cuota) * 100);
      const price = await priceFor(cents);
      const sub = await stripe("GET", `subscriptions/${ids.subscription}`);
      const item = sub.items?.data?.[0]?.id;
      if (!item) throw new Error("La suscripción de Stripe no tiene ningún producto");
      await stripe("POST", `subscriptions/${ids.subscription}`, { "items[0][id]": item, "items[0][price]": price, proration_behavior: "none" });
      const saldo = Math.round(Number(x.saldo || 0) * 100);
      if (saldo > 0) {
        await stripe("POST", `customers/${ids.customer}/balance_transactions`, {
          amount: -saldo, currency: "eur", description: "Saldo a favor Cliente Star (pienso no consumido)",
        }, `bal_${id}_${x.at}`);
      }
      upd.stripe = { ...x, done: true, doneAt: now, by: "app" };
      msg = `Cuota cambiada a ${(cents / 100).toFixed(2).replace(".", ",")} €${saldo > 0 ? ` y ${(saldo / 100).toFixed(2).replace(".", ",")} € de saldo descontados del próximo cobro` : ""}`;
    } else if (kind === "act") {
      const a = s.stripeAct;
      if (!a || a.done) return out({ msg: "No hay ningún cambio pendiente" });
      const path = `subscriptions/${ids.subscription}`;
      if (a.type === "pause") {
        const p: P = { "pause_collection[behavior]": "void" };
        if (a.until) p["pause_collection[resumes_at]"] = Math.floor(new Date(a.until + "T12:00:00Z").getTime() / 1000);
        await stripe("POST", path, p);
        msg = "Cobros pausados en Stripe";
      } else if (a.type === "resume") {
        await stripe("POST", path, { pause_collection: "" });
        msg = "Cobros reanudados en Stripe";
      } else if (a.type === "cancel") {
        await stripe("POST", path, { cancel_at_period_end: true });
        msg = "La suscripción se cancelará al terminar el mes ya pagado";
      } else if (a.type === "reactivate") {
        await stripe("POST", path, { cancel_at_period_end: false });
        msg = "Suscripción reactivada en Stripe";
      } else throw new Error("Acción desconocida");
      upd.stripeAct = { ...a, done: true, doneAt: now, by: "app" };
    } else return out({ error: "Petición no válida" }, 400);

    await db.from("subs").update({ data: { ...s, ...upd }, updated_at: now }).eq("id", id);
    return out({ ok: true, msg });
  } catch (e) {
    console.error("stripe-admin:", e instanceof Error ? e.message : String(e));
    return out({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
