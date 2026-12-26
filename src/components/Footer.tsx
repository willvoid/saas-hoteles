import React from 'react';

interface FooterProps {
  /** Current hotel; left out of the copyright line when unknown. */
  hotelName?: string | null;
}

const Footer: React.FC<FooterProps> = ({ hotelName }) => {
  const owner = [hotelName?.trim(), new Date().getFullYear()].filter(Boolean).join(' ');

  return (
    <footer className="dashboard-footer">
      <p>© Copyright {owner}. Todos los Derechos Reservados | Desarrollado por AI WS WA</p>
    </footer>
  );
};

export default Footer;
