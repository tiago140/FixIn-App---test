#!/usr/bin/env bash
# A central inteira num navegador: tela, função e banco de verdade; sistema, Meta e arquivos imitados (falso.cjs). Nada de produção.
# Uso, na raiz do repositório: CONECTA_MODULOS=/pasta/com/node_modules PRINTS=/pasta tests/conecta/navegador.sh
# SEM_COMPILAR=1 aproveita a última compilação (só o servidor ou o teste mudou).
# A pasta de módulos precisa ter "postgres" e "deno"; o Playwright precisa estar instalado na máquina.
set -uo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"; R="$(cd "$AQUI/../.." && pwd)"; B="$(ls -d /usr/lib/postgresql/*/bin | tail -1)"; export PRINTS
D="$(mktemp -d)"; chown postgres "$D"; como() { runuser -u postgres -- "$@"; }
fim() { kill ${A:-} ${V:-} ${F:-} 2>/dev/null; como "$B/pg_ctl" -D "$D/b" -m immediate stop >/dev/null 2>&1; rm -rf "$D"; }; trap fim EXIT
como "$B/initdb" -D "$D/b" -A trust -E UTF8 >/dev/null; como "$B/pg_ctl" -D "$D/b" -w -o "-p 54330 -k $D -c fsync=off" -l "$D/log" start >/dev/null
DB=postgres://postgres@127.0.0.1:54330/postgres
psql -q "$DB" -c "create table public.prestadores (nome text, telefone text, ativo boolean); insert into public.prestadores values ('Diego Ramos', '(15) 98888-0077', true)"
psql -q -v ON_ERROR_STOP=1 "$DB" -f "$R/supabase/conecta_001.sql" 2>&1 | grep -i error; psql -q "$DB" -c "insert into conecta.pessoas(email,nome,setor,acesso) values('adm@exemplo.com','Adm','Orçamentos','admin')"
node "$AQUI/falso.cjs" & A=$!
(cd "$CONECTA_MODULOS" && exec env NO_PROXY=127.0.0.1,localhost SUPABASE_DB_URL=$DB SUPABASE_URL=http://127.0.0.1:5301 SUPABASE_SERVICE_ROLE_KEY=s SUPABASE_ANON_KEY=a CONECTA_WHATS_TOKEN=t CONECTA_WHATS_PHONE_ID=1 CONECTA_WHATS_WABA_ID=2 CONECTA_WHATS_APP_SECRET=segredo CONECTA_WHATS_VERIFY=vv CONECTA_GRAPH_URL=http://127.0.0.1:5301/graph CONECTA_ORIGENS_EXTRAS=http://localhost:5200 node_modules/.bin/deno run -A --node-modules-dir=none "$R/supabase/functions/conecta/index.ts") > "$D/deno.log" 2>&1 & F=$!
cd "$R"; export NEXT_PUBLIC_CONECTA_URL=http://127.0.0.1:8000 NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:5301 NEXT_PUBLIC_SUPABASE_ANON_KEY=a SUPABASE_SERVICE_ROLE_KEY=s
[ -n "${SEM_COMPILAR:-}" ] || npx next build >"$D/build.log" 2>&1 || { tail -30 "$D/build.log"; exit 1; }
node node_modules/next/dist/bin/next start -p 5200 >"$D/next.log" 2>&1 & V=$!
sleep 4; timeout 240 node "$AQUI/e2e.cjs"; S=$?; tail -8 "$D/deno.log"; grep -i error "$D/next.log" | sort | uniq -c | head; exit $S
