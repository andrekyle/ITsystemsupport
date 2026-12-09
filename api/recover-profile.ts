import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'edge' };
declare const process: { env?: Record<string, string | undefined> };

/** Recover an administrator-created profile using the verified login email. */
export default async function handler(request: Request): Promise<Response> {
  const fail = (error: string, status: number) => Response.json({ error }, { status });
  const databaseFailure = (stage: string, error: { code?: string; message?: string }, status?: number) => {
    // Log database diagnostics only; never tokens, profile records or credentials.
    console.error('Profile recovery database failure', { stage, status, code: error.code, message: error.message });
    if (status === 401 || error.code === 'PGRST301' || /invalid.*(?:key|jwt)|api key/i.test(error.message ?? '')) {
      return fail('Staff sign-in recovery is unavailable because the server Supabase key is invalid. The site administrator must check SUPABASE_SERVICE_ROLE_KEY and the Supabase project URL, then redeploy.', 503);
    }
    if (status === 403 || error.code === '42501') {
      return fail('Staff sign-in recovery is blocked by database permissions. The site administrator must check the server Supabase service key and database access.', 503);
    }
    return fail('Staff sign-in recovery could not access the database. The site administrator should check the recover-profile server logs.', 503);
  };
  if (request.method !== 'POST') return fail('Use POST.', 405);
  const env = process.env ?? {};
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !env.SUPABASE_SERVICE_ROLE_KEY) return fail('Profile recovery is not configured on the server.', 503);
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer\s+\S+$/.test(authorization)) return fail('Sign in before recovering your profile.', 401);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const caller = createClient(url, key, { ...options, global: { headers: { Authorization: authorization } } });
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, options);
  try {
    const [identity, tenant, portal] = await Promise.all([
      caller.auth.getUser(authorization.replace(/^Bearer\s+/i, '')),
      caller.rpc('current_tenant'), caller.rpc('is_client_portal'),
    ]);
    const user = identity.data.user;
    if (identity.error || !user || !user.email || !user.email_confirmed_at) return fail('A verified email login is required.', 401);
    if (tenant.error || !tenant.data || portal.error || portal.data !== false) return fail('Learning platform access is required.', 403);
    const administrators = await admin.from('admins').select('user_id').eq('tenant_id', tenant.data);
    if (administrators.error) return databaseFailure('administrator lookup', administrators.error, administrators.status);
    const trustedOwners = new Set((administrators.data ?? []).map(row => row.user_id));
    const email = user.email.trim().toLowerCase();
    const candidates = new Map<string, Record<string, any>>();
    // Only administrator-held records may grant a recovered staff role.
    for (let offset = 0; ; offset += 1000) {
      const rows = await admin.from('app_state').select('user_id,value').eq('tenant_id', tenant.data).eq('key', 'itss.profiles').order('user_id').range(offset, offset + 999);
      if (rows.error) return databaseFailure('profile lookup', rows.error, rows.status);
      for (const row of rows.data ?? []) {
        if (!trustedOwners.has(row.user_id)) continue;
        const profiles = JSON.parse(row.value);
        if (!Array.isArray(profiles)) continue;
        for (const profile of profiles) {
          if (typeof profile?.id !== 'string' || typeof profile.name !== 'string' ||
            !['Learner', 'Facilitator', 'Assessor', 'Moderator'].includes(profile.role) ||
            profile.enrolment?.email?.trim().toLowerCase() !== email) continue;
          const previous = candidates.get(profile.id);
          if (previous && (previous.role !== profile.role || previous.cloudUserId !== profile.cloudUserId)) return fail('Your saved profile copies disagree. An administrator needs to review them.', 409);
          candidates.set(profile.id, profile);
        }
      }
      if ((rows.data?.length ?? 0) < 1000) break;
    }
    if (candidates.size === 0) return fail('No administrator-created profile matches your verified email in this tenant.', 404);
    if (candidates.size !== 1) return fail('Multiple profiles match your email. An administrator needs to resolve the duplicates.', 409);
    const profile = [...candidates.values()][0];
    if (profile.cloudUserId && profile.cloudUserId !== user.id) {
      const oldAccount = await admin.auth.admin.getUserById(profile.cloudUserId);
      if (oldAccount.data.user || oldAccount.error?.status !== 404) return fail('Your profile is linked to another account. An administrator needs to correct its ownership.', 409);
    }
    const recovered: Record<string, any> = { ...profile, cloudUserId: user.id };
    delete recovered.passwordHash;
    // Persist only to this authenticated account; retain any other saved profiles.
    const existing = await admin.from('app_state').select('value').eq('tenant_id', tenant.data).eq('user_id', user.id).eq('key', 'itss.profiles').maybeSingle();
    if (existing.error) return databaseFailure('account lookup', existing.error, existing.status);
    const profiles = JSON.parse(existing.data?.value ?? '[]');
    if (!Array.isArray(profiles)) return fail('Your saved account data needs administrator review.', 409);
    const value = JSON.stringify([...profiles.filter(p => p.id !== recovered.id), recovered]);
    const record = { tenant_id: tenant.data, user_id: user.id, key: 'itss.profiles', value, updated_at: new Date().toISOString() };
    const saved = existing.data
      ? await admin.from('app_state').update({ value, updated_at: record.updated_at }).eq('tenant_id', tenant.data).eq('user_id', user.id).eq('key', 'itss.profiles').eq('value', existing.data.value).select('user_id')
      : await admin.from('app_state').insert(record).select('user_id');
    if (saved.error) return databaseFailure('save recovered profile', saved.error, saved.status);
    if (!saved.data?.length) return fail('Your profile changed during recovery. Please retry.', 409);
    return Response.json({ profile: recovered }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return fail('Your saved profile could not be recovered. An administrator needs to check the account record.', 500);
  }
}
