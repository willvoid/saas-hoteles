import { FEATURE_AREAS } from './content';

export default function FeaturesSection() {
  return (
    <section id="funcionalidades" className="home-section" aria-labelledby="home-features-title">
      <div className="home-wrap">
        <h2 id="home-features-title">Qué resuelve en cada área del hotel</h2>
        <div className="home-areas">
          {FEATURE_AREAS.map(({ area, items }) => (
            <div key={area} className="home-area">
              <h3>{area}</h3>
              <dl>
                {items.map(({ title, description }) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{description}</dd>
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
