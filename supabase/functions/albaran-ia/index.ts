// Doogsy Gestión · lee fotos de albaranes de entrada con Claude (Anthropic) y devuelve los productos y las cantidades.
// Secretos necesarios (los pone el propietario en Supabase): ANTHROPIC_API_KEY (la misma que usa Doggy).
// Desplegada con «Verify JWT» desactivado: la propia función comprueba que quien llama es del equipo.
// No toca el stock: solo devuelve las líneas leídas. El stock se suma en el programa cuando la persona confirma.
import { createClient } from "jsr:@supabase/supabase-js@2";

const MODELO = "claude-sonnet-5-5";
const MAX_FOTOS = 8;
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });
function adminKey() {
  try { const ks = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); const v = ks.default ?? Object.values(ks)[0]; if (typeof v === "string" && v) return v; } catch (_) { /* */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });

const SISTEMA = `Lees albaranes de entrada de mercancía de una tienda de mascotas (Doogsy, Cabezo de Torres, Murcia).
Te paso fotos de un albarán (pueden ser varias páginas) y la lista de productos que ya tiene la tienda, cada uno con un número.
Para cada línea de producto del albarán devuelve:
- "leido": el nombre del producto tal como aparece, completo (marca, variedad y tamaño o peso si salen).
- "cantidad": las unidades que entran (número). Si la línea indica cajas o packs y también las unidades, usa las unidades.
- "n": el número del producto de la lista que sea el MISMO producto (misma marca, variedad y tamaño). Si no hay ninguno claramente igual, null. No emparejes por parecido: un saco de 3 kg y uno de 12 kg son productos distintos.
Ignora portes, descuentos, totales, impuestos, envases y cualquier línea que no sea un producto. No inventes líneas que no se lean.`;

const HERRAMIENTA = {
  name: "lineas_albaran",
  description: "Devuelve las líneas de producto leídas del albarán.",
  input_schema: {
    type: "object",
    properties: {
      proveedor: { type: "string", description: "Nombre del proveedor si se lee, o vacío" },
      numero: { type: "string", description: "Número del albarán si se lee, o vacío" },
      lineas: {
        type: "array",
        items: {
          type: "object",
          properties: { leido: { type: "string" }, cantidad: { type: "number" }, n: { type: ["integer", "null"] } },
          required: ["leido", "cantidad", "n"],
        },
      },
    },
    required: ["proveedor", "numero", "lineas"],
  },
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const key = (Deno.env.get("ANTHROPIC_API_KEY") ?? "").trim();
    if (!key) return out({ error: "La lectura de albaranes todavía no está activada" }, 503);
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return out({ error: "Inicia sesión" }, 401);
    const { data: me } = await db.from("staff").select("activo").eq("user_id", u.user.id).maybeSingle();
    if (!me?.activo) return out({ error: "Solo el equipo de Doogsy puede hacer esto" }, 403);

    const b = await req.json();
    const fotos = (Array.isArray(b.fotos) ? b.fotos : []).filter((f: unknown) => typeof f === "string" && f.length > 100).slice(0, MAX_FOTOS);
    if (!fotos.length) return out({ error: "No hay fotos" }, 400);

    const { data: prods } = await db.from("productos").select("id,nombre").eq("activo", true).order("nombre").limit(5000);
    const lista = (prods ?? []).map((p, i) => `${i + 1}. ${p.nombre}`).join("\n");

    const content: unknown[] = fotos.map((f: string) => {
      const m = f.match(/^data:(image\/(?:jpeg|png|webp));base64,(.+)$/);
      return { type: "image", source: { type: "base64", media_type: m ? m[1] : "image/jpeg", data: m ? m[2] : f } };
    });
    content.push({ type: "text", text: `Productos de la tienda:\n${lista || "(ninguno todavía)"}\n\nLee el albarán de las fotos.` });

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({
        model: MODELO, max_tokens: 8000, system: SISTEMA,
        tools: [HERRAMIENTA], tool_choice: { type: "tool", name: "lineas_albaran" },
        messages: [{ role: "user", content }],
      }),
    });
    const j = await r.json();
    if (!r.ok) return out({ error: j?.error?.message ?? "Error al leer el albarán" }, 502);
    const res = (j.content ?? []).find((c: any) => c.type === "tool_use")?.input ?? {};
    const lineas = (Array.isArray(res.lineas) ? res.lineas : []).map((l: any) => {
      const p = Number.isInteger(l.n) && prods ? prods[l.n - 1] : null;
      return { leido: String(l.leido ?? "").trim(), cantidad: Number(l.cantidad) || 0, producto_id: p ? p.id : null };
    }).filter((l: any) => l.leido);
    return out({ proveedor: String(res.proveedor ?? ""), numero: String(res.numero ?? ""), lineas });
  } catch (e) {
    return out({ error: String(e) }, 500);
  }
});
