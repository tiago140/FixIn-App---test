-- Desfaz auditoria_fixin.sql: volta às definições que estavam em produção em 27/12/2026 (copiadas do retrato).
-- Publique o código ANTERIOR antes de rodar: o código novo usa as funções que somem aqui. Nenhum dado é apagado.
begin;

-- funções que já existiam
CREATE OR REPLACE FUNCTION public.responder_orcamento(p_orcamento_id uuid, p_novo_status text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_cliente_id uuid; v_status_atual text; v_nome text;
begin
  if p_novo_status not in ('aprovado','rejeitado') then raise exception 'status inválido'; end if;
  select cliente_id, status into v_cliente_id, v_status_atual from public.orcamentos where id = p_orcamento_id;
  if v_cliente_id is null then raise exception 'orçamento não encontrado'; end if;
  if v_cliente_id <> public.current_cliente_id() then raise exception 'sem permissão para este orçamento'; end if;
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
  if v_cliente_id <> public.current_cliente_id() then raise exception 'sem permissão'; end if;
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
  if v_visita.cliente_id <> current_cliente_id() then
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
  select cliente_id into v_cliente_id from public.profiles where id = auth.uid() and role = 'imobiliaria';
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
  select cliente_id into v_cliente_id from public.profiles where id = auth.uid() and role = 'imobiliaria';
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

CREATE OR REPLACE FUNCTION public.trg_orcamento_sync_lancamentos()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_pago numeric; v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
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

  v_pago := case new.pagamento_prestador_status
    when 'pago_total' then coalesce(new.valor_combinado_prestador,0)
    when 'entrada_paga' then least(coalesce(new.valor_entrada_prestador,0), coalesce(new.valor_combinado_prestador,0))
    else 0 end;
  update lancamentos l set
    prestador_id = new.prestador_id,
    valor = new.valor_combinado_prestador,
    valor_pago = least(v_pago, new.valor_combinado_prestador),
    status = case when v_pago >= new.valor_combinado_prestador then 'pago' when l.status = 'pago' then 'previsto' else l.status end,
    data_pagamento = case when v_pago >= new.valor_combinado_prestador then coalesce(l.data_pagamento, v_hoje) when v_pago > 0 then l.data_pagamento else null end,
    atualizado_em = now()
  where l.orcamento_id = new.id and l.tipo = 'pagar' and l.origem = 'orcamento' and l.status <> 'cancelado'
    and coalesce(new.valor_combinado_prestador,0) > 0 and new.prestador_id is not null;
  return new;
end $function$;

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
  -- tabelas
  for r in select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by c.relname loop
    select string_agg(format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
        case when a.attnotnull then ' not null' else '' end,
        case when d.adbin is not null then ' default ' || pg_get_expr(d.adbin, d.adrelid) else '' end), E',\n' order by a.attnum)
      into cols
      from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
      where a.attrelid = ('public.'||quote_ident(r.relname))::regclass and a.attnum>0 and not a.attisdropped;
    out := out || format(E'create table if not exists public.%I (\n%s\n);\n\n', r.relname, cols);
  end loop;
  -- chaves primárias e únicas primeiro, depois estrangeiras e checks
  for r in select conrelid::regclass as t, conname, pg_get_constraintdef(oid) d, contype from pg_constraint where connamespace='public'::regnamespace and contype in ('p','u') order by conrelid::regclass::text, conname loop
    out := out || format(E'alter table %s add constraint %I %s;\n', r.t, r.conname, r.d);
  end loop;
  for r in select conrelid::regclass as t, conname, pg_get_constraintdef(oid) d from pg_constraint where connamespace='public'::regnamespace and contype in ('c','f') order by contype desc, conrelid::regclass::text, conname loop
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
    out := out || format(E'create or replace view public.%I as\n%s\n\n', r.relname, r.d);
  end loop;
  out := out || E'-- gatilhos\n';
  for r in select pg_get_triggerdef(t.oid) d from pg_trigger t where not t.tgisinternal and t.tgrelid in (select oid from pg_class where relnamespace='public'::regnamespace) loop
    out := out || r.d || E';\n';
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
  out := out || E'\n-- pastas de arquivos (buckets)\n';
  for r in select id, public from storage.buckets order by id loop
    out := out || format(E'insert into storage.buckets (id, name, public) values (%L, %L, %L) on conflict (id) do nothing;\n', r.id, r.id, r.public);
  end loop;
  return out;
