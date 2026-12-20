-- Doogsy Gestión · fase 3 y 4: empresa, productos, stock, tickets/facturas (preparado Verifactu), cierres de caja y veterinaria.
-- Pegar entero en Supabase → SQL Editor → Run.
create table if not exists public.empresa (
  id int primary key default 1 check (id=1),
  razon text default '', nif text default '', direccion text default '', cp text default '', ciudad text default '', tel text default '', email text default '',
  pie_ticket text default 'Gracias por cuidar de tu peludito con Doogsy',
  verifactu boolean default false
);
insert into public.empresa(id) values (1) on conflict do nothing;

create table if not exists public.productos (
  id uuid primary key default gen_random_uuid(),
  nombre text not null, categoria text default 'Tienda', marca text default '', ean text default '',
  precio numeric not null default 0, iva numeric not null default 21, coste numeric,
  stock numeric not null default 0, stock_min numeric default 0, controla_stock boolean default true,
  activo boolean default true, ref text default '', created_at timestamptz default now()
);
create index if not exists productos_ean_idx on public.productos(ean);

create table if not exists public.stock_movs (
  id uuid primary key default gen_random_uuid(),
  producto_id uuid references public.productos(id) on delete cascade,
  cantidad numeric not null, motivo text not null, ref text default '', staff_id uuid, created_at timestamptz default now()
);

create table if not exists public.facturas (
  id uuid primary key default gen_random_uuid(),
  serie text not null, numero int not null, num_completo text not null unique,
  tipo text not null check (tipo in ('F1','F2','R1','R5')),
  fecha timestamptz not null default now(),
  cliente_id uuid references public.clientes(id) on delete set null,
  cliente_nombre text default '', cliente_nif text default '', cliente_dir text default '',
  lineas jsonb not null, desglose jsonb not null, base_total numeric not null, cuota_total numeric not null, total numeric not null,
  pagos jsonb not null default '[]',
  staff_id uuid references public.staff(id) on delete set null,
  cita_id uuid references public.citas(id) on delete set null,
  rectifica_id uuid references public.facturas(id),
  emisor_nif text not null, emisor_razon text not null,
  fecha_hora_huso text not null, huella_anterior text default '', huella text not null, cadena text not null, qr_url text not null,
  estado_aeat text default 'no_enviado', aeat_resp jsonb,
  created_at timestamptz default now()
);
create unique index if not exists facturas_serie_num on public.facturas(serie,numero);
alter table public.citas add column if not exists factura_id uuid references public.facturas(id);

create or replace function public.facturas_inmutables() returns trigger language plpgsql as $$
begin
  if tg_op='DELETE' then raise exception 'Las facturas no se pueden borrar. Haz una factura rectificativa.'; end if;
  if (to_jsonb(new) - 'estado_aeat' - 'aeat_resp') <> (to_jsonb(old) - 'estado_aeat' - 'aeat_resp') then
    raise exception 'Las facturas no se pueden modificar. Haz una factura rectificativa.'; end if;
  return new;
end $$;
create or replace trigger facturas_inmutables before update or delete on public.facturas for each row execute function public.facturas_inmutables();

create table if not exists public.caja_cierres (
  id uuid primary key default gen_random_uuid(),
  dia date not null, staff_id uuid references public.staff(id) on delete set null,
  fondo numeric default 0, efectivo_esperado numeric default 0, efectivo_contado numeric default 0, diferencia numeric default 0,
  tarjeta numeric default 0, bizum numeric default 0, total numeric default 0, notas text default '', created_at timestamptz default now()
);

create table if not exists public.vet_registros (
  id uuid primary key default gen_random_uuid(),
  mascota_id uuid not null references public.mascotas(id) on delete cascade,
  staff_id uuid references public.staff(id) on delete set null,
  fecha timestamptz not null default now(),
  tipo text not null default 'consulta' check (tipo in ('consulta','vacuna','desparasitacion','tratamiento','cirugia','analitica','nota')),
  motivo text default '', anamnesis text default '', exploracion text default '', diagnostico text default '', tratamiento text default '',
  peso numeric, temperatura numeric, producto text default '', lote text default '', proxima date, proxima_que text default '',
  medicamentos jsonb default '[]', cita_id uuid references public.citas(id) on delete set null,
  created_at timestamptz default now(), updated_at timestamptz default now()
);
create index if not exists vet_mascota_idx on public.vet_registros(mascota_id);
create index if not exists vet_proxima_idx on public.vet_registros(proxima);

