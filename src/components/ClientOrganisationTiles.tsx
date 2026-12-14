import { TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import './client-organisation-tiles.css';

export function ClientOrganisationTiles({ value, disabled, onChange }: {
  value: TenantId; disabled: boolean; onChange: (id: TenantId) => void;
}) {
  const organisations = [...new Set<TenantId>([TENANT_ID, 'mpact', 'discovery'])];
  return <div className="client-organisation-tiles" aria-label="Client organisations">
    {organisations.map(id => {
      const brand = TENANTS[id];
      const selected = value === id;
      const manageable = id === TENANT_ID || TENANT_ID === 'investec';
      return <article key={id} data-brand={id} className={`client-organisation-tile${selected ? ' is-selected' : ''}`}>
        <div className="client-organisation-brand"><img src={id === 'mpact' ? '/logos/mpact-recycling-transparent.svg' : brand.logo!} alt={`${brand.name} logo`} /></div>
        <div className="client-organisation-copy">
          <div className="client-organisation-heading"><h3>{brand.name}</h3><span className="client-organisation-badge">Client portal</span></div>
          <p>Client accounts, published cohorts and approved documents.</p>
          <div className="client-organisation-actions">
            {manageable && <button type="button" className="btn" disabled={disabled} aria-pressed={selected} onClick={() => onChange(id)}>
              {selected ? 'Selected' : 'Manage client'}
            </button>}
            <a className="btn" href={`/clients/${id}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${brand.name} portal in a new tab`}>Open portal</a>
          </div>
        </div>
      </article>;
    })}
  </div>;
}
