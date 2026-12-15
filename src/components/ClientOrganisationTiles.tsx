import { HONOR_BRAND, TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import './client-organisation-tiles.css';

export function ClientOrganisationTiles({ value, disabled, onChange }: {
  value: TenantId; disabled: boolean; onChange: (id: TenantId) => void;
}) {
  const organisations = [...new Set<TenantId>([TENANT_ID, 'mpact', 'discovery'])].map(id => ({ route: id as string, id, brand: TENANTS[id] }));
  organisations.push({ route: 'honor', id: 'mpact', brand: HONOR_BRAND });
  return <div className="client-organisation-tiles" aria-label="Client organisations">
    {organisations.map(({ route, id, brand }) => {
      const selected = value === id;
      const manageable = id === TENANT_ID || TENANT_ID === 'investec';
      return <article key={route} data-brand={route} className={`client-organisation-tile${selected ? ' is-selected' : ''}`}>
        <div className="client-organisation-brand"><img src={route === 'mpact' ? '/logos/mpact-recycling-transparent.svg' : brand.logo!} alt={`${brand.name} logo`} /></div>
        <div className="client-organisation-copy">
          <div className="client-organisation-heading"><h3>{brand.name}</h3></div>
          <p>{route === 'honor' ? 'HONOR branding with the same MPACT accounts, learners and documents.' : 'Client accounts, published cohorts and approved documents.'}</p>
          <div className="client-organisation-actions">
            {manageable && <button type="button" className="btn" disabled={disabled} aria-pressed={selected} onClick={() => onChange(id)}>
              {selected ? 'Selected' : 'Manage client'}
            </button>}
            <a className="btn" href={`/clients/${route}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${brand.name} portal in a new tab`}>Open portal</a>
          </div>
        </div>
      </article>;
    })}
  </div>;
}
