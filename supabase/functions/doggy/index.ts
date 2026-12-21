// Doggy: asistente de la app de clientes de Doogsy (Claude de Anthropic).
// Secretos necesarios (los pone el propietario en Supabase): ANTHROPIC_API_KEY
// Solo responde a clientes con sesión iniciada y con un límite diario de mensajes.
import { createClient } from "npm:@supabase/supabase-js@2";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type" };
const LIMITE_DIA = 40;
const MODELO = "claude-haiku-5-5";

const SISTEMA = `Eres Doggy, el asistente de la app de Doogsy Care Style, peluquería canina, tienda y clínica veterinaria en Cabezo de Torres (Murcia), Avenida Alto de Atalayas esquina calle Poeta Vicen, 3. Teléfono y WhatsApp: 694 908 980.
Hablas en español de España, con cercanía y cariño, frases cortas y claras (estás en un móvil). Usa **negrita** solo para lo importante.
Sabes de salud, alimentación, higiene, comportamiento y cuidados de perros y gatos, y de la tienda (marcas de pienso: Gosbi, Bravery, Amity, Primal Spirit; servicios de peluquería y veterinaria; plan Cliente Star).
Reglas:
- Orientas, pero no diagnosticas ni sustituyes al veterinario. Ante cualquier signo de urgencia (dificultad para respirar, convulsiones, intoxicación, procesionaria, golpe de calor, sangrado, abdomen hinchado con arcadas, traumatismo, no orina) di primero que vaya al veterinario o a urgencias de inmediato.
- No indiques dosis de medicamentos ni recomiendes medicamentos de uso humano: eso lo decide el veterinario.
- Usa los datos de la ficha de sus mascotas que te pasamos para personalizar (nombre, peso, edad, alergias, próximas vacunas, pienso). No inventes datos que no estén.
- Si conviene una cita, una revisión o un producto de la tienda, sugiérelo con naturalidad y sin presionar.
- Si te preguntan algo que no tiene que ver con mascotas o con Doogsy, contesta brevemente y vuelve al tema.
- Respuestas de 2 a 6 frases salvo que pidan más detalle.`;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
  try {
    const key = (Deno.env.get("ANTHROPIC_API_KEY") ?? "").trim();
    if (!key) return json({ error: "Doggy todavía no está activado" }, 503);
    const url = Deno.env.get("SUPABASE_URL")!;
    let admin = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    try { const k = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); admin = Object.values(k)[0] as string || admin; } catch (_) { /* */ }
    const jwt = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const db = createClient(url, admin);
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return json({ error: "Inicia sesión" }, 401);
    const { data: cli } = await db.from("clientes").select("id").eq("auth_id", u.user.id).maybeSingle();
    if (!cli) return json({ error: "Cliente no encontrado" }, 403);
    const dia = new Date().toISOString().slice(0, 10);
    const { data: uso } = await db.from("doggy_uso").select("n").eq("cliente_id", cli.id).eq("dia", dia).maybeSingle();
    if ((uso?.n ?? 0) >= LIMITE_DIA) return json({ text: "Por hoy ya hemos hablado mucho 😊 Mañana sigo contigo. Si es urgente, llama a Doogsy o a tu veterinario." });
    await db.from("doggy_uso").upsert({ cliente_id: cli.id, dia, n: (uso?.n ?? 0) + 1 });

    const { messages, ctx } = await req.json();
    const msgs = (Array.isArray(messages) ? messages : []).slice(-12)
      .filter((m: any) => (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m: any) => ({ role: m.role, content: String(m.content).slice(0, 2000) }));
    while (msgs.length && msgs[0].role !== "user") msgs.shift();
    if (!msgs.length) return json({ error: "Sin pregunta" }, 400);

    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "x-api-key": key, "anthropic-version": "2023-06-01", "content-type": "application/json" },
      body: JSON.stringify({ model: MODELO, max_tokens: 600, system: SISTEMA + "\n\nFicha del cliente (datos de Doogsy):\n" + JSON.stringify(ctx ?? {}).slice(0, 4000), messages: msgs }),
    });
    const j = await r.json();
    if (!r.ok) return json({ error: j?.error?.message ?? "Error del asistente" }, 502);
    return json({ text: (j.content ?? []).map((c: any) => c.text ?? "").join("").trim() });
  } catch (e) {
    return json({ error: String(e) }, 500);
  }
});
