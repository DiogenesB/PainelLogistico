-- ============================================================================
-- 002 — Corrige o fuso horário das datas/horas da expedição
-- ----------------------------------------------------------------------------
-- PROBLEMA: a tela antiga gravava "2026-12-01T10:30" (hora de Brasília) sem o
-- fuso. O banco entendia como UTC, ou seja, 3h a menos que a hora real.
-- A tela nova grava com fuso e mostra no horário local. Por isso as datas
-- antigas precisam ser ajustadas UMA VEZ, senão aparecem 3h adiantadas/atrasadas.
--
-- ⚠️  FAÇA BACKUP ANTES (Database → Backups, ou exporte as 2 tabelas em CSV).
-- ⚠️  Rode só uma vez. O script se protege: se rodar de novo, ele não faz nada.
--
-- O que ele faz, coluna por coluna:
--   • se a coluna é texto ou "timestamp" sem fuso → converte para timestamptz,
--     lendo o valor como hora de Brasília;
--   • se já é timestamptz → corrige o deslocamento (valor gravado como UTC
--     vira hora de Brasília).
-- Colunas criado_em / atualizado_em / finalizado_em NÃO são tocadas (já estavam certas).
--
-- Datas digitadas com ano errado (ex.: "20269-10-23", "92026-09-25") não são
-- convertidas: o valor original fica guardado em public._datas_invalidas e o
-- campo fica vazio, para não distorcer prazos e médias.
-- ============================================================================

create table if not exists public._migracoes (
  nome text primary key,
  executada_em timestamptz not null default now()
);
create table if not exists public._datas_invalidas (
  tabela text, registro text, coluna text, valor text,
  registrado_em timestamptz not null default now()
);

-- conversão "tentativa": devolve nulo em vez de erro (ex.: 31/02)
create or replace function public._tenta_ts(v text) returns timestamp
language plpgsql immutable as $f$
begin return v::timestamp; exception when others then return null; end $f$;

do $$
declare
  t text; c text; tipo text;
  tz_banco text := current_setting('TimeZone');
  valido text := '^20[0-9]{2}-[01][0-9]-[0-3][0-9]([ T][0-2][0-9]:[0-5][0-9](:[0-5][0-9](\.[0-9]+)?)?)?$';
  colunas text[] := array['data_empenho','sep_inicio','sep_fim','oc_enviada',
                          'chegada_transportadora','data_carregamento'];
begin
  if exists (select 1 from public._migracoes where nome = '002_corrige_fuso_datas') then
    raise notice 'Migração 002 já foi executada antes — nada a fazer.';
    return;
  end if;

  foreach t in array array['expedicao_andamento','expedicao_historico'] loop
    foreach c in array colunas loop
      select data_type into tipo from information_schema.columns
      where table_schema = 'public' and table_name = t and column_name = c;

      if tipo is null then
        raise notice '%.% não existe — pulando', t, c;
      elsif tipo = 'timestamp with time zone' then
        execute format(
          'update public.%I set %I = (%I at time zone %L) at time zone ''America/Sao_Paulo'' where %I is not null',
          t, c, c, tz_banco, c);
        raise notice '%.% (timestamptz) ajustada', t, c;
      else
        -- guarda e limpa valores com ano/formato inválido
        execute format(
          'insert into public._datas_invalidas (tabela, registro, coluna, valor)
           select %L, id::text, %L, %I::text from public.%I
           where nullif(trim(%I::text), '''') is not null and (%I::text !~ %L or public._tenta_ts(%I::text) is null)',
          t, c, c, t, c, c, valido, c);
        execute format(
          'update public.%I set %I = null where nullif(trim(%I::text), '''') is not null and (%I::text !~ %L or public._tenta_ts(%I::text) is null)',
          t, c, c, c, valido, c);
        execute format(
          'alter table public.%I alter column %I type timestamptz using (nullif(trim(%I::text), '''')::timestamp at time zone ''America/Sao_Paulo'')',
          t, c, c);
        raise notice '%.% (%) convertida para timestamptz', t, c, tipo;
      end if;
    end loop;
  end loop;

  insert into public._migracoes (nome) values ('002_corrige_fuso_datas');
end $$;

drop function if exists public._tenta_ts(text);
alter table public._migracoes enable row level security;
alter table public._datas_invalidas enable row level security;
revoke all on public._migracoes, public._datas_invalidas from anon, authenticated;

-- Para conferir o que foi separado:
--   select * from public._datas_invalidas order by tabela, coluna;
