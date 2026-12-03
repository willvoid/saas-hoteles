import { useEffect, useState } from 'react';
import { folioService, type Folio } from '../services/folioService';
import { mensajeDeError } from '../utils/facturaCredito';
import { DataTable, Column } from '../components/DataTable';
import { ModuleLayout } from '../components/ModuleLayout';
import { formatGs } from '../utils/currency';
import { useAnticiposSaldos } from '../hooks/useAnticiposSaldos';
import { saldoDeFolio } from '../utils/anticipos';
import { Search, ExternalLink, Filter } from 'lucide-react';
import '../index.css';
import { COLORS } from '../constants/colors';

type ClienteResumen = { razon_social: string | null } | null;
type FolioListado = Folio & {
  reserva: { id_reserva: number; clientes?: ClienteResumen; cliente?: ClienteResumen } | null;
};

interface ManageFoliosProps {
  onViewFolio: (id: number) => void;
}

export default function ManageFolios({ onViewFolio }: ManageFoliosProps) {
  const [folios, setFolios] = useState<FolioListado[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchText, setSearchText] = useState('');
  const [filterEstado, setFilterEstado] = useState('abierto');

  const { saldos, error: errorSaldos } = useAnticiposSaldos(folios.map((f) => f.id_folio));

  useEffect(() => {
    fetchFolios();
  }, []);

  const fetchFolios = async () => {
    try {
      setLoading(true);
      const data = await folioService.getFolios();
      setFolios(data || []);
    } catch (err: unknown) {
      setError(mensajeDeError(err, 'Error al cargar los folios.'));
    } finally {
      setLoading(false);
    }
  };

  const filteredFolios = folios.filter(f => {
    const matchEstado = !filterEstado || f.estado === filterEstado;
    if (!matchEstado) return false;

    if (!searchText) return true;
    const s = searchText.toLowerCase();
    const cliente = f.reserva?.clientes?.razon_social || f.reserva?.cliente?.razon_social || '';
    return (
      (f.id_folio?.toString().includes(s)) ||
      (f.reserva?.id_reserva?.toString().includes(s)) ||
      (cliente.toLowerCase().includes(s))
    );
  });

  const columns: Column<FolioListado>[] = [
    { header: 'ID Folio', render: (f) => <span style={{ fontWeight: 600 }}>#{f.id_folio}</span> },
    { header: 'Reserva', render: (f) => `Res. #${f.fk_reserva}` },
    { header: 'Cliente', render: (f) => f.reserva?.clientes?.razon_social || f.reserva?.cliente?.razon_social || 'Cliente Desconocido' },
    { header: 'Estado', render: (f) => (
      <span className="status-badge" style={{ '--badge-color': f.estado === 'abierto' ? COLORS.success : COLORS.textSecondary } as React.CSSProperties}>
        {f.estado.toUpperCase()}
      </span>
    )},
    { header: 'Total Acumulado', render: (f) => <span style={{ fontWeight: 600, color: COLORS.warning }}>{formatGs(f.total_acumulado || 0)}</span> },
    { header: 'Saldo', render: (f) => {
      const info = saldos[f.id_folio];
      if (!info) return <span className="fin-muted">—</span>;
      if (info.facturado) return <span className="fin-muted">Facturado</span>;
      return <span className="fin-total">{formatGs(saldoDeFolio(f.total_acumulado, info.disponible))}</span>;
    } },
    { header: 'Apertura', render: (f) => <span style={{ color: 'var(--text-secondary)' }}>{f.created_at ? new Date(f.created_at).toLocaleString() : '—'}</span> },
    { header: 'Acciones', align: 'center', render: (f) => (
      <button onClick={() => onViewFolio(f.id_folio)} className="btn-action blue with-label" title="Abrir Folio">
        <ExternalLink size={16} /> Ver Detalles
      </button>
    )}
  ];

  return (
    <ModuleLayout
      title="Folios · Cuentas Abiertas"
      description="Gestiona los consumos extras de los huéspedes alojados."
    >
      <div className="filters-bar">
        <div className="search-box">
          <Search size={16} color={COLORS.textSecondary} />
          <input 
            type="text" 
            placeholder="Buscar por ID de folio, reserva o cliente..." 
            value={searchText} 
            onChange={e => setSearchText(e.target.value)} 
            className="search-input" 
          />
        </div>
        <div className="filter-chips">
          <Filter size={16} color={COLORS.textSecondary} />
          <button className={`chip ${!filterEstado ? 'active' : ''}`} onClick={() => setFilterEstado('')}>
            Todos
          </button>
          <button 
            className={`chip ${filterEstado === 'abierto' ? 'active' : ''}`} 
            onClick={() => setFilterEstado('abierto')}
            style={filterEstado === 'abierto' ? { '--chip-color': COLORS.success } as React.CSSProperties : {}}
          >
            Abiertos
          </button>
          <button 
            className={`chip ${filterEstado === 'cerrado' ? 'active' : ''}`} 
            onClick={() => setFilterEstado('cerrado')}
            style={filterEstado === 'cerrado' ? { '--chip-color': COLORS.textSecondary } as React.CSSProperties : {}}
          >
            Cerrados
          </button>
        </div>
      </div>

      {error && <div className="status-message status-error" style={{ marginBottom: '20px' }}>{error}</div>}
      {errorSaldos && <div className="status-message status-error" style={{ marginBottom: '20px' }}>{errorSaldos}</div>}

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '40px' }}><div className="loader"></div></div>
      ) : (
        <DataTable 
          data={filteredFolios} 
          columns={columns} 
          emptyMessage={`No hay folios ${filterEstado === 'abierto' ? 'abiertos' : filterEstado === 'cerrado' ? 'cerrados' : ''} registrados.`} 
          keyExtractor={(item) => item.id_folio} 
        />
      )}
    </ModuleLayout>
  );
}
