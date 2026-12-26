-- Boleto exclusivo do TikPag, baixa numa transação só e InfinitePay apenas para quem não usa TikPag (AE Patrimônio).

-- Um boleto do TikPag em aberto por conta: dois cliques ao mesmo tempo não criam dois boletos.
create unique index if not exists cobrancas_um_tikpag_aberto on public.cobrancas (lancamento_id) where tipo_cobranca = 'TIKPAG' and status in ('pendente','vencida');

-- Quando o cliente abriu o TikPag pela última vez com o boleto ainda no prazo.
alter table public.cobrancas add column if not exists aberto_em timestamptz;

-- Baixa de um pagamento avisado (cobrança OU Pix do PDF). Tudo com as linhas travadas, na mesma ordem da conciliação:
-- avisos repetidos, dois meios pagos juntos e a rotina de 3 horas contam o dinheiro uma vez só, e uma falha no meio desfaz tudo.
-- Devolve: baixado | parcial | a_mais | duplicado | ja_baixado | sem_conta | conta_cancelada | conferir
drop function if exists public.baixar_pagamento(uuid, uuid, text, text);
create or replace function public.baixar_pagamento(p_cobranca uuid, p_pix uuid, p_status text, p_payment text, p_origem text, p_data date default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c cobrancas%rowtype; x orcamento_pix_estatico%rowtype; l lancamentos%rowtype; o orcamentos%rowtype; v_orc uuid; v_lanc uuid; v numeric; v_antes numeric; v_total numeric; v_pago numeric; v_explicado numeric; r text;
        v_dia date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
begin
  if (p_cobranca is null) = (p_pix is null) then raise exception 'informe a cobrança ou o Pix'; end if;
  if p_status not in ('aprovado','no_caixa') then raise exception 'situação inválida'; end if;
  if p_cobranca is not null then
    select lancamento_id into v_lanc from cobrancas where id = p_cobranca;
    select orcamento_id into v_orc from lancamentos where id = v_lanc;
  else
    select orcamento_id into v_orc from orcamento_pix_estatico where id = p_pix;
  end if;
  if v_orc is not null then select * into o from orcamentos where id = v_orc for update; end if;
  if v_lanc is not null then select * into l from lancamentos where id = v_lanc for update;
  else select * into l from lancamentos where orcamento_id = v_orc and tipo = 'receber' and origem = 'orcamento' and status <> 'cancelado' for update; end if;

  if p_cobranca is not null then
    select * into c from cobrancas where id = p_cobranca for update;
    if not found then raise exception 'cobrança não encontrada'; end if;
    if c.status in ('aprovado','no_caixa') then
      if p_status = 'no_caixa' and c.status = 'aprovado' then update cobrancas set status = 'no_caixa', atualizado_em = now() where id = c.id; end if;
      return jsonb_build_object('r','ja_baixado','lancamento_id',l.id);
    end if;
    v := c.valor;
  else
    select * into x from orcamento_pix_estatico where id = p_pix for update;
    if not found then raise exception 'Pix não encontrado'; end if;
    if x.status = 'pago' then return jsonb_build_object('r','ja_baixado','lancamento_id',l.id); end if;
    v := x.valor;
  end if;

  v_antes := coalesce(l.valor_pago, o.valor_pago, 0);
  v_total := l.valor;
  if l.id is null then r := case when o.status in ('aprovado','em_execucao','finalizado') then 'conta_cancelada' else 'sem_conta' end;
  elsif l.status = 'cancelado' then r := 'conta_cancelada'; end if;

  -- Já existe dinheiro registrado à mão: pode ser este mesmo. Não marca nem soma; a conciliação leva para o dono decidir.
  -- Exceção: cobrança do saldo, que só nasce depois da entrada. A InfinitePay não passa pela conciliação, então soma como sempre.
  if r is distinct from 'conta_cancelada' and coalesce(c.provedor,'asaas') = 'asaas' then
    select coalesce((select sum(valor) from cobrancas where lancamento_id = l.id and status in ('aprovado','no_caixa')),0)
         + coalesce((select sum(valor) from orcamento_pix_estatico where orcamento_id = v_orc and status = 'pago'),0)
         + coalesce((select sum(valor) from asaas_extrato where lancamento_id = l.id and somou and cobranca_id is null and pix_id is null),0) into v_explicado;
    if v_antes > v_explicado + 0.009 and not (coalesce(c.parcela,'') = 'saldo' and v <= v_total - v_antes + 0.009) then r := 'conferir'; end if;
  end if;

  if r is distinct from 'conferir' then
    if p_cobranca is not null then update cobrancas set status = p_status, pago_em = coalesce(pago_em, now()), atualizado_em = now() where id = c.id;
    else update orcamento_pix_estatico set status = 'pago', pago_em = now(), asaas_payment_id = coalesce(p_payment, asaas_payment_id) where id = x.id; end if;
  end if;

  if r = 'sem_conta' then
    -- pagou antes da aprovação: fica guardado no orçamento, e a conta já nasce com este valor quando for aprovado
    update orcamentos set valor_pago = valor_pago + v, pagamento_cliente_status = 'entrada_paga', pagamento_verificado_em = now(), atualizado_em = now() where id = v_orc;
  elsif r is null and (l.status = 'pago' or v_antes >= v_total - 0.009) then r := 'duplicado';
  elsif r is null then
    v_pago := least(v_total, round(v_antes + v, 2));
    r := case when v_antes + v > v_total + 0.009 then 'a_mais' when v_pago >= v_total - 0.009 then 'baixado' else 'parcial' end;
    update lancamentos set valor_pago = v_pago, status = case when v_pago >= valor - 0.009 then 'pago' else status end, data_pagamento = v_dia, atualizado_em = now() where id = l.id;
    if l.orcamento_id is not null and l.origem = 'orcamento' then
      update orcamentos set valor_pago = v_pago, pagamento_cliente_status = case when v_pago >= v_total - 0.009 then 'pago_total' else 'entrada_paga' end,
        pagamento_verificado_em = now(), atualizado_em = now() where id = l.orcamento_id;
    end if;
  end if;

  -- o aviso fica na mesma transação: não existe pagamento em dobro sem alerta
  insert into auditoria (acao, detalhe, alvo_tipo, alvo_id, autor_nome, autor_role) values (
    case r when 'duplicado' then 'ATENÇÃO: pagamento em duplicidade, devolver ao cliente'
           when 'a_mais' then 'ATENÇÃO: cliente pagou mais do que faltava, devolver a diferença'
           when 'conta_cancelada' then 'ATENÇÃO: pagamento de uma conta cancelada'
           when 'conferir' then 'ATENÇÃO: pagamento recebido numa conta com baixa manual, confira na conciliação'
           when 'sem_conta' then 'Pagamento recebido antes da aprovação do orçamento'
           else 'Pagamento recebido (' || p_origem || ')' end,
    coalesce(l.descricao, x.descricao, c.observacao, '') || ', R$ ' || replace(to_char(v,'FM999999990.00'),'.',',') || ' (' || p_origem || ')',
    case when l.id is null then 'orcamento' else 'lancamento' end, coalesce(l.id, v_orc)::text, p_origem, 'sistema');
  return jsonb_build_object('r',r,'valor',v,'lancamento_id',l.id);
end $$;
revoke all on function public.baixar_pagamento(uuid, uuid, text, text, text, date) from public, anon, authenticated;
grant execute on function public.baixar_pagamento(uuid, uuid, text, text, text, date) to service_role;

-- Baixa manual e reabertura: conta e orçamento mudam juntos (senão o PDF e o lembrete cobram de novo),
-- e só se ninguém mexeu no valor desde que a tela foi aberta.
create or replace function public.ajustar_recebido(p_lancamento uuid, p_antes numeric, p_pago numeric, p_data date)
returns void language plpgsql security definer set search_path to 'public' as $$
declare l lancamentos%rowtype; v_orc uuid; v_quitou boolean;
begin
  select orcamento_id into v_orc from lancamentos where id = p_lancamento;
  if v_orc is not null then perform 1 from orcamentos where id = v_orc for update; end if;
  select * into l from lancamentos where id = p_lancamento for update;
  if not found or l.tipo <> 'receber' then raise exception 'conta a receber não encontrada'; end if;
  if l.valor_pago <> p_antes then raise exception 'entrou um pagamento agora mesmo nesta conta, atualize a tela'; end if;
  if p_pago < 0 or p_pago > l.valor then raise exception 'valor inválido'; end if;
  v_quitou := p_pago >= l.valor - 0.009;
  update lancamentos set valor_pago = p_pago, status = case when v_quitou then 'pago' when p_pago = 0 or l.status in ('pago','cancelado') then 'previsto' else l.status end,
    data_pagamento = case when p_pago > 0 then p_data end, atualizado_em = now() where id = l.id;
  if v_orc is not null and l.origem = 'orcamento' then
    update orcamentos set valor_pago = p_pago, pagamento_cliente_status = case when v_quitou then 'pago_total' when p_pago > 0 then 'entrada_paga' else 'aguardando' end,
      pagamento_verificado_em = now(), atualizado_em = now() where id = v_orc;
  end if;
end $$;
revoke all on function public.ajustar_recebido(uuid, numeric, numeric, date) from public, anon, authenticated;
grant execute on function public.ajustar_recebido(uuid, numeric, numeric, date) to service_role;

-- Contas encerradas que ainda têm boleto, link ou Pix aberto (o cancelamento falhou na hora): a rotina de 3 horas tenta de novo.
-- O que já aparece no extrato foi pago, não tem o que cancelar.
create or replace function public.contas_com_sobra()
returns uuid[] language sql stable security definer set search_path to 'public' as $$
  select coalesce(array_agg(id), '{}') from (select l.id from lancamentos l where l.tipo = 'receber' and l.status in ('pago','cancelado') and (
    exists (select 1 from cobrancas c where c.lancamento_id = l.id and c.status in ('pendente','vencida') and not exists (select 1 from asaas_extrato e where e.cobranca_id = c.id))
    or (l.origem = 'orcamento' and exists (select 1 from orcamento_pix_estatico p where p.orcamento_id = l.orcamento_id and p.status = 'ativo' and not exists (select 1 from asaas_extrato e where e.pix_id = p.id))
        and not exists (select 1 from lancamentos a where a.orcamento_id = l.orcamento_id and a.tipo = 'receber' and a.origem = 'orcamento' and a.status not in ('pago','cancelado')))
  ) limit 20) s $$;
revoke all on function public.contas_com_sobra() from public, anon, authenticated;
grant execute on function public.contas_com_sobra() to service_role;

-- InfinitePay fica só em quem não usa TikPag; cliente novo já nasce no Asaas (Pix) + TikPag.
alter table public.clientes alter column pagamento_provedor set default 'asaas';
update public.clientes set pagamento_provedor = 'asaas' where tikpag_habilitado is not false and pagamento_provedor = 'infinitepay';
-- Os links antigos da InfinitePay desses clientes saem da frente (travavam "Gerar cobrança" e "Negociar"). Se alguém pagar um deles, a baixa entra do mesmo jeito.
update public.cobrancas cb set status = 'cancelada', atualizado_em = now() from public.lancamentos l join public.clientes c on c.id = l.cliente_id
  where cb.lancamento_id = l.id and cb.provedor = 'infinitepay' and cb.status = 'pendente' and c.pagamento_provedor = 'asaas';

-- Baixas manuais antigas que não chegaram ao orçamento (o lembrete e o PDF ainda cobravam).
update public.orcamentos o set valor_pago = l.valor_pago, pagamento_cliente_status = case when l.status = 'pago' then 'pago_total' else 'entrada_paga' end
  from public.lancamentos l where l.orcamento_id = o.id and l.tipo = 'receber' and l.origem = 'orcamento' and l.status <> 'cancelado' and l.valor_pago > o.valor_pago;
