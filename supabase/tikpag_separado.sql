-- Boleto exclusivo do TikPag, baixa numa transação só e InfinitePay apenas para quem não usa TikPag (AE Patrimônio).

-- Um boleto do TikPag em aberto por conta: dois cliques ao mesmo tempo não criam dois boletos.
create unique index if not exists cobrancas_um_tikpag_aberto on public.cobrancas (lancamento_id) where tipo_cobranca = 'TIKPAG' and status in ('pendente','vencida');

-- Baixa de um pagamento avisado (cobrança OU Pix do PDF). Tudo com as linhas travadas, na mesma ordem da conciliação:
-- avisos repetidos, dois meios pagos juntos e a rotina de 3 horas contam o dinheiro uma vez só, e uma falha no meio desfaz tudo.
-- Devolve: baixado | parcial | a_mais | duplicado | ja_baixado | sem_conta | conta_cancelada
create or replace function public.baixar_pagamento(p_cobranca uuid, p_pix uuid, p_status text, p_payment text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c cobrancas%rowtype; x orcamento_pix_estatico%rowtype; l lancamentos%rowtype; v_orc uuid; v_lanc uuid; v numeric; v_pago numeric; r text;
        v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  if (p_cobranca is null) = (p_pix is null) then raise exception 'informe a cobrança ou o Pix'; end if;
  if p_status not in ('aprovado','no_caixa') then raise exception 'situação inválida'; end if;
  if p_cobranca is not null then
    select lancamento_id into v_lanc from cobrancas where id = p_cobranca;
    select orcamento_id into v_orc from lancamentos where id = v_lanc;
  else
    select orcamento_id into v_orc from orcamento_pix_estatico where id = p_pix;
  end if;
  if v_orc is not null then perform 1 from orcamentos where id = v_orc for update; end if;
  if v_lanc is not null then select * into l from lancamentos where id = v_lanc for update;
  else select * into l from lancamentos where orcamento_id = v_orc and tipo = 'receber' and origem = 'orcamento' and status <> 'cancelado' for update; end if;

  if p_cobranca is not null then
    select * into c from cobrancas where id = p_cobranca for update;
    if not found then raise exception 'cobrança não encontrada'; end if;
    if c.status in ('aprovado','no_caixa') then
      if p_status = 'no_caixa' and c.status = 'aprovado' then update cobrancas set status = 'no_caixa', atualizado_em = now() where id = c.id; end if;
      return jsonb_build_object('r','ja_baixado');
    end if;
    update cobrancas set status = p_status, pago_em = coalesce(pago_em, now()), atualizado_em = now() where id = c.id;
    v := c.valor;
  else
    select * into x from orcamento_pix_estatico where id = p_pix for update;
    if not found then raise exception 'Pix não encontrado'; end if;
    if x.status = 'pago' then return jsonb_build_object('r','ja_baixado'); end if;
    update orcamento_pix_estatico set status = 'pago', pago_em = now(), asaas_payment_id = coalesce(p_payment, asaas_payment_id) where id = x.id;
    v := x.valor;
  end if;

  if l.id is null then return jsonb_build_object('r','sem_conta','valor',v); end if;
  if l.status = 'cancelado' then return jsonb_build_object('r','conta_cancelada','valor',v,'lancamento_id',l.id); end if;
  if l.status = 'pago' or l.valor_pago >= l.valor - 0.009 then return jsonb_build_object('r','duplicado','valor',v,'lancamento_id',l.id); end if;

  v_pago := least(l.valor, round(l.valor_pago + v, 2));
  r := case when l.valor_pago + v > l.valor + 0.009 then 'a_mais' when v_pago >= l.valor - 0.009 then 'baixado' else 'parcial' end;
  update lancamentos set valor_pago = v_pago, status = case when v_pago >= valor - 0.009 then 'pago' else status end, data_pagamento = v_hoje, atualizado_em = now() where id = l.id;
  if l.orcamento_id is not null and l.origem = 'orcamento' then
    update orcamentos set valor_pago = v_pago, pagamento_cliente_status = case when v_pago >= l.valor - 0.009 then 'pago_total' else 'entrada_paga' end,
      pagamento_verificado_em = now(), atualizado_em = now() where id = l.orcamento_id;
  end if;
  return jsonb_build_object('r',r,'valor',v,'lancamento_id',l.id);
end $$;
revoke all on function public.baixar_pagamento(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.baixar_pagamento(uuid, uuid, text, text) to service_role;

-- InfinitePay fica só em quem não usa TikPag; cliente novo já nasce no Asaas (Pix) + TikPag.
alter table public.clientes alter column pagamento_provedor set default 'asaas';
update public.clientes set pagamento_provedor = 'asaas' where tikpag_habilitado is not false and pagamento_provedor = 'infinitepay';
