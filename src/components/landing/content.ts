export const TRIAL_DAYS = 30;
export const REGISTER_PATH = '/registro';

interface FeatureArea {
  area: string;
  items: { title: string; description: string }[];
}

export const FEATURE_AREAS: FeatureArea[] = [
  {
    area: 'Recepción',
    items: [
      {
        title: 'Reservas y calendario',
        description: 'Carga reservas, revisa la disponibilidad y sigue cada estadía hasta el check-out.',
      },
      {
        title: 'Caja y cobros',
        description: 'Los consumos y pagos van a la cuenta del huésped, y la caja se abre y se cierra por turno.',
      },
    ],
  },
  {
    area: 'Habitaciones',
    items: [
      {
        title: 'Estado de limpieza',
        description: 'El personal marca cada cuarto cuando termina y recepción lo ve en el momento.',
      },
      {
        title: 'Tipos y tarifas',
        description: 'Define tipos de habitación y sus tarifas según la fecha.',
      },
    ],
  },
  {
    area: 'Administración',
    items: [
      {
        title: 'Factura electrónica SIFEN',
        description: 'Emite facturas válidas ante la DNIT desde la cuenta del huésped, sin copiar datos a otro sistema.',
      },
      {
        title: 'Contabilidad y reportes',
        description: 'Plan de cuentas, cierre mensual, ocupación y resultados.',
      },
      {
        title: 'Varios hoteles, un equipo',
        description: 'Administra más de un hotel con la misma cuenta y da a cada persona el rol que le toca.',
      },
    ],
  },
];

interface FaqGroup {
  topic: string;
  items: { question: string; answer: string }[];
}

export const FAQ_GROUPS: FaqGroup[] = [
  {
    topic: 'Prueba y pagos',
    items: [
      {
        question: '¿Qué incluye la prueba gratis?',
        answer: `${TRIAL_DAYS} días para usar el sistema con tu propio hotel: reservas, habitaciones, caja y el resto de las funciones de gestión.`,
      },
      {
        question: '¿Necesito una tarjeta para empezar?',
        answer: 'No. Te registras con tu correo, sin cargar ningún medio de pago.',
      },
      {
        question: `¿Qué pasa al terminar los ${TRIAL_DAYS} días?`,
        answer:
          'Contáctanos para activar el plan que elijas. Mientras tanto, tu hotel queda en modo de solo lectura: puedes consultar tu información, pero no cargar movimientos nuevos.',
      },
      {
        question: '¿Hay contrato de permanencia?',
        answer: 'No. Pagas mes a mes y puedes cancelar cuando quieras.',
      },
      {
        question: '¿Puedo cambiar de plan más adelante?',
        answer: 'Sí. Si tu hotel crece, escríbenos y te ayudamos a pasar a un plan con más capacidad.',
      },
    ],
  },
  {
    topic: 'Factura electrónica',
    items: [
      {
        question: '¿Las facturas son válidas ante la DNIT?',
        answer: 'Sí. Se emiten a través de SIFEN, el sistema oficial de facturación electrónica de Paraguay.',
      },
      {
        question: '¿Qué necesito para facturar?',
        answer:
          'Estar habilitado como emisor electrónico ante la DNIT y tener tu firma digital. Si todavía no los tienes, te guiamos en el proceso.',
      },
    ],
  },
  {
    topic: 'Datos y soporte',
    items: [
      {
        question: '¿Me ayudan a cargar mis habitaciones y tarifas?',
        answer: 'Sí. Te acompañamos en la configuración inicial.',
      },
      {
        question: '¿Mis datos están seguros?',
        answer:
          'La información de cada hotel está aislada: solo las personas de tu equipo con acceso pueden verla. Cada usuario ingresa con su propia cuenta.',
      },
      {
        question: '¿Cómo contacto a soporte?',
        answer: 'Por WhatsApp, desde esta página. Te respondemos lo antes posible.',
      },
    ],
  },
];
