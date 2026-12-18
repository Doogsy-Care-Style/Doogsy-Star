// Doogsy Star · crea (una sola vez por importe) el enlace de pago de Stripe para la cuota de un alta nueva.
// La llama la pantalla de bienvenida del iPad, sin sesión: «Enforce JWT verification» DESACTIVADO.
// Es segura porque NO acepta importes desde fuera: lee la cuota del cliente en la base de datos.
// Secretos: STRIPE_SECRET_KEY (la misma clave restringida rk_live_… que usa stripe-admin). Opcional: STRIPE_PRODUCT.
// Permisos que necesita esa clave en Stripe: Products (lectura), Prices (escritura), Payment Links (escritura).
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
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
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
  if (req.method === "GET") {
    // Diagnóstico: comprueba que la clave de Stripe funciona (no devuelve ningún dato secreto).
    try {
      if (!STRIPE) return out({ ok: false, error: "Falta STRIPE_SECRET_KEY" });
      await stripe("GET", "prices", { limit: 1 });
      const { data, error, status } = await db.from("subs").select("id").limit(1);
      const k = adminKey();
      return out({ ok: true, product: PRODUCT, dbKey: k.slice(0, 10) + "…", dbStatus: status, db: error ? JSON.stringify(error) : `ok (${data?.length ?? 0})`, sources: { secretKeys: !!Deno.env.get("SUPABASE_SECRET_KEYS"), serviceRole: !!Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") } });
    } catch (e) { return out({ ok: false, key: STRIPE.slice(0, 8) + "…", len: STRIPE.length, error: (e as Error).message }); }
  }
  try {
    if (!STRIPE) return out({ error: "Falta la clave de Stripe en los secretos de Supabase" }, 500);
    const { id } = await req.json();
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) return out({ error: "Cliente no válido" }, 400);
    const { data: row, error: e0 } = await db.from("subs").select("data").eq("id", id).maybeSingle();
    if (e0) throw new Error("Base de datos: " + e0.message);
    if (!row) return out({ error: "Cliente no encontrado" }, 404);
    const cuota = Number(row.data?.cuota);
    if (!(cuota > 0 && cuota < 1000)) return out({ error: "Cuota no válida" }, 400);
    const key = cuota.toFixed(2), cents = Math.round(cuota * 100);

    const { data: cfgRow } = await db.from("config").select("data").eq("id", "main").maybeSingle();
    const cfg = cfgRow?.data ?? {};
    const links = (cfg.links && typeof cfg.links === "object") ? cfg.links : {};
    if (typeof links[key] === "string" && links[key].startsWith("https://")) return out({ url: links[key], cuota: key });

    const price = await priceFor(cents);
    const msg = "¡Bienvenido a Cliente Star Doogsy! Tu suscripción está activa. Te avisaremos por WhatsApp antes de cada envío y cita.";
    const pl = await stripe("POST", "payment_links", {
      "line_items[0][price]": price, "line_items[0][quantity]": 1,
      "after_completion[type]": "hosted_confirmation", "after_completion[hosted_confirmation][custom_message]": msg,
      billing_address_collection: "required", "tax_id_collection[enabled]": true,
      "subscription_data[description]": "Cliente Star Doogsy · cuota mensual",
      "metadata[cuota]": key, "subscription_data[metadata][cuota]": key,
    }, `plink_star_${cents}`);

    const { data: again } = await db.from("config").select("data").eq("id", "main").maybeSingle();
    const d = again?.data ?? {};
    d.links = { ...(d.links ?? {}), [key]: pl.url };
    await db.from("config").upsert({ id: "main", data: d });
    return out({ url: pl.url, cuota: key });
  } catch (e) {
    console.error("stripe-paylink:", (e as Error).message);
    return out({ error: (e as Error).message }, 500);
  }
});
