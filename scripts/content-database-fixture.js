const rows = new Map();
globalThis.contentDatabaseRows = rows;
export const cloudEnabled = true;
export const supabase = {
  from(table) {
    let key;
    let tenant;
    const query = {
      select() { return query; },
      eq(column, value) { if (column === 'key') key = value; if (column === 'tenant_id') tenant = value; return query; },
      async maybeSingle() { return { data: rows.get(`${table}:${tenant}:${key}`) ?? null, error: null }; },
      async upsert(row) {
        if (globalThis.contentDatabaseError) return { error: {message: globalThis.contentDatabaseError} };
        rows.set(`${table}:${row.tenant_id}:${row.key}`, structuredClone(row));
        return {error: null};
      },
    };
    return query;
  },
};
export const makeHeadlessClient = () => null;
export const SUPABASE_URL = '';
export const SUPABASE_ANON_KEY = '';