alter table public.empresa enable row level security;
alter table public.productos enable row level security;
alter table public.stock_movs enable row level security;
alter table public.facturas enable row level security;
alter table public.caja_cierres enable row level security;
alter table public.vet_registros enable row level security;
create policy empresa_read on public.empresa for select to authenticated using (public.is_staff());
create policy empresa_admin on public.empresa for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy productos_read on public.productos for select to authenticated using (public.is_staff());
create policy productos_write on public.productos for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy stock_read on public.stock_movs for select to authenticated using (public.is_staff());
create policy stock_ins on public.stock_movs for insert to authenticated with check (public.is_staff());
create policy facturas_read on public.facturas for select to authenticated using (public.is_staff());
create policy cierres_all on public.caja_cierres for all to authenticated using (public.is_staff()) with check (public.is_staff());
create policy vet_all on public.vet_registros for all to authenticated using (public.is_staff()) with check (public.is_staff());
grant select, update on public.empresa to authenticated;
grant select, insert, update, delete on public.productos, public.caja_cierres, public.vet_registros to authenticated;
grant select, insert on public.stock_movs to authenticated;
grant select on public.facturas to authenticated;
grant all on public.empresa, public.productos, public.stock_movs, public.facturas, public.caja_cierres, public.vet_registros to service_role;

create or replace function public.emitir_factura(p jsonb) returns public.facturas
language plpgsql security definer set search_path = public, extensions set timezone = 'Europe/Madrid' as $$
declare
  e public.empresa; me public.staff; f public.facturas; prev text; l jsonb; imp numeric; base numeric; ln jsonb := '[]'; des jsonb := '{}';
  t_total numeric := 0; t_base numeric := 0; k text; serie text; tipo text; num int; numc text; fh text; fexp text; cad text; signo int := 1; orig public.facturas;
  pag numeric := 0;
