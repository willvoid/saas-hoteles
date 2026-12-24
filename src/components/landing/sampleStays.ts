// Made-up data for the occupancy sheet on the landing. It is labelled as an example in the UI.
export const DAYS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];
export const TODAY_INDEX = 3;

export type StayStatus = 'done' | 'inHouse' | 'reserved';

export const STATUS_LABELS: Record<StayStatus, string> = {
  done: 'Ya salió',
  inHouse: 'En el hotel',
  reserved: 'Reservada',
};

export interface SampleStay {
  id: string;
  room: string;
  guest: string;
  // Index in DAYS of the first night.
  start: number;
  nights: number;
  rate: number;
  status: StayStatus;
  charges: { label: string; amount: number }[];
  payment: string;
  invoice: string;
}

export const ROOMS = ['101', '102', '103', '201', '202', '203'];

export const SAMPLE_STAYS: SampleStay[] = [
  {
    id: 'benitez',
    room: '101',
    guest: 'Benítez',
    start: 0,
    nights: 3,
    rate: 280000,
    status: 'done',
    charges: [{ label: 'Lavandería', amount: 45000 }],
    payment: 'Cobrado en efectivo, turno mañana',
    invoice: 'Factura electrónica emitida',
  },
  {
    id: 'ferreira',
    room: '101',
    guest: 'Ferreira',
    start: 4,
    nights: 3,
    rate: 280000,
    status: 'reserved',
    charges: [],
    payment: 'Pendiente',
    invoice: 'Se emite al cobrar',
  },
  {
    id: 'acosta',
    room: '102',
    guest: 'Acosta',
    start: 2,
    nights: 4,
    rate: 350000,
    status: 'inHouse',
    charges: [
      { label: 'Frigobar', amount: 60000 },
      { label: 'Cena', amount: 85000 },
    ],
    payment: 'Anticipo registrado en caja',
    invoice: 'Se emite al hacer el check-out',
  },
  {
    id: 'rolon',
    room: '103',
    guest: 'Rolón',
    start: 3,
    nights: 2,
    rate: 280000,
    status: 'inHouse',
    charges: [{ label: 'Estacionamiento', amount: 30000 }],
    payment: 'Pendiente',
    invoice: 'Se emite al hacer el check-out',
  },
  {
    id: 'duarte',
    room: '201',
    guest: 'Duarte',
    start: 0,
    nights: 2,
    rate: 420000,
    status: 'done',
    charges: [],
    payment: 'Cobrado por transferencia',
    invoice: 'Factura electrónica emitida',
  },
  {
    id: 'villalba',
    room: '201',
    guest: 'Villalba',
    start: 3,
    nights: 4,
    rate: 420000,
    status: 'inHouse',
    charges: [{ label: 'Frigobar', amount: 38000 }],
    payment: 'Pendiente',
    invoice: 'Se emite al hacer el check-out',
  },
  {
    id: 'ozuna',
    room: '202',
    guest: 'Ozuna',
    start: 5,
    nights: 2,
    rate: 350000,
    status: 'reserved',
    charges: [],
    payment: 'Pendiente',
    invoice: 'Se emite al cobrar',
  },
  {
    id: 'gimenez',
    room: '203',
    guest: 'Giménez',
    start: 1,
    nights: 4,
    rate: 350000,
    status: 'inHouse',
    charges: [{ label: 'Lavandería', amount: 45000 }],
    payment: 'Cobrado con tarjeta',
    invoice: 'Se emite al hacer el check-out',
  },
];
