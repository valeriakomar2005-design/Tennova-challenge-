-- =====================================================================
-- TENNOVA CHALLENGE — base de dados (Supabase / PostgreSQL)
-- Cola este ficheiro inteiro no "SQL Editor" do Supabase e carrega em Run.
-- Corre-o UMA vez num projeto novo.
--
-- Regras principais:
--  * Contas novas ficam "por verificar" até o treinador as aprovar.
--  * Resultados só contam depois de confirmados pelos dois atletas
--    (ou validados pelo treinador).
--  * Qualquer atleta pode denunciar um resultado; o treinador decide e
--    pode anulá-lo (o nível e os pontos são repostos).
--  * Perfis podem ser públicos ou privados. Email e data de nascimento
--    nunca são mostrados a outros atletas.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tabelas
-- ---------------------------------------------------------------------

create table public.profiles (
  id                   uuid primary key references auth.users on delete cascade,
  name                 text not null default 'Atleta',
  turma                text not null default 'Sem turma' check (char_length(turma) <= 160),  -- várias turmas separadas por ", "
  birth_date           date,                                   -- privado
  level                numeric(3,2) not null default 3.00 check (level between 1 and 7),
  points               int  not null default 0,
  wins                 int  not null default 0,
  losses               int  not null default 0,
  availability         text not null default '',               -- só visível em perfis públicos
  avatar_url           text,
  visibility           text not null default 'public' check (visibility in ('public', 'private')),
  verified             boolean not null default false,         -- aprovado pelo treinador
  status               text not null default 'active' check (status in ('active', 'suspended')),
  is_admin             boolean not null default false,
  is_player            boolean not null default true,              -- false = treinador que só observa (fora dos rankings)
  ladder_pos           int,                                    -- lugar na ladder (1 = topo); null = fora
  last_played_at       timestamptz,                            -- último jogo confirmado
  ladder_decay_at      timestamptz,                            -- última descida por inatividade (ou entrada na ladder)
  privacy_accepted_at  timestamptz,
  level_answers        jsonb,                                  -- respostas do questionário de nível (só o treinador vê)
  created_at           timestamptz not null default now()
);

create table public.matches (
  id                uuid primary key default gen_random_uuid(),
  challenger        uuid not null references public.profiles on delete cascade,
  opponent          uuid not null references public.profiles on delete cascade,
  scheduled_at      timestamptz,
  place             text not null default '',
  message           text not null default '',
  status            text not null default 'pending'
                    check (status in ('pending', 'accepted', 'declined', 'cancelled', 'played', 'annulled')),
  score             text,            -- sempre na ordem desafiante-adversário, ex.: "6-4 3-6 7-5"
  winner            uuid references public.profiles on delete set null,
  reported_by       uuid references public.profiles on delete set null,
  reported_at       timestamptz,
  played_at         timestamptz,
  delta_challenger  numeric(4,2),
  delta_opponent    numeric(4,2),
  points_challenger int,
  points_opponent   int,
  cancelled_by      uuid references public.profiles on delete set null,
  cancelled_at      timestamptz,
  cancel_reason     text,
  injury            boolean not null default false,   -- cancelado por lesão (não conta como desistência)
  walkover          boolean not null default false,   -- torneio: vitória por falta de comparência (W.O.)
  annulled_at       timestamptz,
  ladder            boolean not null default false,   -- desafio da ladder (a quem está acima)
  respond_by        timestamptz,                      -- ladder: prazo para aceitar (depois disso perde o lugar)
  forfeit           boolean not null default false,   -- ladder: lugar perdido por recusa ou falta de resposta
  ladder_from       int,                              -- lugar do desafiante antes de subir
  ladder_to         int,                              -- lugar que conquistou
  tournament_id     uuid,                             -- jogo de torneio (ver tabela tournaments)
  t_round           int,
  t_slot            int,
  created_at        timestamptz not null default now(),
  check (challenger <> opponent)
);
create index matches_challenger_idx on public.matches (challenger);
create index matches_opponent_idx   on public.matches (opponent);
create index matches_played_idx     on public.matches (status, played_at);

-- Evolução: nível, pontos e lugar na ladder depois de cada jogo
create table public.level_history (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  level       numeric(3,2) not null,
  points      int,
  ladder_pos  int,
  created_at  timestamptz not null default now()
);

-- Comunidade: "estou disponível, quem quer jogar?"
create table public.posts (
  id          bigint generated always as identity primary key,
  author      uuid not null default auth.uid() references public.profiles on delete cascade,
  body        text not null check (length(trim(body)) between 3 and 280),
  play_at     timestamptz,                -- "Open to Play": das...
  play_until  timestamptz,                -- ...até
  created_at  timestamptz not null default now()
);
create index posts_created_idx on public.posts (created_at desc);
create index level_history_user_idx on public.level_history (user_id, created_at);

create table public.notifications (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.profiles on delete cascade,
  kind        text not null,
  body        text not null,
  match_id    uuid references public.matches on delete cascade,
  read        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);

-- Denúncias de resultados incorretos
create table public.reports (
  id           bigint generated always as identity primary key,
  match_id     uuid not null references public.matches on delete cascade,
  reporter     uuid not null references public.profiles on delete cascade,
  reason       text not null,
  status       text not null default 'open' check (status in ('open', 'dismissed', 'annulled')),
  resolved_by  uuid references public.profiles on delete set null,
  resolved_at  timestamptz,
  created_at   timestamptz not null default now()
);

-- Torneios internos (eliminatórias até à final)
create table public.tournaments (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (length(trim(name)) between 3 and 80),
  starts_on    date,
  max_players  int not null default 16 check (max_players between 2 and 64),
  status       text not null default 'open' check (status in ('open', 'running', 'finished')),
  rounds       int,
  winner       uuid references public.profiles on delete set null,
  created_at   timestamptz not null default now()
);
create table public.tournament_players (
  tournament_id  uuid not null references public.tournaments on delete cascade,
  user_id        uuid not null references public.profiles on delete cascade,
  seed           int,
  joined_at      timestamptz not null default now(),
  primary key (tournament_id, user_id)
);
-- Quadro: cada posição (ronda, posição) com os dois atletas e o vencedor
create table public.bracket (
  tournament_id  uuid not null references public.tournaments on delete cascade,
  round          int not null,
  slot           int not null,
  p1             uuid references public.profiles on delete set null,
  p2             uuid references public.profiles on delete set null,
  match_id       uuid references public.matches on delete set null,
  winner         uuid references public.profiles on delete set null,
  primary key (tournament_id, round, slot)
);
alter table public.matches add constraint matches_tournament_fk
  foreign key (tournament_id) references public.tournaments on delete set null;

-- Adversários favoritos
create table public.favorites (
  user_id     uuid not null default auth.uid() references public.profiles on delete cascade,
  fav_id      uuid not null references public.profiles on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (user_id, fav_id),
  check (user_id <> fav_id)
);

-- Chat de cada jogo (só os dois atletas)
create table public.messages (
  id          bigint generated always as identity primary key,
  match_id    uuid not null references public.matches on delete cascade,
  sender      uuid not null default auth.uid() references public.profiles on delete cascade,
  body        text not null check (length(trim(body)) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index messages_match_idx on public.messages (match_id, created_at);

create table public.raffles (
  month     date primary key,          -- 1 de janeiro do ano do sorteio
  winner    uuid references public.profiles on delete set null,
  entrants  int not null,
  drawn_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Funções auxiliares (internas)
-- ---------------------------------------------------------------------

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin and status = 'active' from profiles where id = auth.uid()), false);
$$;

create or replace function public.is_public(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select visibility = 'public' from profiles where id = p_user), false);
$$;

