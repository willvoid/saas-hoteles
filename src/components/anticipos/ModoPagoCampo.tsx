import { Campo } from '../finanzas/Campo';

interface ModoPagoCampoProps {
  id: string;
  modos: { id_modo_pago: number; descripcion: string | null }[];
  value: number | '';
  onChange: (valor: number | '') => void;
  error?: string;
}

export default function ModoPagoCampo({ id, modos, value, onChange, error }: ModoPagoCampoProps) {
  return (
    <Campo label="Modo de pago" htmlFor={id} error={error}>
      <select
        id={id}
        className={`input-field ${error ? 'input-error' : ''}`}
        value={value}
        onChange={(e) => onChange(e.target.value ? Number(e.target.value) : '')}
      >
        <option value="">Elegí un modo de pago</option>
        {modos.map((m) => (
          <option key={m.id_modo_pago} value={m.id_modo_pago}>{m.descripcion}</option>
        ))}
      </select>
    </Campo>
  );
}
