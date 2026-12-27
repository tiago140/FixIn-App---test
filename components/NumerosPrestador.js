import { FileText, HandCoins, Wallet } from 'lucide-react';
import { fmtBRL } from '@/lib/format';
import { BarraPartida, inteiro, Medidor, Numero } from '@/components/Quadros';

// O dinheiro do prestador em três cartões (painel e financeiro dele). fin: { aReceber, emExecucao, recebido, processando, comNota, semNota }
export default function NumerosPrestador({ fin }) {
  const falta = fin.aReceber + fin.emExecucao, precisam = fin.comNota + fin.semNota;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] md:grid-cols-3 gap-4 mb-4">
      <Numero icone={HandCoins} cor="var(--v1)" nome="Ainda por receber" valor={inteiro(falta)} nota={`${inteiro(fin.aReceber)} de serviços aprovados`}>
        <BarraPartida fmt={fmtBRL} partes={[{ nome: 'Aprovado', valor: fin.aReceber, cor: 'var(--v1)' }, { nome: 'Em execução ou análise', valor: fin.emExecucao, cor: 'var(--v2)' }]} />
      </Numero>
      <Numero icone={Wallet} cor="var(--v3)" nome="Já recebido" valor={inteiro(fin.recebido)} nota={fin.processando > 0 ? `mais ${inteiro(fin.processando)} em processamento` : 'com comprovante'}>
        <BarraPartida fmt={fmtBRL} partes={[{ nome: 'Recebido', valor: fin.recebido, cor: 'var(--v3)' }, { nome: 'Falta', valor: falta, cor: 'var(--vn)' }]} />
      </Numero>
      <Numero icone={FileText} cor={fin.semNota ? 'var(--g-erro)' : 'var(--v3)'} nome="Notas fiscais" valor={fin.semNota ? `${fin.semNota} pendente${fin.semNota > 1 ? 's' : ''}` : 'Em dia'} erro={fin.semNota > 0} nota={fin.semNota ? 'anexe na ordem para receber' : 'nada pendente'}>
        <Medidor pct={precisam ? (fin.comNota / precisam) * 100 : 100} cor="var(--v3)" />
        <p className="text-xs text-marinho/75 mt-2">{fin.comNota} de {precisam} com nota</p>
      </Numero>
    </div>
  );
}
