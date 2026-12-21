-- Doogsy Gestión · fase 3: Tareas del día y retraso del pienso Star.
-- Se ejecuta DESPUÉS de supabase-gestion.sql, supabase-gestion-2.sql y supabase-app-clientes.sql (usa clientes.auth_id).
-- Pegar entero en Supabase › SQL Editor › Run. Se puede ejecutar más de una vez.

-- Marcas de las tareas que no son de una suscripción Star: «avisado», «hecho», «visto». Una fila por tarea (clave), p. ej.
--   vet:<id registro>   ·   post:<id suscripción>:<fecha del cambio>   (lo de Star se guarda en la propia suscripción con star_marcar)
create table if not exists public.tareas (
  clave text primary key,
  tipo text not null default '',
  avisado_at timestamptz,
  hecho_at timestamptz,
  visto_at timestamptz,
  eleccion text default '',          -- pienso: 'casa' (envío por agencia) o 'tienda' (lo recoge)
  info jsonb not null default '{}'::jsonb,
  staff_id uuid,
  updated_at timestamptz not null default now()
);
alter table public.tareas enable row level security;
drop policy if exists tareas_read on public.tareas;
drop policy if exists tareas_ins on public.tareas;
drop policy if exists tareas_upd on public.tareas;
create policy tareas_read on public.tareas for select to authenticated using (public.is_staff());
create policy tareas_ins on public.tareas for insert to authenticated with check (public.is_staff());
create policy tareas_upd on public.tareas for update to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, insert, update on public.tareas to authenticated;
grant all on public.tareas to service_role;

-- Mover la próxima entrega de pienso de una suscripción Star. La usan la app de clientes (pestaña Pienso) y Gestión (Tareas).
--   p_dias > 0  retrasar (máx. 30): se mueven esta entrega y las siguientes, con saldo a favor por el pienso no consumido (igual que «Posponer» de la app Star).
--   p_dias < 0  adelantar (máx. 14): solo esta entrega; la siguiente se queda en su fecha, así nunca hay más sacos que en el plan.
-- Lo puede hacer el equipo o el propio cliente (solo la suya). Se guarda en data.post con by = 'app' o 'tienda'.
drop function if exists public.star_posponer(uuid,int,int);
create or replace function public.star_mover_pienso(p_sub uuid, p_k int, p_dias int)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; quien text; dias numeric; bag numeric; dto numeric; cr numeric := 0; ep int; ahora text;
begin
  if p_k is null or p_k < 1 then raise exception 'Entrega no válida'; end if;
  if p_dias is null or p_dias = 0 or p_dias > 30 or p_dias < -14 then raise exception 'Se puede retrasar hasta 30 días o adelantar hasta 14'; end if;
  if public.is_staff() then quien := 'tienda';
  elsif exists (select 1 from clientes where auth_id = auth.uid() and star_sub = p_sub) then quien := 'app';
  else raise exception 'No autorizado'; end if;
  select data into d from subs where id = p_sub for update;
  if d is null then raise exception 'Suscripción no encontrada'; end if;
  dias := nullif((d->>'days')::numeric, 0);
  if dias is null then raise exception 'Esta suscripción no lleva pienso'; end if;
  if coalesce(d->'done'->('pienso_e'||coalesce((d->>'ep')::int,0)||'_'||p_k)->>'at','') <> '' then raise exception 'Esa entrega ya está enviada'; end if;
  ep := coalesce((d->>'ep')::int, 0);
  ahora := to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"');
  if p_dias > 0 then
    bag := coalesce((d->>'bagPrice')::numeric, 0);
    select coalesce((data->'p'->>'feedDisc')::numeric, 10) into dto from config where id = 'main';
    cr := round(p_dias / dias * bag * (1 - coalesce(dto,10)/100), 2);
    d := jsonb_set(d, '{post}', coalesce(d->'post','[]'::jsonb) || jsonb_build_object('k',p_k,'d',p_dias,'ep',ep,'at',ahora,'cr',cr,'by',quien));
    d := jsonb_set(d, '{saldo}', to_jsonb(round(coalesce((d->>'saldo')::numeric,0) + cr, 2)));
  else
    d := jsonb_set(d, '{post}', coalesce(d->'post','[]'::jsonb)
      || jsonb_build_object('k',p_k,'d',p_dias,'ep',ep,'at',ahora,'cr',0,'by',quien)
      || jsonb_build_object('k',p_k+1,'d',-p_dias,'ep',ep,'at',ahora,'cr',0,'by',quien));
  end if;
  update subs set data = d, updated_at = now() where id = p_sub;
  return jsonb_build_object('ok', true, 'by', quien, 'cr', cr);
