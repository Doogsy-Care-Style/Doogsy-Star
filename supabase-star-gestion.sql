-- Doogsy · enlace Cliente Star → Gestión.
-- Cada alta nueva de la app Star (tabla subs) crea o actualiza sola el cliente y su mascota en Gestión y los deja unidos a la suscripción.
-- Busca al cliente por móvil (9 cifras) o email; si no existe, lo crea. La mascota se busca por nombre dentro del cliente.
-- Un cliente con dos perros Star tiene dos suscripciones: cada mascota guarda la suya (mascotas.star_sub); clientes.star_sub es la principal.
-- Aplicado el 29/12/2026.

alter table public.mascotas add column if not exists star_sub uuid references public.subs(id) on delete set null;
create index if not exists mascotas_star_sub_idx on public.mascotas(star_sub);

create or replace function public.subs_a_gestion() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o jsonb := coalesce(new.data->'owner', '{}'::jsonb);
  v_tel text := right(regexp_replace(coalesce(o->>'tel',''), '\D', '', 'g'), 9);
  v_em text := lower(trim(coalesce(o->>'mail','')));
  v_dog text := trim(coalesce(new.data->>'dog',''));
  cid uuid; mid uuid; actual uuid;
begin
  if coalesce(new.data->>'status','') in ('baja','cancelada') then return new; end if;
  if length(v_tel) <> 9 and v_em = '' then return new; end if;
  select id, star_sub into cid, actual from clientes
   where (length(v_tel) = 9 and right(regexp_replace(coalesce(tel,''), '\D', '', 'g'), 9) = v_tel)
      or (v_em <> '' and lower(coalesce(email,'')) = v_em)
   order by created_at limit 1;
  if cid is null then
    insert into clientes(nombre, apellidos, tel, email, dni, direccion, cp, ciudad, origen, star_sub, whatsapp)
    values (coalesce(o->>'name',''), coalesce(o->>'last',''), nullif(v_tel,''), nullif(v_em,''), upper(coalesce(o->>'nif','')),
            coalesce(o->>'addr',''), coalesce(o->>'cp',''), trim(both ', ' from coalesce(o->>'city','') || coalesce(', ' || nullif(o->>'prov',''), ''))
            , 'star', new.id, true)
    returning id into cid;
  else
    update clientes set
      star_sub = case when actual is null or exists (select 1 from subs s where s.id = actual and coalesce(s.data->>'status','') in ('baja','cancelada')) then new.id else star_sub end,
      email = coalesce(nullif(email,''), nullif(v_em,'')),
      tel = coalesce(nullif(tel,''), nullif(v_tel,'')),
      dni = coalesce(nullif(dni,''), nullif(upper(o->>'nif'),'')),
      direccion = coalesce(nullif(direccion,''), nullif(o->>'addr','')),
      cp = coalesce(nullif(cp,''), nullif(o->>'cp','')),
      ciudad = coalesce(nullif(ciudad,''), nullif(o->>'city','')),
      updated_at = now()
    where id = cid;
  end if;
  if v_dog <> '' then
    select id into mid from mascotas where cliente_id = cid and lower(nombre) = lower(v_dog) order by created_at limit 1;
    if mid is null then
      insert into mascotas(cliente_id, nombre, especie, peso, nacimiento, pelo, activo, star_sub, origen)
      values (cid, v_dog, 'perro', nullif(new.data->>'kg','')::numeric, nullif(new.data->>'birthday','')::date, coalesce(new.data->>'coat',''), true, new.id, 'star');
    else
      update mascotas set star_sub = new.id, peso = coalesce(nullif(new.data->>'kg','')::numeric, peso),
        nacimiento = coalesce(nacimiento, nullif(new.data->>'birthday','')::date), activo = true, updated_at = now() where id = mid;
    end if;
  end if;
  return new;
exception when others then
  -- nunca se pierde un alta Star por un fallo al copiarla a Gestión
  raise warning 'subs_a_gestion: %', sqlerrm;
  return new;
end $$;
revoke all on function public.subs_a_gestion() from public, anon, authenticated;
drop trigger if exists subs_a_gestion on public.subs;
create trigger subs_a_gestion after insert on public.subs for each row execute function public.subs_a_gestion();
