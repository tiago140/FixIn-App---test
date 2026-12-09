-- Ordem de serviço nasce como rascunho (só a equipe vê); o prestador só recebe depois de "Enviar ao prestador".
alter table public.ordens_servico drop constraint ordens_servico_status_check;
alter table public.ordens_servico add constraint ordens_servico_status_check check (status = any (array['rascunho','enviada','aceita','recusada','orcada','aplicada','em_execucao','conclusao_pendente','aprovada','reprovada','paga','cancelada']));
drop policy os_select on public.ordens_servico;
create policy os_select on public.ordens_servico for select using (is_master() or (prestador_id = current_prestador_id() and status <> 'rascunho'));
