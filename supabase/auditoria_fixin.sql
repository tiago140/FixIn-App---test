-- Correções da auditoria de 27/12/2026. Rodar inteiro, uma vez, ANTES de publicar o código. Pode repetir sem dano.
-- Não apaga tabela nem dado. Para voltar atrás: auditoria_fixin_desfazer.sql (volte o código primeiro).
begin;

-- ===== E-02: sem imobiliária, a comparação dava nulo e o bloqueio não disparava. Só imobiliária ativa responde pelo que é dela. =====
CREATE OR REPLACE FUNCTION public.responder_orcamento(p_orcamento_id uuid, p_novo_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cliente_id uuid; v_status_atual text; v_nome text;
begin
  if p_novo_status not in ('aprovado','rejeitado') then raise exception 'status inválido'; end if;
  select cliente_id, status into v_cliente_id, v_status_atual from public.orcamentos where id = p_orcamento_id for update;
  if v_cliente_id is null then raise exception 'orçamento não encontrado'; end if;
  if v_cliente_id is distinct from public.current_cliente_id() or public."current_role"() is distinct from 'imobiliaria' then raise exception 'sem permissão para este orçamento'; end if;
  if v_status_atual in ('pendente', 'em_preparacao') then
    raise exception 'orçamento ainda em preparação pela FixIn: a aprovação libera quando ele for enviado';
  end if;
  if v_status_atual <> 'enviado' then raise exception 'orçamento não está mais aguardando decisão'; end if;
  select nome_completo into v_nome from public.profiles where id = auth.uid();
  update public.orcamentos
     set status = p_novo_status,
         aprovado_em = case when p_novo_status = 'aprovado' then now() else aprovado_em end,
         aprovado_por_nome = case when p_novo_status = 'aprovado' then v_nome else aprovado_por_nome end,
         aprovado_por_id = case when p_novo_status = 'aprovado' then auth.uid() else aprovado_por_id end,
         atualizado_em = now()
   where id = p_orcamento_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.cancelar_visita_propria(p_visita_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cliente_id uuid;
  v_status text;
begin
  select cliente_id, status into v_cliente_id, v_status from public.visitas where id = p_visita_id;
  if v_cliente_id is null then raise exception 'visita não encontrada'; end if;
  if v_cliente_id is distinct from public.current_cliente_id() or public."current_role"() is distinct from 'imobiliaria' then raise exception 'sem permissão'; end if;
  if v_status <> 'pendente' then raise exception 'só é possível cancelar visitas ainda pendentes'; end if;

  update public.visitas set status = 'cancelada', atualizado_em = now() where id = p_visita_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.responder_visita_imobiliaria(p_visita_id uuid, p_novo_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_visita record;
begin
  if p_novo_status not in ('confirmada', 'cancelada') then
    raise exception 'status inválido';
  end if;

  select * into v_visita from public.visitas where id = p_visita_id;
  if v_visita is null then
    raise exception 'visita não encontrada';
  end if;
  if v_visita.cliente_id is distinct from public.current_cliente_id() or public."current_role"() is distinct from 'imobiliaria' then
    raise exception 'esta visita não é da sua imobiliária';
  end if;

  if v_visita.status = 'pendente' and p_novo_status = 'cancelada' then
    update public.visitas set status = 'cancelada', atualizado_em = now() where id = p_visita_id;
  elsif v_visita.status = 'sugerida' and p_novo_status = 'confirmada' then
    update public.visitas set status = 'confirmada', data_hora = v_visita.data_hora_sugerida, atualizado_em = now() where id = p_visita_id;
  elsif v_visita.status = 'sugerida' and p_novo_status = 'cancelada' then
    update public.visitas set status = 'cancelada', atualizado_em = now() where id = p_visita_id;
  else
    raise exception 'essa mudança de status não é permitida nesse momento';
  end if;
end;
$function$;

-- ===== E-03: comprovante da imobiliária nasce sempre sem conferência e no nome de quem enviou. =====
alter policy comprovantes_insert_imobiliaria on public.orcamento_comprovantes
  with check (meu_orcamento(orcamento_id) and verificado is not true and enviado_por = (select auth.uid()));

-- ===== E-04: a imobiliária muda o chamado pela rota do servidor (só status e prioridade), nunca direto na tabela. =====
alter policy chamados_update on public.chamados using (is_master()) with check (is_master());

-- ===== E-05: estorno tem valor, documento e Pix: na imobiliária, só o administrador lê. =====
alter policy estornos_select on public.estornos
  using (is_master() or (cliente_id = current_cliente_id() and is_imobiliaria_admin()));

-- ===== E-12: nome, papel e data de quem escreve vêm do cadastro, não do navegador. O servidor (sem usuário) segue como antes. =====
create or replace function public.trg_autor_do_perfil() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if auth.uid() is not null then
    select nome_completo, role into new.autor_nome, new.autor_role from public.profiles where id = auth.uid();
    new.criado_em := now();
  end if;
  return new;
end $$;
revoke all on function public.trg_autor_do_perfil() from public, anon, authenticated;
create or replace trigger autor_do_perfil before insert on public.mensagens for each row execute function public.trg_autor_do_perfil();
create or replace trigger autor_do_perfil before insert on public.auditoria for each row execute function public.trg_autor_do_perfil();
alter policy auditoria_insert on public.auditoria
  with check (autor_id = (select auth.uid()) and "current_role"() in ('master', 'imobiliaria'));
-- as mensagens de chamado são sempre gravadas pelo servidor
alter policy chamado_msg_insert on public.chamado_mensagens with check (is_master() and autor_tipo in ('master', 'fixin'));

-- ===== E-17: quem foi desativado perde o acesso na hora, sem esperar o token vencer. =====
alter policy rv_orcamentos_master on public.rv_orcamentos using (is_master()) with check (is_master());
alter policy renova_entradas_master on public.renova_entradas using (is_master()) with check (is_master());
alter policy laudo_final_prestador on public.os_laudos_finalizacao
  using (exists (select 1 from public.ordens_servico o where o.id = os_laudos_finalizacao.os_id and o.prestador_id = current_prestador_id()));
alter policy "upload autenticado docfiscais" on storage.objects with check (bucket_id = 'documentos-fiscais' and public.is_master());
alter policy "upload autenticado pdfs" on storage.objects with check (bucket_id = 'orcamentos-pdfs' and public.is_master());
-- a imobiliária só envia para a pasta de um orçamento dela
alter policy "upload autenticado chatanexos" on storage.objects with check (bucket_id = 'chat-anexos' and (public.is_master()
  or case when split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$' then public.meu_orcamento(split_part(name, '/', 1)::uuid) else false end));
alter policy "upload autenticado comprovantes" on storage.objects with check (bucket_id = 'comprovantes-pagamento' and (public.is_master()
  or case when split_part(name, '/', 1) ~ '^[0-9a-fA-F-]{36}$' then public.meu_orcamento(split_part(name, '/', 1)::uuid) else false end));

CREATE OR REPLACE FUNCTION public.solicitar_visita(p_endereco text, p_data_hora timestamp with time zone, p_observacoes text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cliente_id uuid;
  v_nome text;
  v_novo_id uuid;
begin
  select cliente_id into v_cliente_id from public.profiles where id = auth.uid() and role = 'imobiliaria' and ativo;
  if v_cliente_id is null then
    raise exception 'apenas usuários de imobiliária podem solicitar visita';
  end if;
  select nome_completo into v_nome from public.profiles where id = auth.uid();

  insert into public.visitas (cliente_id, endereco, data_hora, observacoes, status, criado_por_role, solicitado_por, criado_por)
  values (v_cliente_id, p_endereco, p_data_hora, p_observacoes, 'pendente', 'imobiliaria', v_nome, auth.uid())
  returning id into v_novo_id;

  return v_novo_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.solicitar_orcamento(p_endereco text, p_tipo text, p_descricao text, p_nome_cliente_final text, p_cpf_cliente_final text, p_cnpj_cliente_final text, p_itens jsonb DEFAULT '[]'::jsonb, p_vistoria_texto text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_cliente_id uuid;
  v_nome text;
  v_novo_id uuid;
  v_item jsonb;
  v_ordem int := 0;
begin
  select cliente_id into v_cliente_id from public.profiles where id = auth.uid() and role = 'imobiliaria' and ativo;
  if v_cliente_id is null then
    raise exception 'apenas usuários de imobiliária podem solicitar';
  end if;
  select nome_completo into v_nome from public.profiles where id = auth.uid();

  insert into public.orcamentos (cliente_id, endereco, tipo, descricao_solicitacao, solicitado_por,
    nome_cliente_final, cpf_cliente_final, cnpj_cliente_final, status, margem_percentual, vistoria_texto_bruto, criado_por)
  values (v_cliente_id, p_endereco, coalesce(p_tipo,'rescisao'), p_descricao, v_nome,
    p_nome_cliente_final, p_cpf_cliente_final, p_cnpj_cliente_final, 'pendente', 0, p_vistoria_texto, auth.uid())
  returning id into v_novo_id;

  if p_itens is not null and jsonb_array_length(p_itens) > 0 then
    for v_item in select * from jsonb_array_elements(p_itens)
    loop
      insert into public.orcamento_itens (orcamento_id, ambiente, servico, descricao, mo, ma, ordem)
      values (
        v_novo_id,
        coalesce(v_item->>'ambiente', 'Geral'),
        coalesce(v_item->>'servico', ''),
        coalesce(v_item->>'descricao', ''),
        coalesce((v_item->>'mo')::numeric, 0),
        coalesce((v_item->>'ma')::numeric, 0),
        v_ordem
      );
      v_ordem := v_ordem + 1;
    end loop;
  end if;

  return v_novo_id;
end;
$function$;

-- ===== E-24: a regra não conhecia os autores que o sistema grava, e a resposta da equipe sumia. =====
alter table public.chamado_mensagens drop constraint chamado_mensagens_autor_tipo_check,
  add constraint chamado_mensagens_autor_tipo_check check (autor_tipo in ('externo', 'imobiliaria', 'master', 'fixin', 'sistema'));

-- ===== E-07: valor recebido, pagamento ao prestador e parcelamento só o dono muda, também direto no banco. O servidor (sem usuário) passa. =====
create or replace function public.trg_orcamento_financeiro_do_dono() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  -- pg_trigger_depth() > 1: ajuste feito pelo próprio banco (conta e orçamento em dia), não pela pessoa
  if auth.uid() is not null and pg_trigger_depth() = 1 and not public.is_dono() then raise exception 'só o dono altera pagamentos do orçamento'; end if;
  return new;
end $$;
revoke all on function public.trg_orcamento_financeiro_do_dono() from public, anon, authenticated;
create or replace trigger orcamento_financeiro_do_dono before update on public.orcamentos for each row
when ((old.valor_pago, old.pagamento_prestador_status, old.valor_entrada_prestador, old.parcelado_negociado)
  is distinct from (new.valor_pago, new.pagamento_prestador_status, new.valor_entrada_prestador, new.parcelado_negociado))
execute function public.trg_orcamento_financeiro_do_dono();

-- ===== C-01: a conta do prestador só acompanha o orçamento quando algo do prestador muda, e o que já foi pago nunca diminui. =====
-- Desfazer um pagamento é só no Financeiro (reabrir).
CREATE OR REPLACE FUNCTION public.trg_orcamento_sync_lancamentos()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pago numeric; v_valor numeric; c lancamentos%rowtype; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  perform public.gerar_lancamentos_orcamento(new.id);

  if new.valor_pago is distinct from old.valor_pago then
    update lancamentos l set
      valor_pago = least(l.valor, coalesce(new.valor_pago,0)),
      status = case when coalesce(new.valor_pago,0) >= l.valor then 'pago' else 'previsto' end,
      data_pagamento = case when coalesce(new.valor_pago,0) > 0 then coalesce(l.data_pagamento, v_hoje) else null end,
      atualizado_em = now()
    where l.orcamento_id = new.id and l.tipo = 'receber' and l.origem = 'orcamento' and l.status <> 'cancelado';
  end if;

  if (new.prestador_id, new.valor_combinado_prestador, new.valor_entrada_prestador, new.pagamento_prestador_status)
     is distinct from (old.prestador_id, old.valor_combinado_prestador, old.valor_entrada_prestador, old.pagamento_prestador_status)
     and coalesce(new.valor_combinado_prestador,0) > 0 and new.prestador_id is not null then
    select * into c from lancamentos where orcamento_id = new.id and tipo = 'pagar' and origem = 'orcamento' and status <> 'cancelado' for update;
    if found then
      -- só registra pagamento quando a situação ou a entrada mudou: aumentar o combinado não paga a diferença
      v_pago := greatest(c.valor_pago, case when (new.valor_entrada_prestador, new.pagamento_prestador_status) is not distinct from (old.valor_entrada_prestador, old.pagamento_prestador_status) then 0
        when new.pagamento_prestador_status = 'pago_total' then new.valor_combinado_prestador
        when new.pagamento_prestador_status = 'entrada_paga' then least(coalesce(new.valor_entrada_prestador,0), new.valor_combinado_prestador)
        else 0 end);
      v_valor := greatest(new.valor_combinado_prestador, v_pago);
      update lancamentos set
        prestador_id = case when c.valor_pago > 0 then c.prestador_id else new.prestador_id end, -- pagamento feito fica com quem recebeu
        valor = v_valor,
        valor_pago = v_pago,
        status = case when v_pago >= v_valor then 'pago' when c.status = 'pago' then 'previsto' else c.status end,
        data_pagamento = case when v_pago >= v_valor then coalesce(c.data_pagamento, v_hoje) else c.data_pagamento end,
        atualizado_em = now()
      where id = c.id;
      if v_pago < v_valor and new.pagamento_prestador_status = 'pago_total' then
        update orcamentos set pagamento_prestador_status = case when v_pago > 0 then 'entrada_paga' else 'aguardando' end, valor_entrada_prestador = v_pago where id = new.id;
      end if;
    end if;
  end if;
  return new;
end $function$;

-- Marcar pago ou reabrir a conta do prestador no Financeiro: conta e orçamento mudam juntos (irmã de ajustar_recebido).
create or replace function public.ajustar_pago_prestador(p_lancamento uuid, p_antes numeric, p_pago numeric, p_data date) returns void
language plpgsql security definer set search_path to 'public' as $$
declare l lancamentos%rowtype; v_orc uuid; v_quitou boolean;
begin
  select orcamento_id into v_orc from lancamentos where id = p_lancamento;
  if v_orc is not null then perform 1 from orcamentos where id = v_orc for update; end if;
  select * into l from lancamentos where id = p_lancamento for update;
  if not found or l.tipo <> 'pagar' then raise exception 'conta a pagar não encontrada'; end if;
  if l.valor_pago <> p_antes then raise exception 'esta conta mudou agora mesmo, atualize a tela'; end if;
  if p_pago < 0 or p_pago > l.valor then raise exception 'valor inválido'; end if;
  if p_pago > 0 and l.status <> 'aprovado' then raise exception 'aprove a conta a pagar antes de marcar como paga'; end if;
  v_quitou := p_pago >= l.valor - 0.009;
  update lancamentos set valor_pago = p_pago, status = case when v_quitou then 'pago' when p_pago = 0 then 'previsto' else l.status end,
    data_pagamento = case when p_pago > 0 then p_data end,
    aprovado_por = case when p_pago > 0 then aprovado_por end, aprovado_em = case when p_pago > 0 then aprovado_em end, atualizado_em = now() where id = l.id;
  if v_orc is not null and l.origem = 'orcamento' then
    update orcamentos set pagamento_prestador_status = case when v_quitou then 'pago_total' when p_pago > 0 then 'entrada_paga' else 'aguardando' end,
      valor_entrada_prestador = case when p_pago > 0 and not v_quitou then p_pago else valor_entrada_prestador end, atualizado_em = now() where id = v_orc;
  end if;
end $$;
revoke all on function public.ajustar_pago_prestador(uuid, numeric, numeric, date) from public, anon, authenticated;
grant execute on function public.ajustar_pago_prestador(uuid, numeric, numeric, date) to service_role;

-- ===== C-03: orçamento aprovado que muda de total. Nada recebido: a conta acompanha. Já entrou (ou pode ter entrado) dinheiro: só avisa. =====
-- Nos dois casos fica uma linha na auditoria com o valor de antes e o de depois.
create or replace function public.ajustar_conta_do_orcamento(p_orcamento uuid, p_autor uuid) returns jsonb
language plpgsql security definer set search_path to 'public' as $$
declare o orcamentos%rowtype; l lancamentos%rowtype; v_total numeric; r text;
begin
  select * into o from orcamentos where id = p_orcamento for update;
  if not found or o.status not in ('aprovado','em_execucao','finalizado') then return null; end if;
  select * into l from lancamentos where orcamento_id = o.id and tipo = 'receber' and origem = 'orcamento' and status <> 'cancelado' for update;
  if not found then return null; end if;
  v_total := total_orcamento_interno(o.id);
  if abs(v_total - l.valor) < 0.01 then return null; end if;
  r := case when v_total <= 0 or l.valor_pago > 0 or l.status = 'pago'
    or exists (select 1 from asaas_extrato where lancamento_id = l.id and situacao in ('confirmar','conferir') and valor > 0)
    -- cartão no TikPag pode estar aprovado e ainda não pago aqui
    or exists (select 1 from cobrancas where lancamento_id = l.id and tipo_cobranca = 'TIKPAG' and status in ('pendente','vencida') and aberto_em > now() - interval '5 days')
    then 'conferir' else 'atualizada' end;
  if r = 'atualizada' then update lancamentos set valor = v_total, atualizado_em = now() where id = l.id; end if;
  insert into auditoria (acao, detalhe, alvo_tipo, alvo_id, autor_id, autor_nome, autor_role) values (
    case r when 'atualizada' then 'Orçamento aprovado mudou de valor: conta a receber atualizada' else 'ATENÇÃO: orçamento aprovado mudou de valor, a conta a receber NÃO mudou' end,
    coalesce(o.numero, '') || ': de R$ ' || replace(to_char(l.valor,'FM999999990.00'),'.',',') || ' para R$ ' || replace(to_char(v_total,'FM999999990.00'),'.',',')
      || case when l.valor_pago > 0 then ', já recebido R$ ' || replace(to_char(l.valor_pago,'FM999999990.00'),'.',',') else '' end,
    'orcamento', o.id::text, p_autor, coalesce((select nome_completo from profiles where id = p_autor), 'Sistema'), 'master');
  return jsonb_build_object('r', r, 'lancamento_id', l.id, 'de', l.valor, 'para', v_total);
end $$;
revoke all on function public.ajustar_conta_do_orcamento(uuid, uuid) from public, anon, authenticated;
grant execute on function public.ajustar_conta_do_orcamento(uuid, uuid) to service_role;

-- ===== C-04: o saldo da ordem é reservado com trava. Dois cliques não passam os dois. =====
create or replace function public.reservar_pix_prestador(p_os uuid, p_valor numeric, p_data date, p_quem uuid) returns uuid
language plpgsql security definer set search_path to 'public' as $$
declare o ordens_servico%rowtype; v_saldo numeric; v_mao numeric; v_id uuid;
begin
  select * into o from ordens_servico where id = p_os for update;
  if not found or o.status <> 'aprovada' then raise exception 'esta ordem não está liberada para pagamento'; end if;
  select coalesce(sum(coalesce(mo,0) + coalesce(ma,0)), 0) into v_saldo from os_itens where os_id = p_os;
  v_saldo := round(v_saldo - (select coalesce(sum(valor), 0) from pagamentos_prestador where os_id = p_os and status in ('confirmado','processando')), 2);
  if not (p_valor > 0) or p_valor > v_saldo + 0.005 then raise exception 'o valor passa do saldo da ordem (R$ %)', replace(to_char(greatest(v_saldo, 0),'FM999999990.00'),'.',','); end if;
  -- o dono também pode ter marcado a conta como paga no Financeiro, fora da ordem
  select l.valor_pago - (select coalesce(sum(p.valor), 0) from pagamentos_prestador p join ordens_servico x on x.id = p.os_id where x.orcamento_id = o.orcamento_id and p.status = 'confirmado')
    into v_mao from lancamentos l where l.orcamento_id = o.orcamento_id and l.tipo = 'pagar' and l.origem = 'orcamento' and l.status <> 'cancelado';
  if v_mao > 0.009 then raise exception 'o Financeiro já registra R$ % pagos ao prestador desta obra fora da ordem, confira antes', replace(to_char(v_mao,'FM999999990.00'),'.',','); end if;
  insert into pagamentos_prestador (os_id, prestador_id, valor, data_pagamento, forma, status, criado_por)
  values (o.id, o.prestador_id, p_valor, p_data, 'Pix (Asaas)', 'processando', p_quem) returning id into v_id;
  return v_id;
end $$;
revoke all on function public.reservar_pix_prestador(uuid, numeric, date, uuid) from public, anon, authenticated;
grant execute on function public.reservar_pix_prestador(uuid, numeric, date, uuid) to service_role;

-- ===== C-14: troca os itens numa transação só. Se algo falhar, os itens antigos continuam lá. =====
create or replace function public.trocar_itens_orcamento(p_orcamento uuid, p_itens jsonb) returns void
language plpgsql set search_path to 'public' as $$ -- sem "security definer": vale a regra de acesso de quem chama
begin
  perform 1 from orcamentos where id = p_orcamento for update;
  if not found then raise exception 'orçamento não encontrado'; end if;
  delete from orcamento_itens where orcamento_id = p_orcamento;
  insert into orcamento_itens (orcamento_id, ambiente, servico, descricao, mo, ma, ordem, responsavel)
  select p_orcamento, i.ambiente, i.servico, coalesce(i.descricao, ''), coalesce(i.mo, 0), coalesce(i.ma, 0), i.ordem, i.responsavel
  from jsonb_to_recordset(p_itens) as i(ambiente text, servico text, descricao text, mo numeric, ma numeric, ordem int, responsavel text);
end $$;
revoke all on function public.trocar_itens_orcamento(uuid, jsonb) from public, anon;
grant execute on function public.trocar_itens_orcamento(uuid, jsonb) to authenticated, service_role;

create or replace function public.trocar_itens_os(p_os uuid, p_itens jsonb) returns void
language plpgsql set search_path to 'public' as $$
begin
  perform 1 from ordens_servico where id = p_os for update;
  if not found then raise exception 'ordem não encontrada'; end if;
  delete from os_itens where os_id = p_os;
  insert into os_itens (os_id, ambiente, servico, descricao, mo, ma, ordem)
  select p_os, i.ambiente, i.servico, i.descricao, coalesce(i.mo, 0), coalesce(i.ma, 0), i.ordem
  from jsonb_to_recordset(p_itens) as i(ambiente text, servico text, descricao text, mo numeric, ma numeric, ordem int);
end $$;
revoke all on function public.trocar_itens_os(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.trocar_itens_os(uuid, jsonb) to service_role;

-- ===== M-02: a lista de tabelas do backup vem do banco. Fica de fora só a que guarda a senha da integração. =====
create or replace function public.backup_tabelas() returns table (tabela text, chave text)
language sql stable security definer set search_path to 'public' as $$
  select c.relname::text, (select a.attname::text from pg_index i join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0] where i.indrelid = c.oid and i.indisprimary)
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'renova_integracao' order by 1
$$;
revoke all on function public.backup_tabelas() from public, anon, authenticated;
grant execute on function public.backup_tabelas() to service_role;

-- ===== M-03: o esquema passa a rodar num projeto vazio. A parte depois da linha "DEPOIS DOS DADOS" vem em arquivo separado (lib/backup.js). =====
CREATE OR REPLACE FUNCTION public.backup_esquema()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  out text := '';
  r record;
  cols text;
begin
  out := out || E'-- FixIn: esquema do banco (gerado automaticamente)\n-- Rode no SQL Editor de um projeto Supabase novo. Depois restaure os dados com restaurar.mjs\n\n';
  -- função pode citar outra que ainda não foi criada
  out := out || E'set check_function_bodies = off;\n\n';
  for r in select e.extname, n.nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where n.nspname in ('public','extensions') order by 1 loop
    out := out || format(E'create extension if not exists %I with schema %I;\n', r.extname, r.nspname);
  end loop;
  -- sequências (menos as que a própria coluna identity cria)
  for r in select c.oid, c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='S'
      and not exists (select 1 from pg_depend d where d.objid=c.oid and d.classid='pg_class'::regclass and d.deptype='i') order by c.relname loop
    out := out || format(E'create sequence if not exists public.%I;\n', r.relname);
  end loop;
  -- tabelas
  for r in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by c.relname loop
    select string_agg(format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
        case when a.attnotnull then ' not null' else '' end,
        case when a.attidentity <> '' then ' generated by default as identity'
             when a.attgenerated <> '' then ' generated always as (' || pg_get_expr(d.adbin, d.adrelid) || ') stored'
             when d.adbin is not null then ' default ' || pg_get_expr(d.adbin, d.adrelid) else '' end), E',\n' order by a.attnum)
      into cols
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid = ('public.'||quote_ident(r.relname))::regclass and a.attnum>0 and not a.attisdropped;
    out := out || format(E'create table if not exists public.%I (\n%s\n);\n\n', r.relname, cols);
  end loop;
  -- chaves primárias, únicas e checks; as estrangeiras só depois dos dados
  for r in select conrelid::regclass as t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace and contype in ('p','u','c') and conrelid <> 0 order by contype desc, conrelid::regclass::text, conname loop
    out := out || format(E'alter table %s add constraint %I %s;\n', r.t, r.conname, r.d);
  end loop;
  out := out || E'\n';
  for r in select indexdef from pg_indexes where schemaname='public' and indexname not in (select conname from pg_constraint where connamespace='public'::regnamespace) order by indexname loop
    out := out || r.indexdef || E';\n';
  end loop;
  out := out || E'\n-- funções\n';
  for r in select pg_get_functiondef(p.oid) d from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' order by p.proname loop
    out := out || r.d || E';\n\n';
  end loop;
  out := out || E'-- visões\n';
  for r in select c.relname, pg_get_viewdef(c.oid, true) d, c.reloptions from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='v' order by c.relname loop
    out := out || format(E'create or replace view public.%I%s as\n%s\n\n', r.relname, coalesce(' with (' || array_to_string(r.reloptions, ', ') || ')', ''), r.d);
  end loop;
  out := out || E'\n-- segurança por linha (RLS)\n';
  for r in select c.relname, c.relrowsecurity from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r' order by c.relname loop
    if r.relrowsecurity then out := out || format(E'alter table public.%I enable row level security;\n', r.relname); end if;
  end loop;
  for r in select * from pg_policies where schemaname in ('public','storage') order by schemaname, tablename, policyname loop
    out := out || format(E'create policy %I on %I.%I as %s for %s to %s%s%s;\n', r.policyname, r.schemaname, r.tablename, lower(r.permissive), r.cmd, array_to_string(r.roles, ', '),
      case when r.qual is not null then ' using (' || r.qual || ')' else '' end,
      case when r.with_check is not null then ' with check (' || r.with_check || ')' else '' end);
  end loop;
  -- permissões: projeto novo abre tudo por padrão, então fecha e devolve só o que existe aqui
  out := out || E'\n-- permissões\n';
  for r in select c.oid, c.relkind, format('public.%I', c.relname) t, c.relacl from pg_class c where c.relnamespace='public'::regnamespace and c.relkind in ('r','v','S') order by c.relname loop
    out := out || format(E'revoke all on %s%s from public, anon, authenticated, service_role;\n', case when r.relkind='S' then 'sequence ' else '' end, r.t);
    select string_agg(format('grant %s on %s%s to %s;', x.p, case when r.relkind='S' then 'sequence ' else '' end, r.t, case when x.g = 0 then 'public' else quote_ident(pg_get_userbyid(x.g)) end), E'\n')
      into cols from (select a.grantee g, string_agg(a.privilege_type, ', ' order by a.privilege_type) p from aclexplode(r.relacl) a
        where a.grantee = 0 or pg_get_userbyid(a.grantee) in ('anon','authenticated','service_role') group by 1) x;
    if cols is not null then out := out || cols || E'\n'; end if;
    select string_agg(format('grant %s (%I) on %s to %s;', a.privilege_type, t.attname, r.t, case when a.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(a.grantee)) end), E'\n')
      into cols from pg_attribute t, aclexplode(t.attacl) a where t.attrelid = r.oid and t.attnum > 0 and not t.attisdropped
        and (a.grantee = 0 or pg_get_userbyid(a.grantee) in ('anon','authenticated','service_role'));
    if cols is not null then out := out || cols || E'\n'; end if;
  end loop;
  for r in select p.oid::regprocedure f, coalesce(p.proacl, acldefault('f', p.proowner)) acl from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' order by p.proname loop
    out := out || format(E'revoke all on function %s from public, anon, authenticated, service_role;\n', r.f);
    select string_agg(format('grant execute on function %s to %s;', r.f, case when a.grantee = 0 then 'public' else quote_ident(pg_get_userbyid(a.grantee)) end), E'\n')
      into cols from aclexplode(r.acl) a where a.grantee = 0 or pg_get_userbyid(a.grantee) in ('anon','authenticated','service_role');
    if cols is not null then out := out || cols || E'\n'; end if;
  end loop;
  out := out || E'\n-- pastas de arquivos (buckets)\n';
  for r in select id, public, to_jsonb(b)->>'file_size_limit' limite, to_jsonb(b)->'allowed_mime_types' tipos from storage.buckets b order by id loop
    out := out || format(E'insert into storage.buckets (id, name, public) values (%L, %L, %L) on conflict (id) do nothing;\n', r.id, r.id, r.public);
    if r.limite is not null then out := out || format(E'update storage.buckets set file_size_limit = %s where id = %L;\n', r.limite, r.id); end if;
    if jsonb_typeof(r.tipos) = 'array' then out := out || format(E'update storage.buckets set allowed_mime_types = array(select jsonb_array_elements_text(%L::jsonb)) where id = %L;\n', r.tipos, r.id); end if;
  end loop;

  out := out || E'\n-- ===== DEPOIS DOS DADOS =====\n-- Rode no SQL Editor DEPOIS que o restaurar.mjs terminar: chaves entre tabelas, gatilhos, numeração e tempo real.\n\n';
  for r in select conrelid::regclass as t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace and contype = 'f' order by conrelid::regclass::text, conname loop
    out := out || format(E'alter table %s add constraint %I %s;\n', r.t, r.conname, r.d);
  end loop;
  out := out || E'-- gatilhos\n';
  for r in select pg_get_triggerdef(t.oid) d from pg_trigger t where not t.tgisinternal and t.tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) loop
    out := out || r.d || E';\n';
  end loop;
  out := out || E'-- numeração continua de onde parou\n';
  for r in select s.sequencename, s.last_value from pg_sequences s join pg_class c on c.relname = s.sequencename and c.relnamespace='public'::regnamespace where s.schemaname='public' and s.last_value is not null
      and not exists (select 1 from pg_depend d where d.objid=c.oid and d.classid='pg_class'::regclass and d.deptype='i') order by 1 loop
    out := out || format(E'select setval(%L, %s);\n', 'public.' || quote_ident(r.sequencename), r.last_value);
  end loop;
  for r in select c.relname t, a.attname c from pg_attribute a join pg_class c on c.oid=a.attrelid where c.relnamespace='public'::regnamespace and c.relkind='r' and a.attidentity <> '' order by 1 loop
    out := out || format(E'select setval(pg_get_serial_sequence(%L, %L), coalesce(max(%I), 1), max(%I) is not null) from public.%I;\n', 'public.' || quote_ident(r.t), r.c, r.c, r.c, r.t);
  end loop;
  for r in select tablename from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' order by 1 loop
    out := out || format(E'alter publication supabase_realtime add table public.%I;\n', r.tablename);
  end loop;
  return out;
end $function$;

commit;