create or replace function public.notify(p_user uuid, p_kind text, p_body text, p_match uuid)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, body, match_id) values (p_user, p_kind, p_body, p_match);
$$;

create or replace function public.notify_admins(p_kind text, p_body text, p_match uuid)
returns void language sql security definer set search_path = public as $$
  insert into notifications (user_id, kind, body, match_id)
  select id, p_kind, p_body, p_match from profiles where is_admin and status = 'active';
$$;

-- Só atletas verificados e ativos podem jogar
create or replace function public.ensure_can_play(p_user uuid) returns void
language plpgsql stable security definer set search_path = public as $$
declare
  p profiles;
begin
  select * into p from profiles where id = p_user;
  if p.id is null then raise exception 'Atleta não encontrado.'; end if;
  if p.status <> 'active' then
    raise exception '%', case when p_user = auth.uid() then 'A tua conta está suspensa.' else p.name || ' tem a conta suspensa.' end;
  end if;
  if not p.verified then
    raise exception '%', case when p_user = auth.uid()
      then 'A tua conta ainda não foi aprovada pelo treinador.'
      else p.name || ' ainda não foi aprovado pelo treinador.' end;
  end if;
  if not p.is_player then
    raise exception '%', case when p_user = auth.uid()
      then 'A tua conta está em modo "só observo". Ativa "Também jogo" na Área do treinador.'
      else p.name || ' não está a jogar.' end;
  end if;
end $$;

create or replace function public.can_play(p_user uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select verified and status = 'active' and is_player from profiles where id = p_user), false);
$$;

-- Ladder: mover um atleta para outro lugar (os do meio deslizam um lugar)
create or replace function public.ladder_move(p_user uuid, p_to int)
returns void language plpgsql security definer set search_path = public as $$
declare
  cur int;
begin
  select ladder_pos into cur from profiles where id = p_user for update;
  if cur is null or p_to is null then return; end if;
  p_to := greatest(1, least(p_to, (select max(ladder_pos) from profiles)));
  if cur = p_to then return; end if;
  update profiles set ladder_pos = null where id = p_user;
  if p_to < cur then
    update profiles set ladder_pos = ladder_pos + 1 where ladder_pos >= p_to and ladder_pos < cur;
  else
    update profiles set ladder_pos = ladder_pos - 1 where ladder_pos > cur and ladder_pos <= p_to;
  end if;
  update profiles set ladder_pos = p_to where id = p_user;
end $$;

