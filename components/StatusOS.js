import { STATUS_OS } from '@/lib/ordensStatus';

export default function StatusOS({ status }) {
  const s = STATUS_OS[status] || { rotulo: status, cor: 'text-marinho' };
  return <span className={`text-xs font-semibold ${s.cor}`}>{s.rotulo}</span>;
}
