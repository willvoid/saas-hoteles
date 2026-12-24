import { BarChart3, BedDouble, Building2, CalendarDays, Calculator, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export const TRIAL_DAYS = 30;
export const REGISTER_PATH = '/registro';

export interface FeatureItem {
  icon: LucideIcon;
  title: string;
  description: string;
}

export const FEATURES: FeatureItem[] = [
  {
    icon: CalendarDays,
    title: 'Reservas y calendario',
    description: 'Carga reservas, controla la disponibilidad y sigue cada estadía.',
  },
  {
    icon: Wallet,
    title: 'Caja y cobros',
    description: 'Registra consumos y pagos en el folio de cada huésped y controla la caja por turno.',
  },
  {
    icon: BedDouble,
    title: 'Habitaciones y limpieza',
    description: 'Administra tipos de habitación, tarifas y el estado de limpieza de cada cuarto.',
  },
  {
    icon: Calculator,
    title: 'Contabilidad',
    description: 'Plan de cuentas, cierre mensual y reportes financieros.',
  },
  {
    icon: Building2,
    title: 'Multi-hotel y equipo',
    description: 'Gestiona varios hoteles con una misma cuenta e invita a tu equipo con roles y permisos.',
  },
  {
    icon: BarChart3,
    title: 'Reportes',
    description: 'Consulta la ocupación y los resultados de tu hotel.',
  },
];

export interface FaqItem {
  question: string;
  answer: string;
}

export const FAQS: FaqItem[] = [
  {
    question: '¿Hay contrato de permanencia?',
    answer: 'No. Pagas mes a mes y puedes cancelar cuando quieras.',
  },
  {
    question: '¿Me ayudan a cargar mis habitaciones y tarifas?',
    answer: 'Sí. Te acompañamos en la configuración inicial.',
  },
  {
    question: '¿Qué incluye la prueba gratis?',
    answer: `Tienes ${TRIAL_DAYS} días para usar el sistema con tu propio hotel: reservas, habitaciones, caja y el resto de las funciones de gestión.`,
  },
  {
    question: '¿Necesito una tarjeta para empezar?',
    answer: 'No. Te registras con tu correo y empiezas a usar el sistema sin cargar ningún medio de pago.',
  },
  {
    question: `¿Qué pasa al terminar los ${TRIAL_DAYS} días?`,
    answer:
      'Contáctanos para activar el plan que elijas. Mientras tanto, tu hotel queda en modo de solo lectura: puedes consultar tu información, pero no cargar movimientos nuevos.',
  },
  {
    question: '¿Puedo cambiar de plan más adelante?',
    answer: 'Sí. Si tu hotel crece, escríbenos y te ayudamos a pasar a un plan con más capacidad.',
  },
  {
    question: '¿Mis datos están seguros?',
    answer:
      'La información de cada hotel está aislada: solo las personas de tu equipo con acceso pueden verla. Cada usuario ingresa con su propia cuenta.',
  },
  {
    question: '¿Cómo contacto a soporte?',
    answer: 'Escríbenos por WhatsApp desde esta página y te respondemos lo antes posible.',
  },
];
