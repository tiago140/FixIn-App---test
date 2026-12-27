-- Rodar UMA vez, depois de publicar a função. Troque os marcadores <...>. Não salve este arquivo preenchido.
-- 1) pasta privada dos arquivos (nenhuma política do sistema alcança: só a função lê)
insert into storage.buckets (id, name, public, file_size_limit) values ('conecta', 'conecta', false, 26214400) on conflict (id) do nothing;
-- 2) quem administra a central primeiro
insert into conecta.pessoas (email, nome, setor, acesso) values ('<e-mail do login no sistema>', '<nome>', 'Orçamentos', 'admin') on conflict do nothing;
-- 3) a cada minuto: processa o que ficou pendente, envia a fila e devolve conversa parada (pg_net já existe; pg_cron ainda não)
create extension if not exists pg_cron;
select cron.schedule('conecta-rodar', '* * * * *', $$
  select net.http_post(url := 'https://<ref do projeto>.supabase.co/functions/v1/conecta',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-conecta', (select cron from conecta.config)),
    body := '{"acao":"rodar"}'::jsonb, timeout_milliseconds := 50000) $$);
