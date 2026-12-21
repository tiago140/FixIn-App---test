-- Autocadastro de imobiliária: cai numa fila e só vira cliente + acesso depois que a equipe aprova.
create table if not exists public.imobiliarias_cadastros (
  id uuid primary key default gen_random_uuid(),
  dados jsonb not null,
  status text not null default 'pendente' check (status in ('pendente','aprovado','recusado')),
  ip_hash text,
  cliente_id uuid references public.clientes(id),
  decidido_em timestamptz,
  decidido_por uuid,
  criado_em timestamptz not null default now()
);
alter table public.imobiliarias_cadastros enable row level security;
create index if not exists imobiliarias_cadastros_status_idx on public.imobiliarias_cadastros (status, criado_em desc);
create index if not exists imobiliarias_cadastros_ip_idx on public.imobiliarias_cadastros (ip_hash, criado_em desc);
