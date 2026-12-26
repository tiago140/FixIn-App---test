'use client';

import { useEffect, useState } from 'react';
import { Grupo, Linha, Vazio } from '@/components/Lista';
import { fmtBRL, fmtDataHoraSP } from '@/lib/format';

export default function AvisosList({ solicitacoes = [], visitas, atrasos, mensagens, chamados = [], estornos = [] }) {
  const [vistos, setVistos] = useState({});

  useEffect(() => {
    try {
      setVistos(JSON.parse(localStorage.getItem('fixin_avisos_vistos') || '{}'));
    } catch (e) {
      setVistos({});
    }
  }, []);

  function dispensar(key) {
    setVistos((v) => {
      const novo = { ...v, [key]: true };
      try {
        localStorage.setItem('fixin_avisos_vistos', JSON.stringify(novo));
        window.dispatchEvent(new Event('fixin-avisos'));
      } catch (e) {}
      return novo;
    });
  }

  const solicitacoesVisiveis = (solicitacoes || []).filter((s) => !vistos[s.key]);
  const visitasVisiveis = (visitas || []).filter((v) => !vistos[v.key]);
  const atrasosVisiveis = (atrasos || []).filter((a) => !vistos[a.key]);
  const chamadosVisiveis = (chamados || []).filter((c) => !vistos[c.key]);
  const estornosVisiveis = (estornos || []).filter((x) => !vistos[x.key]);
  const mensagensVisiveis = (mensagens || []).filter((m) => !vistos[m.key]);

  // Cada grupo é uma decisão diferente. Dinheiro e gente esperando resposta vêm primeiro.
  const GRUPOS = [
    ['Orçamentos novos para fazer', 'Orçar', solicitacoesVisiveis],
    ['Chamados com novidade', 'Responder', chamadosVisiveis],
    ['Mensagens', 'Ler', mensagensVisiveis],
    ['Pedidos de estorno', 'Analisar', estornosVisiveis],
    ['Pagamentos em atraso', 'Abrir', atrasosVisiveis],
    ['Visitas', 'Abrir', visitasVisiveis],
  ].map(([titulo, verbo, ls]) => [titulo, verbo, ls.slice().sort((x, y) => String(y.criado_em || '').localeCompare(String(x.criado_em || '')))]);
  const avisos = GRUPOS.flatMap(([, , ls]) => ls);
  if (!avisos.length) return <Vazio>Nenhum aviso no momento. Tudo em dia.</Vazio>;

  function dispensarTodos() {
    if (!window.confirm(`Tirar ${avisos.length} aviso(s) da lista? Eles não somem do sistema, só deixam de aparecer aqui.`)) return;
    setVistos((v) => {
      const novo = { ...v };
      avisos.forEach((x) => { novo[x.key] = true; });
      try { localStorage.setItem('fixin_avisos_vistos', JSON.stringify(novo)); window.dispatchEvent(new Event('fixin-avisos')); } catch (e) {}
      return novo;
    });
  }

  return (
    <div>
      {avisos.length > 3 && <div className="mb-3 text-right"><button type="button" onClick={dispensarTodos} className="text-sm font-medium text-marinho/75 underline">Já vi todos</button></div>}
      {GRUPOS.map(([titulo, verbo, ls]) => (
        <Grupo key={titulo} titulo={titulo} qtd={ls.length} total={ls.some((x) => x.valor != null) ? ls.reduce((t, x) => t + (Number(x.valor) || 0), 0) : undefined}>
          {ls.map((x) => (
            <Linha key={x.key} href={x.link} titulo={x.titulo} sub={x.subtitulo} quem={x.detalhe || ''} info={x.criado_em ? fmtDataHoraSP(x.criado_em) : ''}
              valor={x.valor != null ? <span className="text-erro">{fmtBRL(x.valor)}</span> : <span className="font-medium">{verbo}</span>}
              acoes={<button type="button" onClick={() => dispensar(x.key)} className="px-2 py-1 text-sm text-marinho/75 hover:text-marinho">Já vi</button>} />
          ))}
        </Grupo>
      ))}
    </div>
  );
}
