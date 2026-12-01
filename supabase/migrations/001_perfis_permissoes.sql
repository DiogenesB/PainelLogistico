-- ============================================================================
-- 001 — Perfis, usuários master, filiais, permissões (RLS) e finalização atômica
-- ----------------------------------------------------------------------------
-- Pode rodar mais de uma vez sem problema (idempotente).
-- Onde rodar: Supabase → SQL Editor → colar tudo → Run.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. FILIAIS (cadastro — o master pode adicionar novas pela tela de usuários)
-- ---------------------------------------------------------------------------
create table if not exists public.filiais (
  nome       text primary key,
  ativa      boolean not null default true,
  criado_em  timestamptz not null default now()
);

insert into public.filiais (nome) values
  ('AP. DE GOIANIA - MOVIX'), ('PARAGOMINAS - DEMETER'), ('RIO VERDE - MILIUM'),
  ('SIMBIOSE BALSAS'), ('SIMBIOSE LUIZ EDUARDO MAGALHÃES'), ('SIMBIOSE UBERLANDIA'),
  ('VARGINHA - FOCAL'), ('RIO VERDE - BIOGRASS'), ('CAMPO MOURÃO - LINEUS'),
  ('SIMBIOSE CANARANA'), ('SIMBIOSE DOURADOS'), ('SIMBIOSE LUCAS RIO VERDE'),
  ('SIMBIOSE PORTO NACIONAL'), ('SIMBIOSE RIBEIRÃO PRETO'), ('SIMBIOSE VILHENA'),
  ('SINOP - HARMONICA')
on conflict (nome) do nothing;

-- ---------------------------------------------------------------------------
-- 2. PERFIS — quem é quem
--    Todo usuário ativo VÊ o painel de todas as filiais. O papel define o resto:
--    papel: master       → edita tudo, todas as filiais, gerencia usuários e filiais
--           supervisor   → lança e edita só a própria filial
--           visualizador → só consulta o painel
--    Pode haver quantos masters quiser.
-- ---------------------------------------------------------------------------
create table if not exists public.perfis (
  id            uuid primary key references auth.users(id) on delete cascade,
  email         text not null,
  nome          text,
  papel         text not null default 'supervisor'
                check (papel in ('master','supervisor','visualizador')),
  filial        text references public.filiais(nome) on update cascade,
  ativo         boolean not null default false,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);

