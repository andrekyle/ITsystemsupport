import type { CSSProperties } from 'react';
import { TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import './client-organisation-tiles.css';

export function ClientOrganisationTiles({ value, disabled, onChange }: {
  value: TenantId; disabled: boolean; onChange: (id: TenantId) => void;
}) {
  const organisations = [...new Set<TenantId>([TENANT_ID, 'mpact'])];
  return <div className="client-organisation-tiles" aria-label="Client organisations">
    {organisations.map(id => {
      const brand = TENANTS[id];
      const selected = value === id;
      const manageable = id === TENANT_ID || TENANT_ID === 'investec';
      return <article key={id} className={`client-organisation-tile${selected ? ' is-selected' : ''}`}
        style={{ '--organisation-accent': brand.accent } as CSSProperties}>
        <div className="client-organisation-brand"><img src={brand.logo!} alt={`${brand.name} logo`} /></div>
        <div className="client-organisation-copy">
          <div className="client-organisation-heading"><h3>{brand.name}</h3><span className="client-organisation-badge">Client portal</span></div>
          <p>Client accounts, published cohorts and approved documents.</p>
          <div className="client-organisation-actions">
            {manageable && <button type="button" disabled={disabled} aria-pressed={selected} onClick={() => onChange(id)}>
              {selected ? <><span aria-hidden="true">✓</span> Selected</> : 'Manage client'}
            </button>}
            <a href={`/clients/${id}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${brand.name} portal in a new tab`}>Open portal <span aria-hidden="true">↗</span></a>
          </div>
        </div>
      </article>;
    })}
    <article className="client-organisation-tile is-demo" style={{ '--organisation-accent': TENANTS.discovery.accent } as CSSProperties}>
      <div className="client-organisation-brand"><img src={TENANTS.discovery.logo!} alt="Discovery logo" /></div>
      <div className="client-organisation-copy">
        <div className="client-organisation-heading"><h3>Discovery</h3><span className="client-organisation-badge">Demo</span></div>
        <p>Preview the Discovery-branded client experience.</p>
        <div className="client-organisation-actions"><a href="/clients/discovery-demo" target="_blank" rel="noopener noreferrer" aria-label="Open Discovery demo in a new tab">Explore demo <span aria-hidden="true">↗</span></a></div>
      </div>
    </article>
  </div>;
}
