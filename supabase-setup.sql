-- Doogsy Star · preparación de la base de datos (pegar entero en Supabase → SQL Editor → Run)

create table if not exists public.subs (
  id uuid primary key,
  data jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.config (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.subs enable row level security;
alter table public.config enable row level security;

-- Permisos básicos
revoke all on public.subs, public.config from anon, authenticated;
grant insert on public.subs to anon;
grant select, insert, update, delete on public.subs to authenticated;
grant select on public.config to anon, authenticated;
grant insert, update on public.config to authenticated;

-- Tablet de la tienda (sin sesión): solo puede dar de alta clientes, nunca verlos
create policy "alta desde la tablet" on public.subs
  for insert to anon, authenticated
  with check (pg_column_size(data) < 200000);

-- Gestión (con sesión iniciada): ver, editar y borrar clientes
create policy "gestion ve clientes" on public.subs
  for select to authenticated using (true);
create policy "gestion edita clientes" on public.subs
  for update to authenticated using (true) with check (true);
create policy "gestion borra clientes" on public.subs
  for delete to authenticated using (true);

-- Ajustes y catálogo: todos los leen, solo gestión los cambia
create policy "todos leen ajustes" on public.config
  for select to anon, authenticated using (true);
create policy "gestion crea ajustes" on public.config
  for insert to authenticated with check (true);
create policy "gestion cambia ajustes" on public.config
  for update to authenticated using (true) with check (true);

-- Ajustes actuales de la app (enlaces de pago de Stripe y días de aviso)
insert into public.config (id, data) values ('main', '{
  "kcal": {}, "price": {}, "img": {}, "p": {"avisoDias": 5},
  "payLink": "", "bday": "",
  "links": {
    "24.90": "https://buy.stripe.com/00wdR9dlz6ci2NUdjGfEk01",
    "70.90": "https://buy.stripe.com/dRm8wP95j9ou9cicfCfEk00"
  }
}'::jsonb)
on conflict (id) do nothing;

-- Las funciones de Stripe (Edge Functions) usan el rol service_role
grant usage on schema public to service_role;
grant select, insert, update, delete on table public.subs to service_role;
grant select, insert, update, delete on table public.config to service_role;
