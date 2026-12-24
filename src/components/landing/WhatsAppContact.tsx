import { buildWhatsAppUrl } from '../../utils/landing';

const WHATSAPP_MESSAGE = 'Hola, quiero más información sobre el sistema de gestión hotelera.';

// Renders nothing when no number is configured.
export default function WhatsAppContact() {
  const whatsappUrl = buildWhatsAppUrl(import.meta.env.VITE_WHATSAPP_NUMBER, WHATSAPP_MESSAGE);
  if (!whatsappUrl) return null;

  return (
    <>
      <p>Si tu pregunta no está aquí, escríbenos. También te mostramos el sistema con un hotel como el tuyo.</p>
      <a href={whatsappUrl} className="home-btn home-btn-quiet" target="_blank" rel="noopener noreferrer">
        Escribir por WhatsApp
      </a>
    </>
  );
}