end $$;
revoke all on function public.star_mover_pienso(uuid,int,int) from public, anon;
grant execute on function public.star_mover_pienso(uuid,int,int) to authenticated;

-- Marcar en la suscripción Star que se ha avisado (sent) o que ya está hecho/enviado (done) algo de su calendario.
-- Mismo formato que la app Star: data.sent[clave] = {at, choice}, data.done[clave] = {at}. Solo el equipo.
create or replace function public.star_marcar(p_sub uuid, p_clave text, p_campo text, p_eleccion text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb; v jsonb;
begin
  if not public.is_staff() then raise exception 'No autorizado'; end if;
  if p_campo not in ('sent','done') then raise exception 'Campo no válido'; end if;
  select data into d from subs where id = p_sub for update;
  if d is null then raise exception 'Suscripción no encontrada'; end if;
  v := coalesce(d->p_campo->p_clave, '{}'::jsonb) || jsonb_build_object('at', to_char(now() at time zone 'utc','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
         'staff', (select id from staff where user_id = auth.uid() limit 1));
  if p_eleccion is not null and p_eleccion <> '' then v := v || jsonb_build_object('choice', p_eleccion); end if;
  d := jsonb_set(d, array[p_campo], coalesce(d->p_campo,'{}'::jsonb) || jsonb_build_object(p_clave, v));
  update subs set data = d, updated_at = now() where id = p_sub;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.star_marcar(uuid,text,text,text) from public, anon;
grant execute on function public.star_marcar(uuid,text,text,text) to authenticated;

-- Deshacer una marca de star_marcar (por si se marcó por error). Solo el equipo.
create or replace function public.star_desmarcar(p_sub uuid, p_clave text, p_campo text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare d jsonb;
begin
  if not public.is_staff() then raise exception 'No autorizado'; end if;
  if p_campo not in ('sent','done') then raise exception 'Campo no válido'; end if;
  select data into d from subs where id = p_sub for update;
  if d is null then raise exception 'Suscripción no encontrada'; end if;
  d := jsonb_set(d, array[p_campo], coalesce(d->p_campo,'{}'::jsonb) - p_clave);
  update subs set data = d, updated_at = now() where id = p_sub;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.star_desmarcar(uuid,text,text) from public, anon;
grant execute on function public.star_desmarcar(uuid,text,text) to authenticated;

-- El cliente puede leer su propia suscripción (la app la necesita para enseñar su plan y su pienso).
drop policy if exists subs_cli_read on public.subs;
create policy subs_cli_read on public.subs for select to authenticated using (exists (select 1 from clientes c where c.auth_id = auth.uid() and c.star_sub = subs.id));

-- Seguridad (avisos de Supabase): ninguna función se puede llamar sin iniciar sesión, y el disparador de clientes no se llama desde fuera
alter function public.facturas_inmutables() set search_path = public;
revoke all on function public.clientes_proteger() from public, anon, authenticated;
revoke all on function public.huecos_ocupados(timestamptz,timestamptz) from public, anon;
grant execute on function public.huecos_ocupados(timestamptz,timestamptz) to authenticated;
revoke all on function public.mi_cliente() from public, anon;
grant execute on function public.mi_cliente() to authenticated;
