import { FAQ_GROUPS } from './content';
import WhatsAppContact from './WhatsAppContact';

export default function FaqSection() {
  return (
    <section id="faq" className="home-section" aria-labelledby="home-faq-title">
      <div className="home-wrap home-faq">
        <div className="home-faq-intro">
          <h2 id="home-faq-title">Preguntas frecuentes</h2>
          <WhatsAppContact />
        </div>
        <div>
          {FAQ_GROUPS.map(({ topic, items }) => (
            <div key={topic} className="home-faq-group">
              <h3>{topic}</h3>
              <dl>
                {items.map(({ question, answer }) => (
                  <div key={question}>
                    <dt>{question}</dt>
                    <dd>{answer}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
