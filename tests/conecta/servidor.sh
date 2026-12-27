#!/usr/bin/env bash
# Testa a central num Postgres temporário (nada de produção). Precisa do Postgres 16+ instalado e do pacote "postgres" do npm.
# Uso: CONECTA_MODULOS=/pasta/com/node_modules tests/conecta/servidor.sh
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; BIN="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"; PORTA="${PORTA:-54329}"
D="$(mktemp -d)"; chown postgres "$D"; como() { runuser -u postgres -- "$@"; }
fim() { como "$BIN/pg_ctl" -D "$D/b" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$D"; }; trap fim EXIT
como "$BIN/initdb" -D "$D/b" -A trust -E UTF8 >/dev/null
como "$BIN/pg_ctl" -D "$D/b" -w -o "-p $PORTA -k $D -c fsync=off" -l "$D/log" start >/dev/null
export CONECTA_TESTE_DB="postgres://postgres@127.0.0.1:$PORTA/postgres"
psql -q "$CONECTA_TESTE_DB" -c "create role anon; create role authenticated; create table public.orcamentos (id int); create table public.prestadores (nome text, telefone text, ativo boolean); insert into public.prestadores values ('Diego Ramos', '(15) 98888-0077', true), ('Saiu', '(15) 98888-0078', false)"
for _ in 1 2; do psql -q -v ON_ERROR_STOP=1 "$CONECTA_TESTE_DB" -f "$AQUI/../../supabase/conecta_001.sql"; done 2>&1 | grep -v NOTICE || true # duas vezes: rodar de novo não quebra
node --test "$AQUI/servidor.test.ts"