begin
  select * into me from staff where user_id = auth.uid() and activo; if not found then raise exception 'Sin permiso'; end if;
  select * into e from empresa where id = 1;
  if coalesce(e.nif,'') = '' or coalesce(e.razon,'') = '' then raise exception 'Faltan la razón social y el NIF de la empresa (Ajustes)'; end if;
  if jsonb_array_length(coalesce(p->'lineas','[]')) = 0 then raise exception 'El ticket no tiene líneas'; end if;
  if p ? 'rectifica_id' and p->>'rectifica_id' is not null then
    select * into orig from facturas where id = (p->>'rectifica_id')::uuid; if not found then raise exception 'Factura original no encontrada'; end if;
    signo := -1; tipo := case when orig.tipo in ('F1','R1') then 'R1' else 'R5' end; serie := 'R' || to_char(now(),'YYYY');
  elsif coalesce(p->>'completa','false') = 'true' then
    if coalesce(p->>'cliente_nif','') = '' or coalesce(p->>'cliente_nombre','') = '' then raise exception 'La factura completa necesita nombre y NIF del cliente'; end if;
    tipo := 'F1'; serie := 'F' || to_char(now(),'YYYY');
  else tipo := 'F2'; serie := 'T' || to_char(now(),'YYYY'); end if;
  for l in select * from jsonb_array_elements(p->'lineas') loop
    imp := round(signo * abs((l->>'cantidad')::numeric) * (l->>'precio')::numeric * (1 - coalesce((l->>'dto')::numeric,0)/100), 2);
    base := round(imp / (1 + (l->>'iva')::numeric/100), 2);
    k := (l->>'iva')::numeric::text;
    des := jsonb_set(des, array[k], jsonb_build_object('iva',(l->>'iva')::numeric,'base',coalesce((des->k->>'base')::numeric,0)+base,'cuota',coalesce((des->k->>'cuota')::numeric,0)+(imp-base)));
    ln := ln || jsonb_build_object('tipo',l->>'tipo','ref_id',l->>'ref_id','nombre',l->>'nombre','cantidad',signo*abs((l->>'cantidad')::numeric),'precio',(l->>'precio')::numeric,'iva',(l->>'iva')::numeric,'dto',coalesce((l->>'dto')::numeric,0),'importe',imp,'star',l->'star');
    t_total := t_total + imp; t_base := t_base + base;
  end loop;
  select coalesce(sum((x->>'importe')::numeric),0) into pag from jsonb_array_elements(coalesce(p->'pagos','[]')) x;
  if round(pag,2) <> round(t_total,2) then raise exception 'Los pagos (%) no suman el total (%)', pag, t_total; end if;
  perform pg_advisory_xact_lock(hashtext('doogsy_facturas'));
  select coalesce(max(numero),0)+1 into num from facturas where facturas.serie = emitir_factura.serie;
  numc := serie || '-' || lpad(num::text,6,'0');
  select huella into prev from facturas order by created_at desc, numero desc limit 1;
  fh := to_char(now(),'YYYY-MM-DD"T"HH24:MI:SSTZH:TZM'); fexp := to_char(now(),'DD-MM-YYYY');
  cad := 'IDEmisorFactura=' || upper(e.nif) || '&NumSerieFactura=' || numc || '&FechaExpedicionFactura=' || fexp || '&TipoFactura=' || tipo
      || '&CuotaTotal=' || to_char(t_total - t_base,'FM999999990.00') || '&ImporteTotal=' || to_char(t_total,'FM999999990.00')
      || '&Huella=' || coalesce(prev,'') || '&FechaHoraHusoGenRegistro=' || fh;
  insert into facturas(serie,numero,num_completo,tipo,cliente_id,cliente_nombre,cliente_nif,cliente_dir,lineas,desglose,base_total,cuota_total,total,pagos,staff_id,cita_id,rectifica_id,emisor_nif,emisor_razon,fecha_hora_huso,huella_anterior,huella,cadena,qr_url)
  values (serie,num,numc,tipo,nullif(p->>'cliente_id','')::uuid,coalesce(p->>'cliente_nombre',''),upper(coalesce(p->>'cliente_nif','')),coalesce(p->>'cliente_dir',''),ln,des,t_base,t_total-t_base,t_total,coalesce(p->'pagos','[]'),me.id,nullif(p->>'cita_id','')::uuid,nullif(p->>'rectifica_id','')::uuid,upper(e.nif),e.razon,fh,coalesce(prev,''),
    upper(encode(digest(cad,'sha256'),'hex')),cad,
    'https://www2.agenciatributaria.gob.es/wlpl/TIKE-CONT/ValidarQR?nif=' || upper(e.nif) || '&numserie=' || replace(numc,'-','%2D') || '&fecha=' || fexp || '&importe=' || to_char(t_total,'FM999999990.00'))
  returning * into f;
  for l in select * from jsonb_array_elements(ln) loop
    if l->>'tipo' = 'producto' and coalesce(l->>'ref_id','') <> '' then
      update productos set stock = stock - (l->>'cantidad')::numeric where id = (l->>'ref_id')::uuid and controla_stock;
      insert into stock_movs(producto_id,cantidad,motivo,ref,staff_id) values ((l->>'ref_id')::uuid, -(l->>'cantidad')::numeric, case when signo<0 then 'devolucion' else 'venta' end, numc, me.id);
    end if;
  end loop;
  if f.cita_id is not null then update citas set factura_id = f.id, estado = case when estado in ('pendiente','confirmada','en_curso') then 'terminada' else estado end where id = f.cita_id; end if;
  return f;
end $$;
revoke all on function public.emitir_factura(jsonb) from public, anon;
grant execute on function public.emitir_factura(jsonb) to authenticated;
