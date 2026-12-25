-- Doogsy · app de clientes en real: entrada por email y lo que el cliente puede ver.
-- Después de supabase-app-clientes.sql y supabase-gestion-3.sql. Aplicado el 25/12/2026.

-- Al entrar con su email, el cliente queda unido a su ficha (la que tenga ese email en Gestión) o se le crea una nueva.
create or replace function public.vincular_cliente()
returns public.clientes language plpgsql security definer set search_path = public as $$
declare c public.clientes; em text;
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  select * into c from clientes where auth_id = auth.uid();
  if found then return c; end if;
  select lower(email) into em from auth.users where id = auth.uid();
  if coalesce(em,'') = '' then raise exception 'Tu cuenta no tiene email'; end if;
  select * into c from clientes where lower(email) = em and auth_id is null order by created_at limit 1 for update;
  if found then
    update clientes set auth_id = auth.uid(), updated_at = now() where id = c.id returning * into c;
  else
    insert into clientes(nombre, apellidos, email, origen, auth_id, whatsapp) values ('', '', em, 'app', auth.uid(), true) returning * into c;
  end if;
  return c;
end $$;
revoke all on function public.vincular_cliente() from public, anon;
grant execute on function public.vincular_cliente() to authenticated;

-- Servicios activos: los ve cualquier cliente con sesión (para reservar)
drop policy if exists servicios_cli_read on public.servicios;
create policy servicios_cli_read on public.servicios for select to authenticated using (activo and public.mi_cliente() is not null);

-- Del equipo, el cliente solo ve nombre, puesto y color (no el email)
create or replace function public.staff_agenda()
returns table(id uuid, nombre text, rol text, agenda boolean, activo boolean, color text)
language sql stable security definer set search_path = public as
$$ select id, nombre, rol, agenda, activo, color from staff where activo and agenda and (public.mi_cliente() is not null or public.is_staff()) order by orden $$;
revoke all on function public.staff_agenda() from public, anon;
grant execute on function public.staff_agenda() to authenticated;

-- Catálogo de pienso para pedir desde la app (sin coste ni stock)
create or replace function public.catalogo_pienso()
returns table(id uuid, nombre text, categoria text, marca text, precio numeric, iva numeric, activo boolean)
language sql stable security definer set search_path = public as
$$ select id, nombre, categoria, marca, precio, iva, activo from productos where categoria = 'Pienso' and activo and precio > 0 and (public.mi_cliente() is not null or public.is_staff()) order by nombre $$;
revoke all on function public.catalogo_pienso() from public, anon;
grant execute on function public.catalogo_pienso() to authenticated;