-- Ladder: entrar (no fim) ou sair (os de baixo sobem um lugar)
create or replace function public.ladder_join(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  lvl numeric;
  pos int;
begin
  -- Entra logo acima de todos os que têm nível mais baixo
  if (select ladder_pos is not null or not is_player from profiles where id = p_user) then return; end if;
  select level into lvl from profiles where id = p_user;
  select count(*) + 1 into pos from profiles where ladder_pos is not null and level >= lvl;
  update profiles set ladder_pos = ladder_pos + 1 where ladder_pos >= pos;
  update profiles set ladder_pos = pos, ladder_decay_at = now() where id = p_user;
end $$;

-- Divisões TENNOVA LEAGUES (0 = Elite, 1 = Pro, 2 = Rising, 3 = Starter).
-- Se mudares os níveis em config.js (LEAGUES), muda-os também aqui.
create or replace function public.league_idx(p_level numeric) returns int
language sql immutable set search_path = public as $$
  select case when p_level >= 5 then 0 when p_level >= 4 then 1 when p_level >= 3 then 2 else 3 end;
$$;
create or replace function public.ladder_leave(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  cur int;
begin
  select ladder_pos into cur from profiles where id = p_user for update;
  if cur is null then return; end if;
  update profiles set ladder_pos = null where id = p_user;
  update profiles set ladder_pos = ladder_pos - 1 where ladder_pos > cur;
end $$;

-- Cria o perfil quando alguém se regista
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  lvl numeric;
  bd  date;
  nm  text;
begin
  begin lvl := (new.raw_user_meta_data->>'level')::numeric; exception when others then lvl := null; end;
  lvl := least(7, greatest(1, coalesce(lvl, 3)));
  begin bd := nullif(new.raw_user_meta_data->>'birth_date', '')::date; exception when others then bd := null; end;
  nm := left(coalesce(nullif(trim(new.raw_user_meta_data->>'name'), ''), 'Atleta'), 60);

  insert into profiles (id, name, turma, birth_date, level, privacy_accepted_at, level_answers)
  values (
    new.id, nm,
    left(coalesce(nullif(trim(new.raw_user_meta_data->>'turma'), ''), 'Sem turma'), 160),
    bd, lvl,
    case when new.raw_user_meta_data->>'privacy_accepted' = 'true' then now() end,
    case when jsonb_typeof(new.raw_user_meta_data->'level_answers') = 'object' then new.raw_user_meta_data->'level_answers' end
  );
  insert into level_history (user_id, level) values (new.id, lvl);
  perform notify_admins('signup', 'Nova conta à espera de verificação: ' || nm || '.', null);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- Leitura de dados pessoais (respeita perfis privados)
-- ---------------------------------------------------------------------

-- Idade e disponibilidade: só de perfis públicos (ou o próprio, ou o treinador)
create or replace function public.profile_details()
returns table (id uuid, age int, availability text)
language sql stable security definer set search_path = public as $$
  select p.id,
         case when p.birth_date is null then null
              else extract(year from age(current_date, p.birth_date))::int end,
         p.availability
  from profiles p
  where auth.uid() is not null
    and (p.visibility = 'public' or p.id = auth.uid() or is_admin());
$$;

-- Dados privados do próprio atleta
create or replace function public.my_private()
returns table (birth_date date, availability text, privacy_accepted_at timestamptz)
language sql stable security definer set search_path = public as $$
  select birth_date, availability, privacy_accepted_at from profiles where id = auth.uid();
$$;

-- ---------------------------------------------------------------------
-- Ações dos atletas (o site só altera dados através destas funções)
-- ---------------------------------------------------------------------

create or replace function public.create_challenge(
  p_opponent uuid, p_when timestamptz, p_place text, p_message text, p_ladder boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  mid uuid;
  my_name text;
  my_pos int;
  their_pos int;
begin
  if me is null then raise exception 'Sessão inválida. Entra outra vez.'; end if;
  if p_opponent = me then raise exception 'Não te podes desafiar a ti próprio.'; end if;
  perform ensure_can_play(me);
  perform ensure_can_play(p_opponent);
  if p_ladder then
    select ladder_pos into my_pos from profiles where id = me;
    select ladder_pos into their_pos from profiles where id = p_opponent;
    if my_pos is null or their_pos is null then raise exception 'Os dois atletas têm de estar na escada.'; end if;
    if their_pos >= my_pos then raise exception 'Na escada só podes desafiar quem está acima de ti.'; end if;
    if my_pos - their_pos > 3 then raise exception 'Na escada só podes desafiar até 3 lugares acima.'; end if;
    if exists (
      select 1 from matches
      where ladder and status in ('pending', 'accepted', 'played')
        and coalesce(played_at, created_at) > now() - interval '14 days'
        and ((challenger = me and opponent = p_opponent) or (challenger = p_opponent and opponent = me))
    ) then
      raise exception 'Já jogaram um contra o outro na escada nas últimas 2 semanas. Desafia outra pessoa!';
    end if;
  end if;
  if p_when is not null and p_when < now() - interval '1 hour' then
    raise exception 'Escolhe uma data no futuro.';
  end if;
  if exists (
    select 1 from matches
    where status in ('pending', 'accepted')
      and ((challenger = me and opponent = p_opponent) or (challenger = p_opponent and opponent = me))
  ) then
    raise exception 'Já tens um jogo pendente ou marcado com este atleta.';
  end if;

  insert into matches (challenger, opponent, scheduled_at, place, message, ladder, respond_by)
  values (me, p_opponent, p_when, left(coalesce(p_place, ''), 80), left(coalesce(p_message, ''), 280), coalesce(p_ladder, false),
          case when p_ladder then now() + interval '5 days' end)
  returning id into mid;

  select name into my_name from profiles where id = me;
  perform notify(p_opponent, 'challenge',
    my_name || case when p_ladder then ' desafiou-te na escada! Tens 5 dias para responder: se não responderes, perdes o lugar (recusar não tem penalização).'
                    else ' desafiou-te para um jogo.' end, mid);
  return mid;
end $$;

-- Ladder: o desafiado não respondeu em 5 dias -> o desafiante fica com o lugar (recusar não tem penalização)
create or replace function public.ladder_forfeit(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  pa int;
  pb int;
  cname text;
begin
  select * into m from matches where id = p_match for update;
  if m.status <> 'pending' or not m.ladder then return; end if;
  select ladder_pos into pa from profiles where id = m.challenger;
  select ladder_pos into pb from profiles where id = m.opponent;
  update matches set status = 'declined', forfeit = true where id = p_match;
  if pa is not null and pb is not null and pa > pb then
    update matches set ladder_from = pa, ladder_to = pb where id = p_match;
    perform ladder_move(m.challenger, pb);
    select name into cname from profiles where id = m.challenger;
    perform notify(m.challenger, 'ladder', 'O desafio da escada ficou sem resposta: ficaste com o ' || pb || 'º lugar!', p_match);
    perform notify(m.opponent, 'ladder', 'Perdeste o ' || pb || 'º lugar da escada para ' || cname || ' por não responderes ao desafio em 5 dias.', p_match);
  end if;
end $$;

create or replace function public.respond_challenge(p_match uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  my_name text;
begin
  select * into m from matches where id = p_match for update;
  if m.id is null or m.opponent <> auth.uid() then raise exception 'Desafio não encontrado.'; end if;
  if m.status <> 'pending' then raise exception 'Este desafio já foi respondido.'; end if;
  if p_accept then perform ensure_can_play(auth.uid()); end if;

  update matches set status = case when p_accept then 'accepted' else 'declined' end where id = p_match;
  select name into my_name from profiles where id = auth.uid();
  perform notify(m.challenger, 'response',
    my_name || case when p_accept then ' aceitou o teu desafio.' else ' recusou o teu desafio.' end, p_match);
end $$;

-- Cancelar um jogo (fica no histórico com quem cancelou e o motivo)
create or replace function public.cancel_match(p_match uuid, p_reason text, p_injury boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  who text;
begin
  select * into m from matches where id = p_match for update;
  if m.id is null or (auth.uid() not in (m.challenger, m.opponent) and not is_admin()) then
    raise exception 'Jogo não encontrado.';
  end if;
  if m.status not in ('pending', 'accepted') or m.score is not null then
    raise exception 'Este jogo já não pode ser cancelado.';
  end if;
  if m.status = 'pending' and auth.uid() = m.opponent then
    raise exception 'Usa "Recusar" para responder a um desafio.';
  end if;
  if m.tournament_id is not null and not is_admin() then
    raise exception 'Jogos de torneio não se cancelam. Fala com o treinador.';
  end if;

  update matches
     set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(),
         injury = coalesce(p_injury, false),
         cancel_reason = nullif(left(trim(coalesce(p_reason, case when p_injury then 'Lesão' end, '')), 200), '')
   where id = p_match;

  select name into who from profiles where id = auth.uid();
  if auth.uid() <> m.challenger then
    perform notify(m.challenger, 'cancel', who || case when p_injury then ' lesionou-se e cancelou o jogo. Desafia outra pessoa ou publica no Open to Play.' else ' cancelou o jogo.' end, p_match);
  end if;
  if auth.uid() <> m.opponent then
    perform notify(m.opponent, 'cancel', who || case when p_injury then ' lesionou-se e cancelou o jogo. Desafia outra pessoa ou publica no Open to Play.' else ' cancelou o jogo.' end, p_match);
  end if;
end $$;

-- Adiar: muda dia/hora/campo de um jogo pendente ou marcado (também jogos de torneio)
create or replace function public.reschedule_match(p_match uuid, p_when timestamptz, p_place text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  who text;
  other uuid;
begin
  select * into m from matches where id = p_match for update;
  if m.id is null or (auth.uid() not in (m.challenger, m.opponent) and not is_admin()) then
    raise exception 'Jogo não encontrado.';
  end if;
  if m.status not in ('pending', 'accepted') or m.score is not null then
    raise exception 'Este jogo já não pode ser adiado.';
  end if;
  if p_when is null or p_when < now() then raise exception 'Escolhe uma data no futuro.'; end if;
  update matches set scheduled_at = p_when, place = coalesce(nullif(left(trim(coalesce(p_place, '')), 80), ''), place)
   where id = p_match;
  select name into who from profiles where id = auth.uid();
  for other in select unnest(array[m.challenger, m.opponent]) loop
    if other <> auth.uid() then
      perform notify(other, 'reschedule', who || ' adiou o jogo para ' ||
        to_char(p_when at time zone 'Europe/Lisbon', 'DD/MM "às" HH24:MI') || '.', p_match);
    end if;
  end loop;
end $$;

-- Torneio: vitória por falta de comparência (W.O.). Não mexe em nível nem pontos.
create or replace function public.admin_walkover(p_match uuid, p_winner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  loser uuid;
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  select * into m from matches where id = p_match for update;
  if m.id is null or m.tournament_id is null then raise exception 'Só jogos de torneio.'; end if;
  if m.status not in ('pending', 'accepted') or m.score is not null then raise exception 'Este jogo já tem resultado.'; end if;
  if p_winner not in (m.challenger, m.opponent) then raise exception 'Vencedor inválido.'; end if;
  loser := case when p_winner = m.challenger then m.opponent else m.challenger end;
  update matches set status = 'cancelled', walkover = true, winner = p_winner, cancelled_by = auth.uid(), cancelled_at = now(),
         cancel_reason = 'W.O. (falta de comparência / lesão)'
   where id = p_match;
  perform t_advance(m.tournament_id, m.t_round, m.t_slot, p_winner);
  perform notify(p_winner, 'tournament', 'Passaste à ronda seguinte por W.O.', p_match);
  perform notify(loser, 'tournament', 'O treinador deu o jogo do torneio por W.O. Rápidas melhoras!', p_match);
end $$;

create or replace function public.report_result(p_match uuid, p_score text, p_winner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  other uuid;
  my_name text;
begin
  select * into m from matches where id = p_match for update;
  if m.id is null or auth.uid() not in (m.challenger, m.opponent) then raise exception 'Jogo não encontrado.'; end if;
  perform ensure_can_play(auth.uid());
  if m.status <> 'accepted' then raise exception 'Só podes registar o resultado de um jogo marcado.'; end if;
  if m.score is not null then raise exception 'O resultado já foi registado. Falta a confirmação.'; end if;
  if p_winner not in (m.challenger, m.opponent) then raise exception 'Vencedor inválido.'; end if;
  if p_score !~ '^[0-9]{1,2}-[0-9]{1,2}( [0-9]{1,2}-[0-9]{1,2}){0,4}$' then
    raise exception 'Resultado inválido.';
  end if;

  update matches
     set score = p_score, winner = p_winner, reported_by = auth.uid(), reported_at = now()
   where id = p_match;

  other := case when auth.uid() = m.challenger then m.opponent else m.challenger end;
  select name into my_name from profiles where id = auth.uid();
  perform notify(other, 'confirm', my_name || ' registou o resultado ' || p_score || '. Confirma-o.', p_match);
end $$;

-- Dois atletas partilham alguma turma? ("Outra / sem turma" não conta como turma comum)
create or replace function public.same_turma(a text, b text)
returns boolean language sql immutable set search_path = public as $$
  select exists (
    select 1 from unnest(string_to_array(coalesce(a, ''), ', ')) x
    where trim(x) not in ('', 'Outra / sem turma', 'Sem turma')
      and trim(x) = any (select trim(y) from unnest(string_to_array(coalesce(b, ''), ', ')) y)
  );
$$;

-- Aplica um resultado confirmado: nível (tipo Elo), pontos, vitórias/derrotas
create or replace function public.apply_result(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  a profiles;
  b profiles;
  ea numeric;
  sa int;
  ka numeric;
  kb numeric;
  la numeric;
  lb numeric;
  bonus int := 0;
  pa int;
  pb int;
begin
  select * into m from matches where id = p_match for update;
  select * into a from profiles where id = m.challenger for update;
  select * into b from profiles where id = m.opponent for update;

  -- Probabilidade esperada de o desafiante ganhar (2 pontos de nível = 10x mais provável)
  ea := 1 / (1 + power(10, (b.level - a.level) / 2.0));
  sa := case when m.winner = m.challenger then 1 else 0 end;
  -- Nível provisório: nos primeiros 5 jogos o nível mexe muito mais, para acertar depressa
  ka := case when a.wins + a.losses < 5 then 0.40 else 0.15 end;
  kb := case when b.wins + b.losses < 5 then 0.40 else 0.15 end;
  la := least(7, greatest(1, a.level + round(ka * (sa - ea), 2)));
  lb := least(7, greatest(1, b.level + round(kb * (ea - sa), 2)));

  -- Bónus: primeiro jogo entre os dois, e jogo entre turmas diferentes
  if not exists (
    select 1 from matches
    where status = 'played' and id <> m.id
      and ((challenger = a.id and opponent = b.id) or (challenger = b.id and opponent = a.id))
  ) then bonus := bonus + 20; end if;
  if not same_turma(a.turma, b.turma) then bonus := bonus + 20; end if;
  -- Jogo entre divisões diferentes: +30 aos dois
  if league_idx(a.level) <> league_idx(b.level) then bonus := bonus + 30; end if;
  pa := bonus + case when sa = 1 then 25 else 10 end;
  pb := bonus + case when sa = 0 then 25 else 10 end;
  -- Surpresa: quem é de uma divisão abaixo e ganha leva +20
  if sa = 1 and league_idx(a.level) > league_idx(b.level) then pa := pa + 20; end if;
  if sa = 0 and league_idx(b.level) > league_idx(a.level) then pb := pb + 20; end if;
  -- Variedade: a partir do 3º jogo com a mesma pessoa em 30 dias, os pontos contam a metade
  if (select count(*) from matches
       where status = 'played' and id <> m.id and played_at > now() - interval '30 days'
         and ((challenger = a.id and opponent = b.id) or (challenger = b.id and opponent = a.id))) >= 2 then
    pa := ceil(pa / 2.0); pb := ceil(pb / 2.0);
  end if;

  update profiles set level = la, points = points + pa, wins = wins + sa, losses = losses + (1 - sa), last_played_at = now() where id = a.id;
  update profiles set level = lb, points = points + pb, wins = wins + (1 - sa), losses = losses + sa, last_played_at = now() where id = b.id;

  update matches set status = 'played', played_at = now(),
         delta_challenger = la - a.level, delta_opponent = lb - b.level,
         points_challenger = pa, points_opponent = pb
   where id = m.id;

  -- Ladder: se o desafiante (abaixo) ganhar, fica com o lugar do adversário
  if m.ladder and sa = 1 and a.ladder_pos is not null and b.ladder_pos is not null
     and a.ladder_pos > b.ladder_pos then
    update matches set ladder_from = a.ladder_pos, ladder_to = b.ladder_pos where id = m.id;
    perform ladder_move(a.id, b.ladder_pos);
    perform notify(a.id, 'ladder', 'Subiste para o ' || b.ladder_pos || 'º lugar da escada!', m.id);
    perform notify(b.id, 'ladder', a.name || ' ficou com o teu lugar na escada. Daqui a 2 semanas podes pedir a desforra.', m.id);
  end if;

  insert into level_history (user_id, level, points, ladder_pos)
  select id, level, points, ladder_pos from profiles where id in (a.id, b.id);
  if m.tournament_id is not null then
    perform t_advance(m.tournament_id, m.t_round, m.t_slot, m.winner);
  end if;
  perform notify(a.id, 'result', 'Resultado confirmado: ' || m.score || '. O teu nível foi atualizado.', m.id);
  perform notify(b.id, 'result', 'Resultado confirmado: ' || m.score || '. O teu nível foi atualizado.', m.id);
end $$;

create or replace function public.confirm_result(p_match uuid, p_agree boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  my_name text;
begin
  select * into m from matches where id = p_match for update;
  if m.id is null or auth.uid() not in (m.challenger, m.opponent) then raise exception 'Jogo não encontrado.'; end if;
  if m.status <> 'accepted' or m.score is null then raise exception 'Não há resultado para confirmar.'; end if;
  if m.reported_by = auth.uid() then raise exception 'É o outro atleta que tem de confirmar.'; end if;

  if p_agree then
    perform apply_result(p_match);
  else
    update matches set score = null, winner = null, reported_by = null, reported_at = null where id = p_match;
    select name into my_name from profiles where id = auth.uid();
    perform notify(m.reported_by, 'dispute',
      my_name || ' não concordou com o resultado. Falem e registem-no outra vez.', p_match);
  end if;
end $$;

-- Denunciar um resultado já confirmado
create or replace function public.report_match(p_match uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  who text;
begin
  select * into m from matches where id = p_match;
  if m.id is null or m.status <> 'played' then raise exception 'Só podes denunciar resultados confirmados.'; end if;
  if auth.uid() not in (m.challenger, m.opponent)
     and not (is_public(m.challenger) and is_public(m.opponent)) then
    raise exception 'Jogo não encontrado.';
  end if;
  perform ensure_can_play(auth.uid());
  if length(trim(coalesce(p_reason, ''))) < 5 then raise exception 'Explica o motivo da denúncia.'; end if;
  if exists (select 1 from reports where match_id = p_match and reporter = auth.uid() and status = 'open') then
    raise exception 'Já denunciaste este resultado. O treinador vai analisar.';
  end if;

  insert into reports (match_id, reporter, reason) values (p_match, auth.uid(), left(trim(p_reason), 500));
  select name into who from profiles where id = auth.uid();
  perform notify_admins('report', who || ' denunciou o resultado de um jogo.', p_match);
end $$;

-- ---------------------------------------------------------------------
-- Funções do treinador / administrador
-- ---------------------------------------------------------------------

create or replace function public.admin_confirm(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  select * into m from matches where id = p_match;
  if m.id is null or m.status <> 'accepted' or m.score is null then
    raise exception 'Não há resultado para validar.';
  end if;
  perform apply_result(p_match);
end $$;

-- Anula um resultado confirmado e repõe nível, pontos, vitórias e derrotas
create or replace function public.annul_match(p_match uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  m matches;
  sa int;
  la numeric;
  lb numeric;
begin
  select * into m from matches where id = p_match for update;
  if m.status <> 'played' then raise exception 'Só se anulam jogos confirmados.'; end if;
  if m.tournament_id is not null then
    raise exception 'Jogos de torneio não se anulam aqui: o vencedor já avançou no quadro.';
  end if;
  sa := case when m.winner = m.challenger then 1 else 0 end;

  update profiles set level = least(7, greatest(1, level - coalesce(m.delta_challenger, 0))),
         points = greatest(0, points - coalesce(m.points_challenger, 0)),
         wins = greatest(0, wins - sa), losses = greatest(0, losses - (1 - sa))
   where id = m.challenger returning level into la;
  update profiles set level = least(7, greatest(1, level - coalesce(m.delta_opponent, 0))),
         points = greatest(0, points - coalesce(m.points_opponent, 0)),
         wins = greatest(0, wins - (1 - sa)), losses = greatest(0, losses - sa)
   where id = m.opponent returning level into lb;

  update matches set status = 'annulled', annulled_at = now() where id = p_match;
  -- Desfaz a subida na ladder, se houve
  if m.ladder_from is not null then
    perform ladder_move(m.challenger, m.ladder_from);
  end if;
  insert into level_history (user_id, level, points, ladder_pos)
  select id, level, points, ladder_pos from profiles where id in (m.challenger, m.opponent);
  perform notify(m.challenger, 'annulled', 'O treinador anulou o resultado ' || m.score || '. O teu nível foi reposto.', p_match);
  perform notify(m.opponent,   'annulled', 'O treinador anulou o resultado ' || m.score || '. O teu nível foi reposto.', p_match);
end $$;

create or replace function public.admin_resolve_report(p_report bigint, p_annul boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  r reports;
  mstatus text;
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  select * into r from reports where id = p_report for update;
  if r.id is null or r.status <> 'open' then raise exception 'Denúncia não encontrada ou já resolvida.'; end if;
  select status into mstatus from matches where id = r.match_id;

  if p_annul and mstatus = 'played' then
    perform annul_match(r.match_id);
    update reports set status = 'annulled', resolved_by = auth.uid(), resolved_at = now()
     where match_id = r.match_id and status = 'open';
  else
    update reports set status = 'dismissed', resolved_by = auth.uid(), resolved_at = now() where id = p_report;
  end if;
  perform notify(r.reporter, 'report',
    case when p_annul then 'A tua denúncia foi aceite: o resultado foi anulado.'
         else 'A tua denúncia foi analisada: o resultado mantém-se.' end, r.match_id);
end $$;

-- Lista de contas para o treinador (inclui email, para verificar identidades)
create or replace function public.admin_accounts()
returns table (id uuid, name text, email text, turma text, verified boolean, status text,
               is_admin boolean, visibility text, created_at timestamptz, games int, cancellations int,
               level_answers jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  return query
    select p.id, p.name, u.email::text, p.turma, p.verified, p.status, p.is_admin, p.visibility, p.created_at,
           (select count(*)::int from matches m where m.status = 'played' and p.id in (m.challenger, m.opponent)),
           (select count(*)::int from matches m where m.cancelled_by = p.id and not m.injury and not m.walkover),
           p.level_answers
    from profiles p join auth.users u on u.id = p.id
    order by p.verified, p.created_at desc;
end $$;

create or replace function public.admin_set_verified(p_user uuid, p_verified boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  update profiles set verified = p_verified where id = p_user;
  if p_verified then perform ladder_join(p_user); else perform ladder_leave(p_user); end if;
  perform notify(p_user, 'account',
    case when p_verified then 'A tua conta foi aprovada pelo treinador. Já podes desafiar e ser desafiado!'
         else 'A verificação da tua conta foi retirada. Fala com o treinador.' end, null);
end $$;

create or replace function public.admin_set_status(p_user uuid, p_status text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  if p_user = auth.uid() then raise exception 'Não podes suspender a tua própria conta.'; end if;
  if p_status not in ('active', 'suspended') then raise exception 'Estado inválido.'; end if;
  update profiles set status = p_status where id = p_user;
  if p_status = 'active' and (select verified from profiles where id = p_user) then
    perform ladder_join(p_user);
  end if;
  if p_status = 'suspended' then
    perform ladder_leave(p_user);
    -- Desafios em aberto deste atleta são cancelados
    update matches set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(),
           cancel_reason = 'Conta suspensa pelo treinador'
     where status in ('pending', 'accepted') and score is null and p_user in (challenger, opponent);
  end if;
  perform notify(p_user, 'account',
    case when p_status = 'suspended' then 'A tua conta foi suspensa pelo treinador.'
         else 'A tua conta foi reativada.' end, null);
end $$;

-- Estatísticas de um mês (jogos confirmados, vitórias, adversários diferentes)
create or replace function public.month_stats(p_month date)
returns table (user_id uuid, games int, wins int, opponents int)
language sql stable security definer set search_path = public as $$
  with played as (
    select * from matches
    where status = 'played'
      and played_at >= date_trunc('month', p_month)
      and played_at <  date_trunc('month', p_month) + interval '1 month'
  ), g as (
    select challenger as uid, opponent as opp, (winner = challenger) as won from played
    union all
    select opponent, challenger, (winner = opponent) from played
  )
  select g.uid, count(*)::int, (count(*) filter (where g.won))::int, count(distinct g.opp)::int
  from g join profiles p on p.id = g.uid and p.status = 'active'
  where auth.uid() is not null
  group by g.uid
  order by 2 desc, 3 desc;
$$;

-- Estatísticas do ano (corrida ao jogador do ano)
create or replace function public.year_stats(p_year int)
returns table (user_id uuid, games int, wins int, opponents int)
language sql stable security definer set search_path = public as $$
  with played as (
    select * from matches
    where status = 'played'
      and played_at >= make_date(p_year, 1, 1)
      and played_at <  make_date(p_year + 1, 1, 1)
  ), g as (
    select challenger as uid, opponent as opp, (winner = challenger) as won from played
    union all
    select opponent, challenger, (winner = opponent) from played
  )
  select g.uid, count(*)::int, (count(*) filter (where g.won))::int, count(distinct g.opp)::int
  from g join profiles p on p.id = g.uid and p.status = 'active'
  where auth.uid() is not null
  group by g.uid
  order by 2 desc, 3 desc;
$$;

-- Sorteio anual (pack de bolas) entre quem fez pelo menos p_min jogos no ano (só administradores)
create or replace function public.draw_raffle(p_year int, p_min int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  w uuid;
  n int;
  first_day date := make_date(p_year, 1, 1);
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  if exists (select 1 from raffles where month = first_day) then
    raise exception 'O sorteio deste ano já foi feito.';
  end if;
  select count(*) into n from year_stats(p_year) s where s.games >= p_min;
  if n = 0 then raise exception 'Ninguém atingiu o mínimo de jogos neste ano.'; end if;
  select s.user_id into w from year_stats(p_year) s where s.games >= p_min order by random() limit 1;

  insert into raffles (month, winner, entrants) values (first_day, w, n);
  perform notify(w, 'raffle', 'Ganhaste o sorteio do ano: um pack de bolas! Fala com o clube para o levantares.', null);
  return w;
end $$;

-- Manutenção da ladder (o site chama-a ao abrir; pode ser chamada as vezes que for preciso):
--  * desafios da ladder sem resposta em 5 dias -> o desafiante fica com o lugar
--  * 2 meses (60 dias) sem jogos confirmados -> desce 2 lugares (repete a cada 60 dias)
create or replace function public.ladder_housekeeping()
returns void language plpgsql security definer set search_path = public as $$
declare
  r record;
  maxpos int;
begin
  if auth.uid() is null then return; end if;
  for r in select id from matches where status = 'pending' and ladder and respond_by < now() order by created_at loop
    perform ladder_forfeit(r.id);
  end loop;

  for r in
    select id from profiles
    where ladder_pos is not null and verified and status = 'active'
      and greatest(coalesce(last_played_at, '-infinity'), coalesce(ladder_decay_at, created_at)) < now() - interval '60 days'
    order by ladder_pos desc
  loop
    select max(ladder_pos) into maxpos from profiles;
    if (select ladder_pos from profiles where id = r.id) < maxpos then
      perform ladder_move(r.id, (select ladder_pos from profiles where id = r.id) + 2);
      perform notify(r.id, 'ladder', 'Desceste 2 lugares na escada por estares 2 meses sem jogar. Desafia alguém para recuperar!', null);
    end if;
    update profiles set ladder_decay_at = now() where id = r.id;
  end loop;
end $$;

-- O treinador acerta o nível de um atleta (útil ao aprovar contas novas)
create or replace function public.admin_set_level(p_user uuid, p_level numeric)
returns void language plpgsql security definer set search_path = public as $$
declare
  lvl numeric := least(7, greatest(1, round(p_level, 2)));
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  update profiles set level = lvl where id = p_user;
  -- Sem jogos ainda: volta a entrar na ladder no lugar certo para o novo nível
  if (select wins + losses from profiles where id = p_user) = 0
     and (select ladder_pos from profiles where id = p_user) is not null then
    perform ladder_leave(p_user);
    perform ladder_join(p_user);
  end if;
  insert into level_history (user_id, level, points, ladder_pos)
  select id, level, points, ladder_pos from profiles where id = p_user;
  perform notify(p_user, 'account', 'O treinador acertou o teu nível para ' || replace(to_char(lvl, 'FM9.0'), '.', ',') || '.', null);
end $$;

-- Estatísticas individuais (inclui melhor sequência de vitórias)
create or replace function public.player_stats(p_user uuid)
returns table (games int, wins int, losses int, best_streak int, current_streak int)
language plpgsql stable security definer set search_path = public as $$
declare
  r record;
  g int := 0; w int := 0; cur int := 0; best int := 0;
begin
  if auth.uid() is null then return; end if;
  for r in
    select (winner = p_user) as won from matches
    where status = 'played' and p_user in (challenger, opponent)
    order by played_at
  loop
    g := g + 1;
    if r.won then w := w + 1; cur := cur + 1; best := greatest(best, cur); else cur := 0; end if;
  end loop;
  return query select g, w, g - w, best, cur;
end $$;

-- Campeões de cada mês já terminado (mais jogos confirmados; desempate: vitórias)
create or replace function public.champions()
returns table (month date, user_id uuid, games int)
language sql stable security definer set search_path = public as $$
  with g as (
    select date_trunc('month', played_at)::date as mon, challenger as uid, (winner = challenger) as won
      from matches where status = 'played' and played_at < date_trunc('month', now())
    union all
    select date_trunc('month', played_at)::date, opponent, (winner = opponent)
      from matches where status = 'played' and played_at < date_trunc('month', now())
  ), agg as (
    select mon, uid, count(*)::int as games, count(*) filter (where won) as wins from g group by mon, uid
  ), ranked as (
    select mon, uid, games, row_number() over (partition by mon order by games desc, wins desc) as rn from agg
  )
  select mon, uid, games from ranked where rn = 1 and auth.uid() is not null order by mon desc;
$$;

-- ---------------------------------------------------------------------
-- Torneios
-- ---------------------------------------------------------------------

-- Coloca um atleta numa posição do quadro; cria o jogo quando os dois estão definidos
create or replace function public.t_place(p_t uuid, p_round int, p_slot int, p_user uuid, p_first boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  b bracket;
  mid uuid;
  tname text;
begin
  insert into bracket (tournament_id, round, slot) values (p_t, p_round, p_slot) on conflict do nothing;
  if p_first then update bracket set p1 = p_user where tournament_id = p_t and round = p_round and slot = p_slot;
  else update bracket set p2 = p_user where tournament_id = p_t and round = p_round and slot = p_slot; end if;
  select * into b from bracket where tournament_id = p_t and round = p_round and slot = p_slot;
  if b.p1 is not null and b.p2 is not null and b.match_id is null then
    select name into tname from tournaments where id = p_t;
    insert into matches (challenger, opponent, status, tournament_id, t_round, t_slot, message)
    values (b.p1, b.p2, 'accepted', p_t, p_round, p_slot, 'Jogo do torneio ' || tname || '. Combinem dia e campo.')
    returning id into mid;
    update bracket set match_id = mid where tournament_id = p_t and round = p_round and slot = p_slot;
    perform notify(b.p1, 'tournament', 'Tens jogo no torneio ' || tname || '. Combina com o adversário.', mid);
    perform notify(b.p2, 'tournament', 'Tens jogo no torneio ' || tname || '. Combina com o adversário.', mid);
  end if;
end $$;

-- Regista o vencedor de uma posição e passa-o à ronda seguinte (ou fecha o torneio)
create or replace function public.t_advance(p_t uuid, p_round int, p_slot int, p_winner uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t tournaments;
begin
  select * into t from tournaments where id = p_t for update;
  update bracket set winner = p_winner where tournament_id = p_t and round = p_round and slot = p_slot;
  if p_round >= t.rounds then
    update tournaments set status = 'finished', winner = p_winner where id = p_t;
    insert into notifications (user_id, kind, body)
    select tp.user_id, 'tournament', (select name from profiles where id = p_winner) || ' ganhou o torneio ' || t.name || '! 🏆'
    from tournament_players tp where tp.tournament_id = p_t;
  else
    perform t_place(p_t, p_round + 1, p_slot / 2, p_winner, p_slot % 2 = 0);
  end if;
end $$;

create or replace function public.admin_create_tournament(p_name text, p_starts date, p_max int)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  tid uuid;
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  insert into tournaments (name, starts_on, max_players) values (trim(p_name), p_starts, p_max) returning id into tid;
  insert into notifications (user_id, kind, body)
  select id, 'tournament', 'Inscrições abertas: torneio ' || trim(p_name) || '!' from profiles
  where verified and status = 'active';
  return tid;
end $$;

create or replace function public.join_tournament(p_t uuid, p_join boolean)
returns void language plpgsql security definer set search_path = public as $$
declare
  t tournaments;
begin
  select * into t from tournaments where id = p_t for update;
  if t.id is null then raise exception 'Torneio não encontrado.'; end if;
  if t.status <> 'open' then raise exception 'As inscrições já fecharam.'; end if;
  if p_join then
    perform ensure_can_play(auth.uid());
    if (select count(*) from tournament_players where tournament_id = p_t) >= t.max_players then
      raise exception 'O torneio está cheio.';
    end if;
    insert into tournament_players (tournament_id, user_id) values (p_t, auth.uid()) on conflict do nothing;
  else
    delete from tournament_players where tournament_id = p_t and user_id = auth.uid();
  end if;
end $$;

-- Fecha inscrições, ordena por nível (cabeças de série) e gera o quadro de eliminatórias
create or replace function public.admin_start_tournament(p_t uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  t tournaments;
  n int;
  size int := 1;
  r int := 0;
  ord int[] := array[1];
  nxt int[];
  x int;
  seeds uuid[];
  k int;
  a uuid;
  b uuid;
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  select * into t from tournaments where id = p_t for update;
  if t.status <> 'open' then raise exception 'O torneio já começou.'; end if;
  select count(*) into n from tournament_players where tournament_id = p_t;
  if n < 2 then raise exception 'São precisos pelo menos 2 inscritos.'; end if;

  while size < n loop size := size * 2; r := r + 1; end loop;

  -- Ordem clássica de quadro (1 e 2 só se encontram na final)
  while array_length(ord, 1) < size loop
    nxt := '{}';
    foreach x in array ord loop
      nxt := nxt || x || (array_length(ord, 1) * 2 + 1 - x);
    end loop;
    ord := nxt;
  end loop;

  -- Cabeças de série: maior nível primeiro
  with ranked as (
    select tp.user_id, row_number() over (order by p.level desc, p.points desc) as sd
    from tournament_players tp join profiles p on p.id = tp.user_id where tp.tournament_id = p_t
  )
  update tournament_players tp set seed = ranked.sd from ranked
   where tp.tournament_id = p_t and tp.user_id = ranked.user_id;
  select array_agg(user_id order by seed) into seeds from tournament_players where tournament_id = p_t;

  update tournaments set status = 'running', rounds = r where id = p_t;

  for k in 0 .. size / 2 - 1 loop
    a := case when ord[2 * k + 1] <= n then seeds[ord[2 * k + 1]] end;
    b := case when ord[2 * k + 2] <= n then seeds[ord[2 * k + 2]] end;
    insert into bracket (tournament_id, round, slot, p1, p2) values (p_t, 1, k, a, b);
    if a is not null and b is not null then
      perform t_place(p_t, 1, k, a, true);   -- cria o jogo
    elsif a is not null then
      perform t_advance(p_t, 1, k, a);       -- isento (bye)
    elsif b is not null then
      perform t_advance(p_t, 1, k, b);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- Open to Play: avisa os atletas de nível compatível
-- ---------------------------------------------------------------------
create or replace function public.notify_open_to_play() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  au profiles;
begin
  select * into au from profiles where id = new.author;
  insert into notifications (user_id, kind, body)
  select p.id, 'open',
         au.name || ' (nível ' || replace(to_char(au.level, 'FM9.0'), '.', ',') || ') está disponível'
         || coalesce(' ' || to_char(new.play_at at time zone 'Europe/Lisbon', 'DD/MM "das" HH24:MI'), '')
         || coalesce(' às ' || to_char(new.play_until at time zone 'Europe/Lisbon', 'HH24:MI'), '')
         || ': ' || left(new.body, 80)
  from profiles p
  where p.id <> new.author and p.verified and p.status = 'active' and p.is_player
    and abs(p.level - au.level) <= 0.75
  limit 50;
  return new;
end $$;
create trigger on_post_created after insert on public.posts
  for each row execute function public.notify_open_to_play();

-- Chat: avisa o outro atleta (no máximo uma notificação a cada 10 minutos por jogo)
create or replace function public.notify_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m matches;
  other uuid;
  who text;
begin
  select * into m from matches where id = new.match_id;
  other := case when new.sender = m.challenger then m.opponent else m.challenger end;
  if not exists (
    select 1 from notifications where user_id = other and kind = 'chat' and match_id = new.match_id
      and created_at > now() - interval '10 minutes'
  ) then
    select name into who from profiles where id = new.sender;
    perform notify(other, 'chat', who || ': ' || left(new.body, 80), new.match_id);
  end if;
  return new;
end $$;
create trigger on_message_created after insert on public.messages
  for each row execute function public.notify_message();

create or replace function public.is_participant(p_match uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from matches where id = p_match and auth.uid() in (challenger, opponent));
$$;

-- Rivalidade do mês: o par (perfis públicos) que mais jogou entre si este mês;
-- devolve as vitórias de cada um em todos os confrontos
create or replace function public.rivalry_of_month()
returns table (p1 uuid, p2 uuid, wins1 int, wins2 int, total int, this_month int)
language sql stable security definer set search_path = public as $$
  with pairs as (
    select least(challenger, opponent) as a, greatest(challenger, opponent) as b, count(*)::int as n
    from matches
    where status = 'played' and played_at >= date_trunc('month', now())
      and is_public(challenger) and is_public(opponent)
    group by 1, 2
    having count(*) >= 2
    order by n desc, max(played_at) desc
    limit 1
  )
  select pairs.a, pairs.b,
         (count(*) filter (where m.winner = pairs.a))::int,
         (count(*) filter (where m.winner = pairs.b))::int,
         count(*)::int, max(pairs.n)
  from pairs join matches m
    on m.status = 'played' and least(m.challenger, m.opponent) = pairs.a and greatest(m.challenger, m.opponent) = pairs.b
  where auth.uid() is not null
  group by pairs.a, pairs.b;
$$;

-- ---------------------------------------------------------------------
-- Código de treinador: quem o escrever no site passa a administrador.
-- Fica numa tabela que nenhum atleta consegue ler.
-- Para o mudar:  update public.app_secrets set value = 'NOVO-CODIGO' where key = 'admin_code';
-- ---------------------------------------------------------------------
create table public.app_secrets (key text primary key, value text not null);
alter table public.app_secrets enable row level security;
revoke all on public.app_secrets from anon, authenticated;
-- O código é gerado ao acaso na instalação (não fica escrito neste ficheiro).
insert into public.app_secrets (key, value)
select 'admin_code', 'TNV-' || upper(substr(h, 1, 4) || '-' || substr(h, 5, 4) || '-' || substr(h, 9, 4))
from (select md5(gen_random_uuid()::text) as h) x;

create or replace function public.claim_admin(p_code text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Sessão inválida.'; end if;
  if upper(trim(coalesce(p_code, ''))) is distinct from (select upper(value) from app_secrets where key = 'admin_code') then
    perform pg_sleep(2);  -- trava tentativas em série
    raise exception 'Código de treinador errado.';
  end if;
  update profiles set is_admin = true, verified = true, status = 'active' where id = auth.uid();
  perform ladder_join(auth.uid());
end $$;

-- Treinador escolhe: também joga, ou só observa (fica fora de rankings, ladder e listas)
create or replace function public.admin_set_playing(p_on boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Só administradores.'; end if;
  update profiles set is_player = p_on where id = auth.uid();
  if p_on then
    perform ladder_join(auth.uid());
  else
    perform ladder_leave(auth.uid());
    update matches set status = 'cancelled', cancelled_by = auth.uid(), cancelled_at = now(),
           cancel_reason = 'O treinador passou a modo "só observo"'
     where status in ('pending', 'accepted') and score is null and tournament_id is null
       and auth.uid() in (challenger, opponent);
  end if;
end $$;

-- Apagar a própria conta (direito ao apagamento — RGPD)
create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = public, auth as $$
begin
  if auth.uid() is null then raise exception 'Sessão inválida.'; end if;
  -- (o site apaga primeiro as fotografias através da API de Storage)
  delete from auth.users where id = auth.uid();
end $$;

-- ---------------------------------------------------------------------
-- Segurança (Row Level Security e permissões por coluna)
-- ---------------------------------------------------------------------

alter table public.profiles      enable row level security;
alter table public.matches       enable row level security;
alter table public.level_history enable row level security;
alter table public.notifications enable row level security;
alter table public.reports       enable row level security;
alter table public.raffles       enable row level security;

-- Perfis: atletas com sessão veem os dados de ranking; email e data de nascimento ficam de fora
create policy "perfis visiveis" on public.profiles
  for select to authenticated using (true);
create policy "editar o proprio perfil" on public.profiles
  for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

revoke all on public.profiles from anon, authenticated;
grant select (id, name, turma, level, points, wins, losses, avatar_url, visibility, verified, status, is_admin, is_player, ladder_pos, last_played_at, created_at)
  on public.profiles to authenticated;
grant update (name, turma, birth_date, availability, avatar_url, visibility) on public.profiles to authenticated;

-- Jogos: os dois atletas veem os seus; jogos confirmados entre perfis públicos são visíveis a todos
create policy "ver jogos" on public.matches
  for select to authenticated
  using (
    auth.uid() in (challenger, opponent)
    or public.is_admin()
    or (status = 'played' and public.is_public(challenger) and public.is_public(opponent))
  );
revoke all on public.matches from anon, authenticated;
grant select on public.matches to authenticated;

-- Evolução do nível: perfis públicos, o próprio, ou o treinador
create policy "ver evolucao" on public.level_history
  for select to authenticated
  using (user_id = auth.uid() or public.is_public(user_id) or public.is_admin());
revoke all on public.level_history from anon, authenticated;
grant select on public.level_history to authenticated;

create policy "ver as minhas notificacoes" on public.notifications
  for select to authenticated using (user_id = auth.uid());
create policy "marcar como lidas" on public.notifications
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.notifications from anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read) on public.notifications to authenticated;

create policy "ver denuncias" on public.reports
  for select to authenticated using (reporter = auth.uid() or public.is_admin());
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;

alter table public.posts enable row level security;
create policy "ver publicacoes" on public.posts
  for select to authenticated using (true);
create policy "publicar disponibilidade" on public.posts
  for insert to authenticated with check (author = auth.uid() and public.can_play(auth.uid()));
create policy "apagar publicacao" on public.posts
  for delete to authenticated using (author = auth.uid() or public.is_admin());
revoke all on public.posts from anon, authenticated;
grant select, delete on public.posts to authenticated;
grant insert (body, play_at, play_until) on public.posts to authenticated;

alter table public.favorites enable row level security;
create policy "os meus favoritos" on public.favorites
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke all on public.favorites from anon, authenticated;
grant select, delete on public.favorites to authenticated;
grant insert (fav_id) on public.favorites to authenticated;

alter table public.messages enable row level security;
create policy "ler o chat do jogo" on public.messages
  for select to authenticated using (public.is_participant(match_id));
create policy "escrever no chat do jogo" on public.messages
  for insert to authenticated with check (sender = auth.uid() and public.is_participant(match_id));
revoke all on public.messages from anon, authenticated;
grant select on public.messages to authenticated;
grant insert (match_id, body) on public.messages to authenticated;

alter table public.tournaments        enable row level security;
alter table public.tournament_players enable row level security;
alter table public.bracket            enable row level security;
create policy "ver torneios"   on public.tournaments        for select to authenticated using (true);
create policy "ver inscritos"  on public.tournament_players for select to authenticated using (true);
create policy "ver quadros"    on public.bracket            for select to authenticated using (true);
revoke all on public.tournaments, public.tournament_players, public.bracket from anon, authenticated;
grant select on public.tournaments, public.tournament_players, public.bracket to authenticated;

create policy "ver sorteios" on public.raffles
  for select to authenticated using (true);
revoke all on public.raffles from anon, authenticated;
grant select on public.raffles to authenticated;

-- Quem pode chamar cada função (as internas ficam fechadas)
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.is_admin()                                        to authenticated;
grant execute on function public.is_public(uuid)                                   to authenticated;
grant execute on function public.is_participant(uuid)                              to authenticated;
grant execute on function public.profile_details()                                 to authenticated;
grant execute on function public.my_private()                                      to authenticated;
grant execute on function public.can_play(uuid)                                    to authenticated;
grant execute on function public.create_challenge(uuid, timestamptz, text, text, boolean) to authenticated;
grant execute on function public.player_stats(uuid)                                to authenticated;
grant execute on function public.champions()                                       to authenticated;
grant execute on function public.rivalry_of_month()                                to authenticated;
grant execute on function public.respond_challenge(uuid, boolean)                  to authenticated;
grant execute on function public.cancel_match(uuid, text, boolean)                 to authenticated;
grant execute on function public.reschedule_match(uuid, timestamptz, text)         to authenticated;
grant execute on function public.admin_walkover(uuid, uuid)                        to authenticated;
grant execute on function public.report_result(uuid, text, uuid)                   to authenticated;
grant execute on function public.confirm_result(uuid, boolean)                     to authenticated;
grant execute on function public.report_match(uuid, text)                          to authenticated;
grant execute on function public.admin_confirm(uuid)                               to authenticated;
grant execute on function public.admin_resolve_report(bigint, boolean)             to authenticated;
grant execute on function public.admin_accounts()                                  to authenticated;
grant execute on function public.admin_set_verified(uuid, boolean)                 to authenticated;
grant execute on function public.admin_set_status(uuid, text)                      to authenticated;
grant execute on function public.month_stats(date)                                 to authenticated;
grant execute on function public.year_stats(int)                                   to authenticated;
grant execute on function public.draw_raffle(int, int)                             to authenticated;
grant execute on function public.delete_my_account()                               to authenticated;
grant execute on function public.claim_admin(text)                                 to authenticated;
grant execute on function public.admin_set_playing(boolean)                        to authenticated;
grant execute on function public.ladder_housekeeping()                             to authenticated;
grant execute on function public.admin_set_level(uuid, numeric)                    to authenticated;
grant execute on function public.admin_create_tournament(text, date, int)           to authenticated;
grant execute on function public.join_tournament(uuid, boolean)                    to authenticated;
grant execute on function public.admin_start_tournament(uuid)                      to authenticated;

-- Notificações em tempo real
alter publication supabase_realtime add table public.notifications;
alter publication supabase_realtime add table public.messages;

-- ---------------------------------------------------------------------
-- Fotografias de perfil (Storage)
-- ---------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 3145728, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;

create policy "carregar a propria foto" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "ver as proprias fotos" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "substituir a propria foto" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "apagar a propria foto" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- =====================================================================
-- Forma simples: no site, escreve o código de treinador (aparece no fim,
-- depois de correres este ficheiro) no ecrã "conta à espera de aprovação" ou em Editar perfil.
-- Alternativa por SQL:
--   update public.profiles set is_admin = true, verified = true
--   where id = (select id from auth.users where email = 'O_TEU_EMAIL');
--   select public.ladder_join((select id from auth.users where email = 'O_TEU_EMAIL'));
-- =====================================================================

-- ---------------------------------------------------------------------
-- O teu código de treinador (guarda-o e não o partilhes com os atletas):
-- ---------------------------------------------------------------------
select value as codigo_de_treinador from public.app_secrets where key = 'admin_code';
