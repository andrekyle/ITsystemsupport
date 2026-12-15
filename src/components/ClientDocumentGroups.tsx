import type { ClientDocument } from '../lib/clientPortal';
import { Icon } from '../icons';

const categoryIcons = {
  Registers: 'clipboard',
  'B-BBEE Compliance': 'shield',
  Reports: 'chart',
  Workbooks: 'book',
  Programme: 'folder',
  Evidence: 'document',
} as const;

export function ClientDocumentGroups({ documents, busy, onTogglePublished }: {
  documents: ClientDocument[];
  busy: boolean;
  onTogglePublished?: (document: ClientDocument) => void;
}) {
  const groups = new Map<string, ClientDocument[]>();
  for (const document of documents) {
    const category = document.category || 'Other documents';
    groups.set(category, [...(groups.get(category) ?? []), document]);
  }
  return <div className="client-document-groups">
    {[...groups].map(([category, items]) => <details className="client-document-group" key={category}>
      <summary>
        <span className="client-document-group-icon" aria-hidden="true"><Icon name={categoryIcons[category as keyof typeof categoryIcons] ?? 'document'} size={18} /></span>
        <span className="client-document-group-copy">
          <strong>{category}</strong>
          <span>{items.filter(item => item.published).length} published{items.some(item => !item.published) && <> · {items.filter(item => !item.published).length} {items.filter(item => !item.published).length === 1 ? 'draft' : 'drafts'}</>}</span>
        </span>
        <span className="client-document-group-count" aria-label={`${items.length} documents`}>{items.length}</span>
        <svg className="client-document-group-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6" /></svg>
      </summary>
      <ul className="client-document-list">
        {items.map(document => <li key={document.id}>
          <span className="client-document-copy">
            <span className="client-document-title">{document.title}</span>
            <span className={`client-document-status${document.published ? ' is-published' : ''}`}>{document.published ? 'Published' : 'Draft'}</span>
          </span>
          {onTogglePublished && <button type="button" className="client-document-action" disabled={busy} onClick={() => onTogglePublished(document)} aria-label={`${document.published ? 'Unpublish' : 'Publish to client'}: ${document.title}`}>
            {document.published ? 'Unpublish' : 'Publish to client'}
          </button>}
        </li>)}
      </ul>
    </details>)}
  </div>;
}
