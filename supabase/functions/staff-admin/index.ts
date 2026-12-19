// Doogsy Gestión · alta y cambio de contraseña de personas del equipo. Solo para administradores.
// Desplegada con «Verify JWT» desactivado: la propia función comprueba que quien llama es administrador.
import { createClient } from "jsr:@supabase/supabase-js@2";
function adminKey() {
  try { const ks = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}"); const v = ks.default ?? Object.values(ks)[0]; if (typeof v === "string" && v) return v; } catch (_) { /* */ }
  return Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
}
const db = createClient(Deno.env.get("SUPABASE_URL")!, adminKey(), { auth: { persistSession: false } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...CORS, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: u } = await db.auth.getUser(jwt);
    if (!u?.user) return out({ error: "Inicia sesión" }, 401);
    const { data: me } = await db.from("staff").select("rol,activo").eq("user_id", u.user.id).maybeSingle();
    if (!me || !me.activo || me.rol !== "admin") return out({ error: "Solo un administrador puede hacer esto" }, 403);
    const b = await req.json();
    if (b.action === "create") {
      const email = String(b.email ?? "").trim().toLowerCase(), pass = String(b.password ?? "");
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return out({ error: "Email no válido" }, 400);
      if (pass.length < 8) return out({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
      const { data: cu, error } = await db.auth.admin.createUser({ email, password: pass, email_confirm: true });
      if (error) return out({ error: error.message }, 400);
      const { error: e2 } = await db.from("staff").insert({ user_id: cu.user!.id, email, nombre: String(b.nombre ?? "").trim() || email, rol: b.rol ?? "mostrador", agenda: !!b.agenda, color: b.color ?? "#5C8982" });
      if (e2) return out({ error: e2.message }, 400);
      return out({ ok: true });
    }
    if (b.action === "password") {
      const { data: st } = await db.from("staff").select("user_id").eq("id", b.id).maybeSingle();
      if (!st?.user_id) return out({ error: "Persona sin cuenta" }, 400);
      if (String(b.password ?? "").length < 8) return out({ error: "La contraseña debe tener al menos 8 caracteres" }, 400);
      const { error } = await db.auth.admin.updateUserById(st.user_id, { password: String(b.password) });
      if (error) return out({ error: error.message }, 400);
      return out({ ok: true });
    }
    return out({ error: "Petición no válida" }, 400);
  } catch (e) {
    return out({ error: (e as Error).message }, 500);
  }
});