end $function$;

-- regras de acesso
alter policy comprovantes_insert_imobiliaria on public.orcamento_comprovantes
  with check (meu_orcamento(orcamento_id));
alter policy chamados_update on public.chamados
  using ((is_master() OR (cliente_id = current_cliente_id())))
  with check ((is_master() OR (cliente_id = current_cliente_id())));
alter policy estornos_select on public.estornos
  using ((is_master() OR (cliente_id = current_cliente_id())));
alter policy auditoria_insert on public.auditoria
  with check ((autor_id = ( SELECT auth.uid() AS uid)));
alter policy chamado_msg_insert on public.chamado_mensagens
  with check (((autor_tipo = ANY (ARRAY['master'::text, 'imobiliaria'::text])) AND (is_master() OR (EXISTS ( SELECT 1
   FROM chamados c
  WHERE ((c.id = chamado_mensagens.chamado_id) AND (c.cliente_id = current_cliente_id())))))));
alter policy rv_orcamentos_master on public.rv_orcamentos
  using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'master'::text)))))
  with check ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'master'::text)))));
alter policy renova_entradas_master on public.renova_entradas
  using ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'master'::text)))))
  with check ((EXISTS ( SELECT 1
   FROM profiles p
  WHERE ((p.id = auth.uid()) AND (p.role = 'master'::text)))));
alter policy laudo_final_prestador on public.os_laudos_finalizacao
  using ((EXISTS ( SELECT 1
   FROM (ordens_servico o
     JOIN profiles p ON ((p.prestador_id = o.prestador_id)))
  WHERE ((o.id = os_laudos_finalizacao.os_id) AND (p.id = auth.uid())))));
alter policy "upload autenticado docfiscais" on storage.objects with check (((bucket_id = 'documentos-fiscais'::text) AND (auth.role() = 'authenticated'::text)));
alter policy "upload autenticado pdfs" on storage.objects with check (((bucket_id = 'orcamentos-pdfs'::text) AND (auth.role() = 'authenticated'::text)));
alter policy "upload autenticado chatanexos" on storage.objects with check (((bucket_id = 'chat-anexos'::text) AND (auth.role() = 'authenticated'::text)));
alter policy "upload autenticado comprovantes" on storage.objects with check (((bucket_id = 'comprovantes-pagamento'::text) AND (auth.role() = 'authenticated'::text)));

-- "not valid": as respostas da equipe gravadas depois da correção continuam no banco
alter table public.chamado_mensagens drop constraint chamado_mensagens_autor_tipo_check,
  add constraint chamado_mensagens_autor_tipo_check check ((autor_tipo = ANY (ARRAY['externo'::text, 'imobiliaria'::text, 'master'::text]))) not valid;

-- o que não existia
drop trigger if exists autor_do_perfil on public.mensagens;
drop trigger if exists autor_do_perfil on public.auditoria;
drop trigger if exists orcamento_financeiro_do_dono on public.orcamentos;
drop function if exists public.trg_autor_do_perfil();
drop function if exists public.trg_orcamento_financeiro_do_dono();
drop function if exists public.ajustar_pago_prestador(uuid, numeric, numeric, date);
drop function if exists public.ajustar_conta_do_orcamento(uuid, uuid);
drop function if exists public.reservar_pix_prestador(uuid, numeric, date, uuid);
drop function if exists public.trocar_itens_orcamento(uuid, jsonb);
drop function if exists public.trocar_itens_os(uuid, jsonb);
drop function if exists public.backup_tabelas();
commit;
