const ROOT = '/figures/qualifications/';

/** Prefer saved metadata, while keeping legacy names readable without a migration. */
export function qualificationTile(name: string, savedSaqaId?: string) {
  const saqaId = savedSaqaId === undefined ? name.match(/\b\d{5,9}\b/)?.[0] : savedSaqaId.trim();
  const title = name.replace(/^\s*(?:SAQA\s*(?:ID\s*)?)?\d{5,9}\b\s*[-–—:]?\s*/i, '').trim() || name;
  const subject = `${saqaId ?? ''} ${title}`.toLowerCase();
  const artwork = /118792|\bai\b|artificial intelligence/.test(subject) ? 'ai'
    : /61591|end[ -]user computing/.test(subject) ? 'end-user-computing-young-group'
    : /118707|software|programming|developer/.test(subject) ? 'software'
    : /110942|supply chain|logistics|warehouse/.test(subject) ? 'supply-chain'
    : /67465|business administration|office administration/.test(subject) ? 'business-admin'
    : /66249|venture.*(?:level\s*4|nqf\s*4)/.test(subject) ? 'venture-growth'
    : /49648|venture|entrepreneur/.test(subject) ? 'new-venture'
    : 'management';
  const icon = artwork === 'ai' ? 'robot' : artwork === 'end-user-computing-young-group' ? 'monitor' : artwork === 'software' ? 'server'
    : artwork === 'supply-chain' ? 'network' : artwork === 'business-admin' ? 'document' : 'briefcase';
  return { saqaId, title, image: `${ROOT}${artwork}.webp`, icon };
}
