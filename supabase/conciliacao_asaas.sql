-- Conciliação bancária com o Asaas: cópia do extrato e o que cada linha virou no sistema.
create table if not exists public.asaas_extrato (
  id text primary key,                       -- id da movimentação no Asaas
  data date not null,
  tipo text not null,
  valor numeric(12,2) not null,
  descricao text,
  payment_id text,
  transfer_id text,
  situacao text not null check (situacao in ('conciliado','confirmar','conferir','neutro')),
  motivo text,
  lancamento_id uuid references public.lancamentos(id) on delete set null,
  cobranca_id uuid references public.cobrancas(id) on delete set null,
  pix_id uuid references public.orcamento_pix_estatico(id) on delete set null,
  somou boolean not null default false,      -- true quando ESTA linha aumentou o valor pago da conta
  resolvido_por text,
  resolvido_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists asaas_extrato_data_idx on public.asaas_extrato(data desc);
create index if not exists asaas_extrato_lanc_idx on public.asaas_extrato(lancamento_id);
create index if not exists asaas_extrato_pay_idx on public.asaas_extrato(payment_id);

create table if not exists public.asaas_conciliacao (
  id int primary key default 1 check (id = 1),
  ultima_em timestamptz, saldo numeric(12,2), aviso text, erro text
);
insert into public.asaas_conciliacao (id) values (1) on conflict do nothing;

alter table public.asaas_extrato enable row level security;
alter table public.asaas_conciliacao enable row level security;
drop policy if exists asaas_extrato_dono on public.asaas_extrato;
create policy asaas_extrato_dono on public.asaas_extrato for select to authenticated using ((select public.is_dono()));
drop policy if exists asaas_conciliacao_dono on public.asaas_conciliacao;
create policy asaas_conciliacao_dono on public.asaas_conciliacao for select to authenticated using ((select public.is_dono()));
revoke insert, update, delete, truncate on public.asaas_extrato, public.asaas_conciliacao from anon, authenticated;

-- Liga uma linha do extrato a uma conta a receber. Tudo numa transação, com as linhas travadas:
-- dois cliques, o aviso do Asaas e a rotina automática ao mesmo tempo contam o dinheiro uma vez só.
create or replace function public.conciliar_asaas(p_id text, p_lancamento uuid, p_somar boolean, p_quem text)
returns text language plpgsql security definer set search_path to 'public' as $$
declare m asaas_extrato%rowtype; l lancamentos%rowtype; c cobrancas%rowtype; x orcamento_pix_estatico%rowtype;
        v_somar boolean := p_somar; v_pago numeric; v_orc uuid;
begin
  select * into m from asaas_extrato where id = p_id for update;
  if not found then raise exception 'movimento não encontrado'; end if;
  if m.situacao = 'conciliado' then return 'ja_conciliado'; end if;
  if m.valor <= 0 then raise exception 'só entradas podem ser ligadas a uma conta a receber'; end if;

  -- mesma ordem de travas do gatilho do orçamento (orçamento, depois lançamento)
  select orcamento_id into v_orc from lancamentos where id = p_lancamento;
  if v_orc is not null then perform 1 from orcamentos where id = v_orc for update; end if;
  select * into l from lancamentos where id = p_lancamento for update;
  if not found or l.tipo <> 'receber' then raise exception 'conta a receber não encontrada'; end if;
  if l.status = 'cancelado' then raise exception 'esta conta está cancelada'; end if;

  -- o aviso do Asaas já deu baixa nesta cobrança? então só confirma, sem somar de novo
  if m.cobranca_id is not null then
    select * into c from cobrancas where id = m.cobranca_id for update;
    if c.status in ('aprovado','no_caixa') and c.lancamento_id = l.id then v_somar := false; end if;
    update cobrancas set status = 'no_caixa', pago_em = coalesce(pago_em, m.data::timestamptz), atualizado_em = now() where id = c.id;
  end if;
  if m.pix_id is not null then
    select * into x from orcamento_pix_estatico where id = m.pix_id for update;
    -- Pix pago antes da aprovação fica "pago" sem ter somado em conta nenhuma: esse ainda precisa somar.
    -- Os 5 minutos evitam cruzar com o aviso do Asaas, que marca o Pix e soma logo em seguida.
    if x.status = 'pago' and x.orcamento_id = l.orcamento_id and (l.valor_pago >= x.valor or x.pago_em > now() - interval '5 minutes') then v_somar := false; end if;
    update orcamento_pix_estatico set status = 'pago', pago_em = coalesce(pago_em, now()), asaas_payment_id = coalesce(asaas_payment_id, m.payment_id) where id = x.id;
  end if;

  if v_somar then
    v_pago := round(l.valor_pago + m.valor, 2);
    if v_pago > l.valor + 0.009 then raise exception 'o valor passa do que falta receber nesta conta'; end if;
    update lancamentos set valor_pago = v_pago, status = case when v_pago >= valor - 0.009 then 'pago' else status end,
      data_pagamento = m.data, atualizado_em = now() where id = l.id;
    if l.orcamento_id is not null and l.origem = 'orcamento' then
      update orcamentos set valor_pago = v_pago, pagamento_cliente_status = case when v_pago >= l.valor - 0.009 then 'pago_total' else 'entrada_paga' end,
        pagamento_verificado_em = now(), atualizado_em = now() where id = l.orcamento_id;
    end if;
  end if;

  -- o comprovante que a imobiliária mandou deste mesmo valor sai da fila, para não ser somado de novo à mão
  update orcamento_comprovantes set verificado = true where id = (
    select id from orcamento_comprovantes where orcamento_id = l.orcamento_id and not verificado and abs(valor - m.valor) < 0.01
    order by abs(data_pagamento - m.data) limit 1);

  update asaas_extrato set situacao = 'conciliado', motivo = null, lancamento_id = l.id, somou = v_somar, resolvido_por = p_quem, resolvido_em = now() where id = m.id;
  insert into auditoria (acao, detalhe, alvo_tipo, alvo_id, autor_nome, autor_role)
  values (case when v_somar then 'Baixa pela conciliação do Asaas' else 'Pagamento conferido no extrato do Asaas' end,
          l.descricao || ', R$ ' || replace(m.valor::text, '.', ','), 'lancamento', l.id, p_quem, 'sistema');
  return case when v_somar then 'baixado' else 'conferido' end;
end $$;
revoke all on function public.conciliar_asaas(text, uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.conciliar_asaas(text, uuid, boolean, text) to service_role;
