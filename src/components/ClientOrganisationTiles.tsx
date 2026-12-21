import { HONOR_BRAND, TENANTS, TENANT_ID, type TenantId } from '../lib/tenant';
import { Icon } from '../icons';
import './client-organisation-tiles.css';

export type ClientTileStats = { learners: number | null; accounts: number | null; documents: number | null; loading?: boolean };

export function ClientOrganisationTiles({ value, selectedPortal = value, disabled, onChange }: {
  value: TenantId; selectedPortal?: string; disabled: boolean; onChange: (id: TenantId, portal: string) => void;
  statistics?: Partial<Record<TenantId, ClientTileStats>>;
}) {
  const organisations = [...new Set<TenantId>([TENANT_ID, 'mpact', 'discovery'])].map(id => ({ route: id as string, id, brand: TENANTS[id] }));
  organisations.push({ route: 'honor', id: 'mpact', brand: HONOR_BRAND });
  return <div className="client-organisation-tiles" aria-label="Client organisations">
    {organisations.map(({ route, id, brand }) => {
      const selected = value === id && selectedPortal === route;
      const manageable = id === TENANT_ID || TENANT_ID === 'investec';
      return <article key={route} data-brand={route} className={`client-organisation-tile${selected ? ' is-selected' : ''}`}>
        <div className="client-organisation-brand"><img src={route === 'mpact' ? '/logos/mpact-recycling-transparent.svg' : brand.logo!} alt={`${brand.name} logo`} />{selected && <span className="client-organisation-selected">● Selected</span>}</div>
        <div className="client-organisation-copy">
          <div className="client-organisation-actions">
            {manageable && <button type="button" className="btn client-manage-icon" disabled={disabled} aria-pressed={selected} aria-label={`Select ${brand.name} client`} data-app-tooltip={`Manage ${brand.name} client`} onClick={() => onChange(id, route)}>
              <Icon name={selected ? 'check' : 'folder'} size={16} />
            </button>}
            <a className="btn ghost" href={`/clients/${route}`} target="_blank" rel="noopener noreferrer" aria-label={`Open ${brand.name} portal in a new tab`}><Icon name="externalLink" />Open portal</a>
          </div>
        </div>
      </article>;
    })}
  </div>;
}
