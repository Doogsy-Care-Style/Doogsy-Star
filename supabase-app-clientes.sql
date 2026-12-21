-- App de clientes Doogsy (PENDIENTE de aplicar cuando se lance; necesita antes supabase-gestion-2.sql)
alter table public.clientes add column if not exists auth_id uuid unique references auth.users(id) on delete set null;
alter table public.clientes add column if not exists whatsapp boolean default true;
alter table public.citas add column if not exists origen text default 'gestion';
alter table public.mascotas add column if not exists origen text;

create table if not exists public.pedidos(
  id uuid primary key default gen_random_uuid(),
  cliente_id uuid references public.clientes(id) on delete cascade,
  mascota_id uuid references public.mascotas(id) on delete set null,
  lineas jsonb not null default '[]', total numeric(10,2) default 0,
  estado text not null default 'pendiente' check (estado in ('pendiente','preparado','recogido','cancelado')),
  notas text default '', origen text default 'app', factura_id uuid references public.facturas(id),
  preparado_at timestamptz, recogido_at timestamptz, created_at timestamptz default now());
create table if not exists public.doggy_uso(cliente_id uuid references public.clientes(id) on delete cascade, dia date, n int default 0, primary key(cliente_id,dia));

create or replace function public.mi_cliente() returns uuid language sql stable security definer set search_path=public as
$$ select id from clientes where auth_id = auth.uid() $$;

alter table public.pedidos enable row level security;
alter table public.doggy_uso enable row level security;
-- Personal: todo
create policy pedidos_staff on public.pedidos for all to authenticated using (is_staff()) with check (is_staff());
-- Cliente: lo suyo
create policy pedidos_cli_sel on public.pedidos for select to authenticated using (cliente_id = mi_cliente());
create policy pedidos_cli_ins on public.pedidos for insert to authenticated with check (cliente_id = mi_cliente() and estado='pendiente');
create policy pedidos_cli_cancel on public.pedidos for update to authenticated using (cliente_id = mi_cliente() and estado='pendiente') with check (estado in ('pendiente','cancelado'));
create policy cli_self_sel on public.clientes for select to authenticated using (id = mi_cliente());
create policy cli_self_upd on public.clientes for update to authenticated using (id = mi_cliente()) with check (id = mi_cliente());
-- El cliente solo puede cambiar sus datos de contacto: lo que vincula su cuenta y su suscripción Star lo cambia solo el equipo
create or replace function public.clientes_proteger() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if not public.is_staff() then
    new.auth_id := old.auth_id; new.star_sub := old.star_sub; new.origen := old.origen; new.notas := old.notas;
  end if;
  return new;
end $$;
drop trigger if exists clientes_proteger on public.clientes;
create trigger clientes_proteger before update on public.clientes for each row execute function public.clientes_proteger();
create policy masc_cli_sel on public.mascotas for select to authenticated using (cliente_id = mi_cliente());
create policy masc_cli_ins on public.mascotas for insert to authenticated with check (cliente_id = mi_cliente());
create policy citas_cli_sel on public.citas for select to authenticated using (cliente_id = mi_cliente());
create policy citas_cli_ins on public.citas for insert to authenticated with check (cliente_id = mi_cliente() and estado='pendiente' and origen='app');
create policy citas_cli_cancel on public.citas for update to authenticated using (cliente_id = mi_cliente() and estado in ('pendiente','confirmada')) with check (estado='cancelada');
create policy vet_cli_sel on public.vet_registros for select to authenticated using (mascota_id in (select id from mascotas where cliente_id = mi_cliente()));
create policy fact_cli_sel on public.facturas for select to authenticated using (cliente_id = mi_cliente());
-- Huecos libres de la agenda sin exponer datos de otros clientes
create or replace function public.huecos_ocupados(desde timestamptz, hasta timestamptz)
returns table(staff_id uuid, inicio timestamptz, fin timestamptz) language sql stable security definer set search_path=public as
$$ select staff_id, inicio, fin from citas where inicio < hasta and fin > desde and estado not in ('cancelada','no_vino') $$;
grant execute on function public.huecos_ocupados(timestamptz,timestamptz) to authenticated;
grant select,insert,update on public.pedidos to authenticated;
grant all on public.pedidos, public.doggy_uso to service_role;