-- Usuário novo (criado no painel do Supabase ou pela tela de usuários) ganha um
-- perfil INATIVO. Só um master libera. Nunca confia em metadados do próprio usuário.
create or replace function public._cria_perfil_novo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, email, nome)
  values (new.id, lower(new.email), coalesce(new.raw_user_meta_data->>'nome', split_part(new.email,'@',1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists tg_cria_perfil on auth.users;
create trigger tg_cria_perfil after insert on auth.users
  for each row execute function public._cria_perfil_novo_usuario();

-- Cria perfil para quem já existe hoje, usando o mapa e-mail → filial antigo
insert into public.perfis (id, email, nome, papel, filial, ativo)
select u.id, lower(u.email), split_part(u.email,'@',1), 'supervisor', m.filial, (m.filial is not null)
from auth.users u
left join (values
  ('movix@movix.com.br','AP. DE GOIANIA - MOVIX'),
  ('demeter@demeter.com.br','PARAGOMINAS - DEMETER'),
  ('milium@milium.com.br','RIO VERDE - MILIUM'),
  ('balsas@balsas.com.br','SIMBIOSE BALSAS'),
  ('luizeduardo@luizeduardo.com.br','SIMBIOSE LUIZ EDUARDO MAGALHÃES'),
  ('uberlandia@uberlandia.com.br','SIMBIOSE UBERLANDIA'),
  ('focal@focal.com.br','VARGINHA - FOCAL'),
  ('biograss@biograss.com.br','RIO VERDE - BIOGRASS'),
  ('lineus@lineus.com.br','CAMPO MOURÃO - LINEUS'),
  ('canarana@canarana.com.br','SIMBIOSE CANARANA'),
  ('dourados@dourados.com.br','SIMBIOSE DOURADOS'),
  ('lucasrioverde@lucasrioverde.com.br','SIMBIOSE LUCAS RIO VERDE'),
  ('portonacional@portonacional.com.br','SIMBIOSE PORTO NACIONAL'),
  ('ribeiraopreto@ribeiraopreto.com.br','SIMBIOSE RIBEIRÃO PRETO'),
  ('vilhena@vilhena.com.br','SIMBIOSE VILHENA'),
  ('harmonica@harmonica.com.br','SINOP - HARMONICA')
) as m(email, filial) on lower(u.email) = m.email
on conflict (id) do nothing;

-- Não deixa o sistema ficar sem nenhum master ativo
create or replace function public._protege_ultimo_master()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (tg_op = 'DELETE' and old.papel = 'master' and old.ativo)
     or (tg_op = 'UPDATE' and old.papel = 'master' and old.ativo
         and (new.papel <> 'master' or not new.ativo)) then
    if (select count(*) from public.perfis where papel = 'master' and ativo and id <> old.id) = 0 then
      raise exception 'Precisa existir pelo menos um usuário master ativo.';
    end if;
  end if;
  if tg_op = 'UPDATE' then new.atualizado_em := now(); return new; end if;
  return old;
end $$;

drop trigger if exists tg_protege_master on public.perfis;
create trigger tg_protege_master before update or delete on public.perfis
  for each row execute function public._protege_ultimo_master();

-- ---------------------------------------------------------------------------
-- 3. FUNÇÕES DE PERMISSÃO (usadas pelas regras de RLS)
-- ---------------------------------------------------------------------------
create or replace function public.eh_master()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis where id = auth.uid() and ativo and papel = 'master');
$$;

-- Leitura: qualquer usuário ATIVO vê o painel de todas as filiais.
-- (Escrita continua restrita à própria filial — ver pode_editar_filial.)
create or replace function public.pode_ver_filial(f text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from perfis p where p.id = auth.uid() and p.ativo);
$$;

create or replace function public.pode_editar_filial(f text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from perfis p
    where p.id = auth.uid() and p.ativo
      and (p.papel = 'master' or (p.papel = 'supervisor' and p.filial = f))
  );
$$;

-- ---------------------------------------------------------------------------
-- 4. COLUNAS NOVAS (categoria do erro → permite ranking de erros no painel)
-- ---------------------------------------------------------------------------
alter table public.expedicao_andamento   add column if not exists categoria_erro text;
alter table public.expedicao_historico   add column if not exists categoria_erro text;
alter table public.recebimento_andamento add column if not exists categoria_erro text;
alter table public.recebimento_historico add column if not exists categoria_erro text;

create index if not exists ix_exp_hist_filial_fin on public.expedicao_historico (filial, finalizado_em desc);
create index if not exists ix_rec_hist_filial_fin on public.recebimento_historico (filial, finalizado_em desc);
create index if not exists ix_exp_and_filial      on public.expedicao_andamento (filial);
create index if not exists ix_rec_and_filial      on public.recebimento_andamento (filial);

-- ---------------------------------------------------------------------------
-- 5. RLS — apaga as regras antigas (que deixavam ler sem login) e cria as novas
-- ---------------------------------------------------------------------------
do $$
declare t text; pol record;
begin
  foreach t in array array['expedicao_andamento','expedicao_historico',
                           'recebimento_andamento','recebimento_historico'] loop
    for pol in select policyname from pg_policies where schemaname = 'public' and tablename = t loop
      execute format('drop policy %I on public.%I', pol.policyname, t);
    end loop;
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('create policy ler on public.%I for select to authenticated using (public.pode_ver_filial(filial))', t);
    execute format('create policy inserir on public.%I for insert to authenticated with check (public.pode_editar_filial(filial))', t);
    execute format('create policy editar on public.%I for update to authenticated using (public.pode_editar_filial(filial)) with check (public.pode_editar_filial(filial))', t);
    execute format('create policy excluir on public.%I for delete to authenticated using (public.pode_editar_filial(filial))', t);
  end loop;
end $$;

alter table public.perfis  enable row level security;
alter table public.filiais enable row level security;
revoke all on public.perfis, public.filiais from anon;
grant select, insert, update, delete on public.perfis, public.filiais to authenticated;

drop policy if exists perfis_ler     on public.perfis;
drop policy if exists perfis_master  on public.perfis;
create policy perfis_ler    on public.perfis for select to authenticated using (id = auth.uid() or public.eh_master());
create policy perfis_master on public.perfis for all    to authenticated using (public.eh_master()) with check (public.eh_master());

drop policy if exists filiais_ler    on public.filiais;
drop policy if exists filiais_master on public.filiais;
create policy filiais_ler    on public.filiais for select to authenticated using (true);
create policy filiais_master on public.filiais for all    to authenticated using (public.eh_master()) with check (public.eh_master());

-- ---------------------------------------------------------------------------
-- 6. HISTÓRICO: supervisor só pode mudar os campos de erro; master muda tudo
-- ---------------------------------------------------------------------------
create or replace function public._trava_historico()
returns trigger language plpgsql security definer set search_path = public as $$
declare livres text[] := array['houve_erro','tipo_erro','qual_erro','categoria_erro','atualizado_em','atualizado_por'];
begin
  -- auth.uid() nulo = SQL Editor / service role (manutenção) → liberado
  if auth.uid() is null or public.eh_master() then return new; end if;
  if (to_jsonb(new) - livres) is distinct from (to_jsonb(old) - livres) then
    raise exception 'Em registros finalizados só os campos de erro podem ser alterados.';
  end if;
  return new;
end $$;

drop trigger if exists tg_trava_exp_hist on public.expedicao_historico;
create trigger tg_trava_exp_hist before update on public.expedicao_historico
  for each row execute function public._trava_historico();
drop trigger if exists tg_trava_rec_hist on public.recebimento_historico;
create trigger tg_trava_rec_hist before update on public.recebimento_historico
  for each row execute function public._trava_historico();

-- ---------------------------------------------------------------------------
-- 7. FINALIZAR — copia para o histórico e apaga do andamento numa única transação
--    (antes eram 2 chamadas: se a 2ª falhasse, o registro ficava duplicado)
--    Roda com as permissões de quem chama (RLS vale normalmente).
-- ---------------------------------------------------------------------------
create or replace function public._mover_para_historico(origem text, destino text, p_id text)
returns void language plpgsql security invoker set search_path = public as $$
declare payload jsonb; cols text;
begin
  execute format('select to_jsonb(t) from public.%I t where t.id::text = $1 for update', origem)
    into payload using p_id;
  if payload is null then
    raise exception 'Registro não encontrado (talvez já tenha sido finalizado).';
  end if;
  payload := (payload - 'id') || jsonb_build_object(
    'status', 'finalizado', 'finalizado_em', now(), 'finalizado_por', auth.jwt()->>'email');

  select string_agg(quote_ident(c.column_name), ',') into cols
  from information_schema.columns c
  where c.table_schema = 'public' and c.table_name = destino
    and c.column_name <> 'id' and payload ? c.column_name;

  execute format('insert into public.%I (%s) select %s from jsonb_populate_record(null::public.%I, $1)',
                 destino, cols, cols, destino) using payload;
  execute format('delete from public.%I where id::text = $1', origem) using p_id;
end $$;

create or replace function public.finalizar_expedicao(p_id text)
returns void language sql security invoker set search_path = public as $$
  select public._mover_para_historico('expedicao_andamento', 'expedicao_historico', p_id);
$$;

create or replace function public.finalizar_recebimento(p_id text)
returns void language sql security invoker set search_path = public as $$
  select public._mover_para_historico('recebimento_andamento', 'recebimento_historico', p_id);
$$;

revoke execute on function public._mover_para_historico(text,text,text) from public, anon;
revoke execute on function public.finalizar_expedicao(text), public.finalizar_recebimento(text) from public, anon;
grant  execute on function public._mover_para_historico(text,text,text) to authenticated;
grant  execute on function public.finalizar_expedicao(text), public.finalizar_recebimento(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. TEMPO REAL — telas atualizam sozinhas quando alguém salva/finaliza
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['expedicao_andamento','expedicao_historico',
                           'recebimento_andamento','recebimento_historico'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ============================================================================
-- DEPOIS DE RODAR: defina quem é master (pode ser mais de um), por exemplo:
--
--   update public.perfis set papel = 'master', ativo = true, filial = null
--   where email in ('seu.email@simbioseagro.com.br', 'outro.master@simbioseagro.com.br');
--
-- (o usuário precisa já existir em Authentication → Users)
-- ============================================================================
