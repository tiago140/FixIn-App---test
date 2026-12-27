-- Teste de supabase/orcamento_versoes.sql num Postgres local e vazio (nunca em produção: para sozinho se o banco já tiver orçamentos).
-- psql -v ON_ERROR_STOP=1 -f tests/orcamento_versoes.teste.sql   (a partir da raiz do repositório)
do $$ begin if to_regclass('public.orcamentos') is not null then raise exception 'banco com dados: teste recusado'; end if; end $$;
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to authenticated, anon;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('teste.uid', true), '')::uuid $$;
create table profiles (id uuid primary key, nome_completo text, role text, ativo boolean default true);
create table orcamentos (id uuid primary key, numero text, status text, margem_percentual numeric not null default 0, acrescimo numeric not null default 10 check (acrescimo >= 0), aprovado_em timestamptz, atualizado_em timestamptz default now());
create table orcamento_itens (id uuid primary key default gen_random_uuid(), orcamento_id uuid not null references orcamentos(id) on delete cascade, ambiente text not null, servico text not null, descricao text,
  mo numeric not null default 0, ma numeric not null default 0, ordem int not null default 0, responsavel text check (responsavel in ('locatario', 'locador')));
create table auditoria (id uuid primary key default gen_random_uuid(), acao text not null, detalhe text, alvo_tipo text, alvo_id text, autor_id uuid, autor_nome text not null, autor_role text not null, criado_em timestamptz default now());
create function is_master() returns boolean language sql stable security definer set search_path = public as $$ select coalesce((select role = 'master' and ativo from profiles where id = auth.uid()), false) $$;
-- cópia das funções de total que estão em produção
create function arredonda_cima(v numeric) returns numeric language sql immutable as $$ select ceil(round(coalesce(v, 0), 2)) $$;
create function acrescimo_do_item(p_item uuid, p_orcamento uuid) returns numeric language sql stable security definer set search_path = public as $$
  select case when p_item = (select i.id from orcamento_itens i where i.orcamento_id = p_orcamento and (coalesce(i.mo,0) > 0 or coalesce(i.ma,0) > 0) order by (coalesce(i.mo,0) > 0) desc, i.ordem, i.id limit 1)
  then (select o.acrescimo from orcamentos o where o.id = p_orcamento) else 0 end $$;
create function total_orcamento_interno(p_id uuid) returns numeric language sql stable security definer set search_path = public as $$
  select coalesce((select sum(arredonda_cima(coalesce(i.mo,0) * f.fator) + arredonda_cima(coalesce(i.ma,0) * f.fator) + acrescimo_do_item(i.id, p_id)) from orcamento_itens i
    cross join (select 1 + coalesce((select o.margem_percentual from orcamentos o where o.id = p_id), 0) / 100 as fator) f where i.orcamento_id = p_id), 0) $$;

\i supabase/orcamento_versoes.sql
\i supabase/orcamento_versoes.sql

insert into profiles values ('00000000-0000-0000-0000-000000000001', 'Master Teste', 'master'), ('00000000-0000-0000-0000-000000000002', 'Imob Teste', 'imobiliaria');
insert into orcamentos (id, numero, status, margem_percentual) values ('10000000-0000-0000-0000-000000000001', 'ORC-9001', 'aprovado', 20), ('10000000-0000-0000-0000-000000000002', 'ORC-9002', 'pendente', 20), ('10000000-0000-0000-0000-000000000003', 'ORC-9003', 'enviado', 20);
insert into orcamento_itens (orcamento_id, ambiente, servico, descricao, mo, ma, responsavel) select id, 'Sala', 'Pintura', 'paredes', 100, 50, 'locatario' from orcamentos;

grant all on profiles, orcamentos, orcamento_itens, auditoria to authenticated;
set role authenticated;
do $$
declare a uuid := '10000000-0000-0000-0000-000000000001'; b uuid := '10000000-0000-0000-0000-000000000002'; c uuid := '10000000-0000-0000-0000-000000000003';
  r jsonb; d text; m text; mesmo jsonb := '[{"ambiente":"Sala","servico":"Pintura","descricao":"paredes","mo":100,"ma":50,"responsavel":"locatario"}]'; caro jsonb := '[{"ambiente":"Sala","servico":"Pintura","descricao":"paredes","mo":200,"ma":50}]';
