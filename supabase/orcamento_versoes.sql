-- Histórico de versões do orçamento e troca de itens numa transação só. Só acrescenta; pode rodar de novo sem efeito colateral.
-- Rodar ANTES de publicar o código que chama salvar_valores_orcamento.
-- Reaproveita total_orcamento_interno (supabase/acrescimo_orcamento.sql): o total é o mesmo da conta a receber.

-- Sem chave estrangeira de propósito: o histórico continua existindo mesmo que o orçamento seja excluído.
create table if not exists public.orcamento_versoes (
  id uuid primary key default gen_random_uuid(),
  orcamento_id uuid not null,
  numero text,
  status text not null,
  itens jsonb not null,
  margem_percentual numeric not null,
  acrescimo numeric not null,
  total numeric not null,
  total_novo numeric not null,
  motivo text,
  autor_id uuid,
  autor_nome text not null,
  criado_em timestamptz not null default now()
);
create index if not exists orcamento_versoes_orc_idx on public.orcamento_versoes(orcamento_id, criado_em desc);

alter table public.orcamento_versoes enable row level security;
-- Só a equipe master lê. Gravação só pela função abaixo; ninguém altera nem apaga, nem a chave de serviço.
revoke all on public.orcamento_versoes from public, anon, authenticated, service_role;
grant select on public.orcamento_versoes to authenticated, service_role;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'orcamento_versoes' and policyname = 'orcamento_versoes_select') then
    create policy orcamento_versoes_select on public.orcamento_versoes for select using (public.is_master());
  end if;
end $$;

-- Troca itens, margem e acréscimo juntos: ou grava tudo, ou não grava nada. Parâmetro nulo = mantém como está.
-- Orçamento aprovado, em execução ou finalizado com total diferente: exige o número do orçamento e o motivo (erro PT409, com os totais no detalhe).
create or replace function public.salvar_valores_orcamento(
  p_id uuid, p_itens jsonb default null, p_margem numeric default null, p_acrescimo numeric default null, p_confirmacao text default null, p_motivo text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  o public.orcamentos%rowtype;
  v_nome text; v_role text; v_itens jsonb; v_novos jsonb; v_antes numeric; v_depois numeric;
  v_motivo text := nullif(btrim(coalesce(p_motivo, '')), '');
  v_mudou boolean; v_decidido boolean;
begin
  if not public.is_master() then raise exception 'sem permissão' using errcode = '42501'; end if;
  if p_itens is not null and jsonb_typeof(p_itens) <> 'array' then raise exception 'itens inválidos'; end if;
  -- trava o orçamento: aprovação ou pagamento ao mesmo tempo espera a troca terminar
  select * into o from public.orcamentos where id = p_id for update;
  if not found then raise exception 'orçamento não encontrado'; end if;
  select nome_completo, role into v_nome, v_role from public.profiles where id = auth.uid();

  select coalesce(jsonb_agg(to_jsonb(i) - 'id' - 'orcamento_id' - 'ordem' order by i.ordem, i.id), '[]') into v_itens from public.orcamento_itens i where i.orcamento_id = p_id;
  v_antes := public.total_orcamento_interno(p_id);

  if p_itens is not null then
    delete from public.orcamento_itens where orcamento_id = p_id;
    insert into public.orcamento_itens (orcamento_id, ambiente, servico, descricao, mo, ma, responsavel, ordem)
    select p_id, x.i->>'ambiente', x.i->>'servico', coalesce(x.i->>'descricao', ''), coalesce((x.i->>'mo')::numeric, 0), coalesce((x.i->>'ma')::numeric, 0), x.i->>'responsavel', x.n - 1
      from jsonb_array_elements(p_itens) with ordinality x(i, n);
  end if;
  update public.orcamentos set margem_percentual = coalesce(p_margem, margem_percentual), acrescimo = coalesce(p_acrescimo, acrescimo), atualizado_em = now() where id = p_id;

  select coalesce(jsonb_agg(to_jsonb(i) - 'id' - 'orcamento_id' - 'ordem' order by i.ordem, i.id), '[]') into v_novos from public.orcamento_itens i where i.orcamento_id = p_id;
  v_depois := public.total_orcamento_interno(p_id);
  v_mudou := v_novos <> v_itens or coalesce(p_margem, o.margem_percentual) <> o.margem_percentual or coalesce(p_acrescimo, o.acrescimo) <> o.acrescimo;
  -- já aprovado alguma vez: voltar a etapa para "Enviado" não dispensa a confirmação
  v_decidido := (o.aprovado_em is not null or o.status in ('aprovado', 'em_execucao', 'finalizado')) and v_depois <> v_antes;

  if v_decidido and (v_motivo is null or upper(btrim(coalesce(p_confirmacao, ''))) <> upper(o.numero)) then
    raise exception 'Este orçamento já foi aprovado e a alteração muda o total ao cliente. Digite o número (%) e informe o motivo para confirmar.', o.numero
      using errcode = 'PT409', detail = jsonb_build_object('total_antes', v_antes, 'total_depois', v_depois)::text;
  end if;

  if v_mudou and o.status not in ('pendente', 'em_preparacao') then
    insert into public.orcamento_versoes (orcamento_id, numero, status, itens, margem_percentual, acrescimo, total, total_novo, motivo, autor_id, autor_nome)
    values (p_id, o.numero, o.status, v_itens, o.margem_percentual, o.acrescimo, v_antes, v_depois, left(v_motivo, 1000), auth.uid(), v_nome);
  end if;
  if v_decidido then
    insert into public.auditoria (acao, detalhe, alvo_tipo, alvo_id, autor_id, autor_nome, autor_role)
    values ('Alterou o total de orçamento já aprovado',
            o.numero || ': de R$ ' || replace(to_char(v_antes, 'FM999999990.00'), '.', ',') || ' para R$ ' || replace(to_char(v_depois, 'FM999999990.00'), '.', ',') || ' · motivo: ' || left(v_motivo, 1000),
            'orcamento', p_id::text, auth.uid(), v_nome, v_role);
  end if;
  return jsonb_build_object('total_antes', v_antes, 'total_depois', v_depois, 'total_aprovado_mudou', v_decidido);
end $$;
revoke all on function public.salvar_valores_orcamento(uuid, jsonb, numeric, numeric, text, text) from public, anon, service_role;
grant execute on function public.salvar_valores_orcamento(uuid, jsonb, numeric, numeric, text, text) to authenticated;
