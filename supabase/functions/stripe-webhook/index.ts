// Doogsy Star · avisos de Stripe → estado de pago de cada cliente
// Desplegar con «Enforce JWT verification» DESACTIVADO (Stripe no manda sesión de usuario).
// Secretos necesarios: STRIPE_WEBHOOK_SECRET (whsec_…).
import { createClient } from "jsr:@supabase/supabase-js@2";

const SECRET = (Deno.env.get("STRIPE_WEBHOOK_SECRET") ?? Deno.env.get("Stripe_Webhook_Secret") ?? "").trim();
function adminKey() {
  try {
    const ks = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
    const v = ks.default ?? Object.values(ks)[0];
    if (typeof v === "string" && v) return v;
  } catch (_) { /* sin claves nuevas */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });
const enc = new TextEncoder();

function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

async function verify(body: string, header: string | null) {
  if (!header || !SECRET) return false;
  let t = "";
  const v1: string[] = [];
  for (const part of header.split(",")) {
    const [k, v] = part.split("=");
    if (k === "t") t = v;
    if (k === "v1") v1.push(v);
  }
  if (!t || !v1.length || Math.abs(Date.now() / 1000 - Number(t)) > 300) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${body}`)));
  const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
  return v1.some((x) => safeEq(x, hex));
}

type Data = Record<string, unknown>;
async function patch(id: string, fn: (d: Data) => Data) {
  const { data, error } = await db.from("subs").select("data").eq("id", id).maybeSingle();
  if (error || !data) return false;
  const { error: e2 } = await db.from("subs").update({ data: fn(data.data ?? {}), updated_at: new Date().toISOString() }).eq("id", id);
  return !e2;
}
async function idsByCustomer(cus: string) {
  const { data } = await db.from("subs").select("id").eq("data->stripeIds->>customer", cus);
  return (data ?? []).map((r) => r.id as string);
}
async function idByEmail(mail: string) {
  const { data } = await db.from("subs").select("id,data").ilike("data->owner->>mail", mail);
  const free = (data ?? []).filter((r) => !(r.data as Data)?.stripeIds);
  return free.length ? (free[free.length - 1].id as string) : null;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response(JSON.stringify({ ok: true, secret: SECRET ? "configurado" : "FALTA STRIPE_WEBHOOK_SECRET" }), { headers: { "Content-Type": "application/json" } });
  const body = await req.text();
  if (!(await verify(body, req.headers.get("stripe-signature")))) { console.error("stripe-webhook: firma no válida", SECRET ? "(hay secreto)" : "(falta secreto)"); return new Response("firma no válida", { status: 400 }); }
  const ev = JSON.parse(body);
  const o = ev.data?.object ?? {};
  const now = new Date().toISOString();

  if (ev.type === "checkout.session.completed") {
    const ref = String(o.client_reference_id ?? "");
    const id = /^[0-9a-f-]{36}$/i.test(ref) ? ref : await idByEmail(o.customer_details?.email ?? o.customer_email ?? "");
    if (id) await patch(id, (d) => ({ ...d, stripeIds: { customer: o.customer, subscription: o.subscription }, pay: "activo", payAt: now }));
  } else if (ev.type === "invoice.paid") {
    for (const id of await idsByCustomer(o.customer)) {
      await patch(id, (d) => ({ ...d, pay: d.status === "baja" ? d.pay : "activo", lastPaid: now, payFailAt: null }));
    }
  } else if (ev.type === "invoice.payment_failed") {
    for (const id of await idsByCustomer(o.customer)) await patch(id, (d) => ({ ...d, pay: "impago", payFailAt: now }));
  } else if (ev.type === "customer.subscription.deleted") {
    for (const id of await idsByCustomer(o.customer)) {
      await patch(id, (d) => ({ ...d, pay: "cancelada", ...(d.status === "baja" ? {} : { status: "baja", baja: { at: now, motivo: "Suscripción cancelada en Stripe" } }) }));
    }
  }
  return new Response(JSON.stringify({ received: true }), { headers: { "Content-Type": "application/json" } });
});