begin
  -- quem não é master não troca nada nem lê o histórico
  perform set_config('teste.uid', '00000000-0000-0000-0000-000000000002', false);
  begin perform salvar_valores_orcamento(a, mesmo); assert false, 'não master passou'; exception when insufficient_privilege then null; end;
  perform set_config('teste.uid', '00000000-0000-0000-0000-000000000001', false);

  -- salvar sem mudar nada: livre e sem versão
  r := salvar_valores_orcamento(a, mesmo, 20);
  assert r = '{"total_antes":190,"total_depois":190,"total_aprovado_mudou":false}', r::text;
  assert (select count(*) from orcamento_versoes) = 0;
  -- só a descrição: livre, guarda a versão anterior
  perform salvar_valores_orcamento(a, jsonb_set(mesmo, '{0,descricao}', '"teto"'));
  assert (select itens->0->>'descricao' = 'paredes' and itens->0->>'responsavel' = 'locatario' and total = 190 from orcamento_versoes where orcamento_id = a);

  -- total muda: recusa sem confirmação, com número errado e sem motivo; nada é gravado
  for d, m in values (null, 'reajuste'), ('ORC-1', 'reajuste'), ('ORC-9001', '  ') loop
    begin perform salvar_valores_orcamento(a, caro, null, null, d, m); assert false, 'passou sem confirmação';
    exception when sqlstate 'PT409' then get stacked diagnostics d = pg_exception_detail; assert d::jsonb = '{"total_antes":190,"total_depois":310}', d; end;
  end loop;
  begin perform salvar_valores_orcamento(a, null, 40); assert false, 'margem passou'; exception when sqlstate 'PT409' then null; end;
  begin perform salvar_valores_orcamento(a, null, null, 0); assert false, 'acréscimo passou'; exception when sqlstate 'PT409' then null; end;
  assert (select mo from orcamento_itens where orcamento_id = a) = 100 and (select margem_percentual from orcamentos where id = a) = 20 and (select count(*) from orcamento_versoes) = 1 and (select count(*) from auditoria) = 0;

  -- confirmado: grava, guarda a versão e a auditoria
  r := salvar_valores_orcamento(a, caro, null, null, ' orc-9001 ', 'serviço a mais');
  assert (r->>'total_aprovado_mudou')::boolean and (r->>'total_depois')::numeric = 310;
  assert (select total = 190 and total_novo = 310 and motivo = 'serviço a mais' and autor_nome = 'Master Teste' and status = 'aprovado' from orcamento_versoes where motivo is not null);
  assert (select detalhe from auditoria) = 'ORC-9001: de R$ 190,00 para R$ 310,00 · motivo: serviço a mais', (select detalhe from auditoria);

  -- item inválido no meio: os itens antigos continuam
  begin perform salvar_valores_orcamento(b, caro || '[{"ambiente":"Sala"}]'); assert false, 'item inválido passou'; exception when not_null_violation then null; end;
  assert (select count(*) from orcamento_itens where orcamento_id = b) = 1;
  -- pendente: livre, sem versão; enviado: livre, com versão
  perform salvar_valores_orcamento(b, caro); perform salvar_valores_orcamento(c, caro);
  assert (select count(*) from orcamento_versoes where orcamento_id = b) = 0 and (select count(*) from orcamento_versoes where orcamento_id = c) = 1;

  -- aprovado que voltou para "enviado": continua exigindo número e motivo
  reset role; update orcamentos set aprovado_em = now() where id = c; set local role authenticated;
  begin perform salvar_valores_orcamento(c, '[{"ambiente":"Sala","servico":"Pintura","mo":999,"ma":0}]'); assert false, 'contornou voltando a etapa'; exception when sqlstate 'PT409' then null; end;

  -- ninguém grava, altera nem apaga o histórico por fora
  begin insert into orcamento_versoes (orcamento_id) values (a); assert false; exception when insufficient_privilege then null; end;
  begin update orcamento_versoes set motivo = 'x'; assert false; exception when insufficient_privilege then null; end;
  begin delete from orcamento_versoes; assert false; exception when insufficient_privilege then null; end;
  perform set_config('teste.uid', '00000000-0000-0000-0000-000000000002', false);
  assert (select count(*) from orcamento_versoes) = 0, 'imobiliária leu o histórico';
end $$;
reset role;
delete from orcamentos where numero = 'ORC-9001';
do $$ begin
  assert (select count(*) from orcamento_versoes where numero = 'ORC-9001') = 2, 'histórico sumiu com a exclusão';
  assert not has_function_privilege('anon', 'salvar_valores_orcamento(uuid,jsonb,numeric,numeric,text,text)', 'execute');
  assert not has_table_privilege('anon', 'orcamento_versoes', 'select');
  assert not has_table_privilege('service_role', 'orcamento_versoes', 'delete') and not has_table_privilege('service_role', 'orcamento_versoes', 'update');
end $$;
\echo TESTE OK
