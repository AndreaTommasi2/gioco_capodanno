-- Il Processo dell'Anno: schema Supabase.
-- Incolla tutto nell'SQL Editor e premi Run. Si puo' rieseguire senza perdere dati.
--
-- Le tabelle hanno RLS attiva e NESSUNA policy: con la chiave pubblica non si
-- leggono ne' si scrivono direttamente. L'unico accesso sono le funzioni cap_*,
-- che controllano il segreto della Regia o il token del giocatore.

create table if not exists public.cap_rooms (
  code        text primary key,
  secret      uuid not null default gen_random_uuid(),
  state       jsonb not null,
  private     jsonb not null default '{}'::jsonb,
  version     integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.cap_players (
  id          uuid primary key default gen_random_uuid(),
  room_code   text not null references public.cap_rooms(code) on delete cascade,
  name        text not null,
  seat        integer not null,
  token       uuid default gen_random_uuid(),
  anecdote    jsonb,
  created_at  timestamptz not null default now(),
  unique (room_code, seat)
);
create unique index if not exists cap_players_name
  on public.cap_players (room_code, lower(name));

create table if not exists public.cap_submissions (
  player_id   uuid not null references public.cap_players(id) on delete cascade,
  room_code   text not null references public.cap_rooms(code) on delete cascade,
  round_key   text not null,
  kind        text not null,
  payload     jsonb not null,
  created_at  timestamptz not null default now(),
  primary key (player_id, round_key, kind)
);
create index if not exists cap_submissions_round
  on public.cap_submissions (room_code, round_key);

alter table public.cap_rooms       enable row level security;
alter table public.cap_players     enable row level security;
alter table public.cap_submissions enable row level security;
revoke all on public.cap_rooms, public.cap_players, public.cap_submissions from anon, authenticated;

-- ---------- Stanza ----------

create or replace function public.cap_create_room(p_state jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  alphabet constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
  v_secret uuid;
begin
  for attempt in 1..20 loop
    select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '')
      into v_code from generate_series(1, 4);
    insert into cap_rooms (code, state) values (v_code, p_state)
      on conflict (code) do nothing
      returning secret into v_secret;
    if v_secret is not null then
      return jsonb_build_object('code', v_code, 'secret', v_secret);
    end if;
  end loop;
  raise exception 'NO_CODE';
end $$;

create or replace function public.cap_get_room(p_code text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_state jsonb;
begin
  select state into v_state from cap_rooms where code = p_code;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;
  return v_state;
end $$;

-- ---------- Giocatori ----------

create or replace function public.cap_join_room(p_code text, p_name text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_name text := left(trim(p_name), 16);
  v_seat integer;
  v_player cap_players;
begin
  if v_name = '' then raise exception 'BAD_NAME'; end if;
  -- Il lock sulla stanza evita che due ingressi simultanei prendano lo stesso posto.
  perform 1 from cap_rooms where code = p_code for update;
  if not found then raise exception 'ROOM_NOT_FOUND'; end if;

  select * into v_player from cap_players
    where room_code = p_code and lower(name) = lower(v_name);
  if found then
    -- Posto liberato dalla Regia: chi rientra con lo stesso nome lo riprende.
    if v_player.token is not null then raise exception 'NAME_TAKEN'; end if;
    update cap_players set token = gen_random_uuid() where id = v_player.id returning * into v_player;
  else
    select s into v_seat from generate_series(0, 3) s
      where not exists (select 1 from cap_players where room_code = p_code and seat = s)
      order by s limit 1;
    if v_seat is null then raise exception 'ROOM_FULL'; end if;
    insert into cap_players (room_code, name, seat) values (p_code, v_name, v_seat)
      returning * into v_player;
  end if;
  return jsonb_build_object('code', p_code, 'id', v_player.id, 'token', v_player.token, 'name', v_player.name);
end $$;

create or replace function public.cap_save_anecdote(p_id uuid, p_token uuid, p_anecdote jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if length(p_anecdote::text) > 2000 then raise exception 'TOO_LONG'; end if;
  update cap_players set anecdote = p_anecdote where id = p_id and token = p_token;
  if not found then raise exception 'BAD_PLAYER'; end if;
end $$;

create or replace function public.cap_submit(
  p_id uuid, p_token uuid, p_round_key text, p_kind text, p_payload jsonb)
returns void language plpgsql security definer set search_path = public as $$
declare v_room text;
begin
  if length(p_payload::text) > 2000 then raise exception 'TOO_LONG'; end if;
  select room_code into v_room from cap_players where id = p_id and token = p_token;
  if not found then raise exception 'BAD_PLAYER'; end if;
  insert into cap_submissions (player_id, room_code, round_key, kind, payload)
    values (p_id, v_room, p_round_key, p_kind, p_payload)
    on conflict (player_id, round_key, kind)
    do update set payload = excluded.payload, created_at = now();
end $$;

-- ---------- Regia ----------

create or replace function public.cap_check_host(p_code text, p_secret uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform 1 from cap_rooms where code = p_code and secret = p_secret;
  if not found then raise exception 'BAD_HOST'; end if;
end $$;

create or replace function public.cap_host_load(p_code text, p_secret uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform cap_check_host(p_code, p_secret);
  return (select jsonb_build_object(
    'state', r.state,
    'private', r.private,
    'players', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'seat', p.seat, 'anecdote', p.anecdote) order by p.seat)
      from cap_players p where p.room_code = r.code), '[]'::jsonb))
    from cap_rooms r where r.code = p_code);
end $$;

create or replace function public.cap_host_submissions(p_code text, p_secret uuid, p_round_key text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  perform cap_check_host(p_code, p_secret);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'playerId', player_id, 'kind', kind, 'payload', payload) order by created_at)
    from cap_submissions where room_code = p_code and round_key = p_round_key), '[]'::jsonb);
end $$;

-- Restituisce false se sul DB c'e' gia' una versione piu' recente.
create or replace function public.cap_host_save(
  p_code text, p_secret uuid, p_version integer, p_state jsonb, p_private jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  perform cap_check_host(p_code, p_secret);
  update cap_rooms
    set state = p_state, private = p_private, version = p_version, updated_at = now()
    where code = p_code and version <= p_version;
  return found;
end $$;

-- p_remove = true elimina il giocatore (lobby); false libera solo il telefono,
-- cosi' puo' rientrare da un altro dispositivo con lo stesso nome.
create or replace function public.cap_host_release(
  p_code text, p_secret uuid, p_player uuid, p_remove boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform cap_check_host(p_code, p_secret);
  if p_remove then
    delete from cap_players where id = p_player and room_code = p_code;
  else
    update cap_players set token = null where id = p_player and room_code = p_code;
  end if;
end $$;

grant execute on function
  public.cap_create_room(jsonb),
  public.cap_get_room(text),
  public.cap_join_room(text, text),
  public.cap_save_anecdote(uuid, uuid, jsonb),
  public.cap_submit(uuid, uuid, text, text, jsonb),
  public.cap_host_load(text, uuid),
  public.cap_host_submissions(text, uuid, text),
  public.cap_host_save(text, uuid, integer, jsonb, jsonb),
  public.cap_host_release(text, uuid, uuid, boolean)
to anon, authenticated;

-- A festa finita, per cancellare tutte le stanze e gli aneddoti:
--   delete from public.cap_rooms;
