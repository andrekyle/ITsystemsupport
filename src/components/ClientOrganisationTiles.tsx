import { HONOR_BRAND, TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import { Icon } from '../icons';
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
        {selected && <header className="client-organisation-header">
          <span className="client-organisation-status"><span aria-hidden="true" />Selected</span>
        </header>}
        <div className="client-organisation-copy">
          <div className="client-organisation-title"><Icon name="briefcase" size={22} /><h3>{brand.name}</h3></div>
          <p className="client-organisation-description">Qualifications, learners and published evidence</p>
          <div className="client-organisation-actions">
            {manageable && <button type="button" className="btn" disabled={disabled} aria-pressed={selected} onClick={() => onChange(id)}>
              <Icon name={selected ? 'check' : 'folder'} size={17} /><span>Manage client</span>
            </button>}
            <a className="btn" href={`/clients/${route}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${brand.name} portal in a new tab`}><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true"><path d="M14 4h6v6M20 4 10 14M10 4H4v16h16v-6" /></svg><span>Open portal</span></a>
          </div>
        </div>
      </article>;
    })}
  </div>;
}
