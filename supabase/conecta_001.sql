-- FixIn Conecta: central de atendimento pelo WhatsApp oficial. Fica no banco do sistema, num esquema fechado só dela.
-- Só cria; não apaga nada. O navegador não fala com este banco: só a função "conecta" (conexão direta) lê e grava.
create schema if not exists conecta;
revoke all on schema conecta from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then execute 'revoke all on schema conecta from anon, authenticated'; end if;
end $$;

-- telefone sempre do mesmo jeito: só números, sem +55, celular com o 9 (a Meta às vezes manda sem)
create or replace function conecta.telefone(t text) returns text language sql immutable set search_path = '' as $$
  select case when length(d) = 10 and substr(d, 3, 1) in ('6','7','8','9') then substr(d, 1, 2) || '9' || substr(d, 3) else d end
  from (select case when length(n) > 11 and n like '55%' then substr(n, 3) else n end d
        from (select ltrim(regexp_replace(coalesce(t, ''), '\D', '', 'g'), '0') n) a) b
$$;

create table if not exists conecta.pessoas (
  email text primary key check (email = lower(email)),
  nome text not null,
  assina text,
  setor text not null default 'Orçamentos' check (setor in ('Orçamentos','Obras','Financeiro','Comercial')),
  acesso text not null default 'atendente' check (acesso in ('atendente','gestor','admin')),
  ativo boolean not null default true
);
create unique index if not exists pessoas_nome on conecta.pessoas (lower(nome));

create table if not exists conecta.config (
  id int primary key default 1 check (id = 1),
  dados jsonb not null default '{}',
  pausada boolean not null default false,
  motivo_pausa text,
  numero jsonb not null default '{}',
  -- senha do relógio de minuto em minuto: nasce aqui e não sai do banco
  cron text not null default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
);
insert into conecta.config (id) values (1) on conflict do nothing;

create table if not exists conecta.modelos (
  id uuid primary key default gen_random_uuid(),
  nome text not null,
  nome_meta text not null unique,
  texto text not null,
  aprovacao text not null default 'analise' check (aprovacao in ('analise','aprovada','recusada')),
  motivo text,
  ativo boolean not null default true
);

create table if not exists conecta.contatos (
  id uuid primary key default gen_random_uuid(),
  telefone text not null unique,
  wa_id text,
  nome text not null,
  papel text not null default 'Número novo',
  imob text,
  consentimento text,
  consentimento_em timestamptz,
  consentimento_por text,
  parou_em timestamptz,
  criado timestamptz not null default now()
);

create table if not exists conecta.conversas (
  id uuid primary key default gen_random_uuid(),
  contato uuid not null references conecta.contatos (id),
  setor text not null check (setor in ('Orçamentos','Obras','Financeiro','Comercial')),
  setor_antes text,
  dono text references conecta.pessoas (email),
  resolvida timestamptz,
  fora boolean not null default false,
  urgente boolean not null default false,
  nao_lidas int not null default 0,
  retorno_em timestamptz,
  retorno_texto text,
  criada timestamptz not null default now()
);
-- uma conversa aberta por contato: duas mensagens juntas não abrem duas
create unique index if not exists conversas_aberta on conecta.conversas (contato) where resolvida is null;
create index if not exists conversas_resolvida on conecta.conversas (resolvida desc) where resolvida is not null;
create index if not exists conversas_dono on conecta.conversas (dono) where resolvida is null;

-- "proxima" nasce no passado de propósito: quem compara é o relógio do servidor, que nunca é igual ao do banco
create table if not exists conecta.mensagens (
  id uuid primary key default gen_random_uuid(),
  conversa uuid not null references conecta.conversas (id),
  de text not null check (de in ('cliente','equipe','sistema','nota')),
  autor text,
  texto text not null default '',
  em timestamptz not null default now(),
  estado text check (estado in ('fila','enviando','enviada','entregue','lida','falhou')),
  erro text,
  modelo uuid references conecta.modelos (id),
  parametros jsonb,
  assinatura text,
  auto boolean not null default false,
  sem_resposta boolean not null default false,
  anexo jsonb,
  wamid text unique,
  tentativas int not null default 0,
  proxima timestamptz not null default 'epoch',
  pegou_em timestamptz,
  ordem bigint generated always as identity
);
create index if not exists mensagens_conversa on conecta.mensagens (conversa, ordem);
create index if not exists mensagens_fila on conecta.mensagens (proxima) where estado in ('fila','enviando');
create index if not exists mensagens_em on conecta.mensagens (em);

-- tudo que a Meta manda é guardado ANTES de responder "ok" para ela: se algo falhar, dá para processar de novo
create table if not exists conecta.eventos (
  id bigint generated always as identity primary key,
  marca text not null unique,
  corpo jsonb not null,
  recebido timestamptz not null default now(),
  processado timestamptz,
  tentativas int not null default 0,
  proxima timestamptz not null default 'epoch',
  erro text
);
create index if not exists eventos_pendentes on conecta.eventos (id) where processado is null;

create table if not exists conecta.aparelhos (
  endpoint text primary key,
  email text not null references conecta.pessoas (email),
  p256dh text not null,
  auth text not null,
  criado timestamptz not null default now()
);

-- A função entra com este papel: só alcança as tabelas daqui, nunca orçamentos, clientes ou financeiro do sistema. Apagar, só aparelho de aviso.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'conecta_servidor') then create role conecta_servidor nologin; end if;
  execute format('grant conecta_servidor to %I', current_user);
end $$;
grant usage on schema conecta to conecta_servidor;
grant select, insert, update on all tables in schema conecta to conecta_servidor;
grant delete on conecta.aparelhos to conecta_servidor;

-- RLS ligada e política só para o papel da função: mesmo que o esquema seja exposto por engano, ninguém de fora lê
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'conecta' loop
    execute format('alter table conecta.%I enable row level security', t);
    if not exists (select 1 from pg_policies where schemaname = 'conecta' and tablename = t) then execute format('create policy servidor on conecta.%I to conecta_servidor using (true) with check (true)', t); end if;
  end loop;
end $$;

-- Canal do prestador: diz se o telefone é de prestador ativo no cadastro. Devolve só o nome; Pix, CPF e banco continuam fora do alcance da função.
create or replace function conecta.prestador(fone text) returns text language sql stable security definer set search_path = '' as $$
  select nome from public.prestadores where ativo is not false and conecta.telefone(telefone) <> '' and conecta.telefone(telefone) = conecta.telefone(fone) limit 1
$$;
revoke all on function conecta.prestador(text) from public;
grant execute on function conecta.prestador(text) to conecta_servidor;
