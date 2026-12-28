import { createClient } from '@supabase/supabase-js';
export const config = { runtime: 'edge' };
declare const process: { env?: Record<string, string | undefined> };

export default async function handler(request: Request): Promise<Response> {
  const fail = (error: string, status: number) => Response.json({ error }, { status });
  if (request.method !== 'POST') return fail('Use POST.', 405);
  const env = process.env ?? {};
  const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const key = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key || !env.SUPABASE_SERVICE_ROLE_KEY) return fail('User deletion requires SUPABASE_SERVICE_ROLE_KEY on the server.', 503);
  const authorization = request.headers.get('authorization') ?? '';
  if (!/^Bearer\s+\S+$/.test(authorization)) return fail('Sign in as an administrator.', 401);
  const options = { auth: { persistSession: false, autoRefreshToken: false } };
  const caller = createClient(url, key, { ...options, global: { headers: { Authorization: authorization } } });
  const admin = createClient(url, env.SUPABASE_SERVICE_ROLE_KEY, options);
  try {
    const [identity, permission, portal, tenant] = await Promise.all([
      caller.auth.getUser(authorization.replace(/^Bearer\s+/i, '')),
      caller.rpc('can_manage_company_administration'), caller.rpc('is_client_portal'), caller.rpc('current_tenant'),
    ]);
    if (identity.error || !identity.data.user || permission.error || permission.data !== true || portal.error || portal.data !== false || tenant.error || !tenant.data) return fail('Provider administrator access is required.', 403);
    const { owner, profileId } = await request.json();
    if (typeof owner !== 'string' || !owner || typeof profileId !== 'string' || !profileId) return fail('A saved account profile is required.', 422);
    const row = await admin.from('app_state').select('value').eq('tenant_id', tenant.data).eq('user_id', owner).eq('key', 'itss.profiles').maybeSingle();
    if (row.error) return fail('Could not read the saved account profile.', 500);
    const profiles = JSON.parse(row.data?.value ?? '[]');
    const profile = Array.isArray(profiles) ? profiles.find(p => p.id === profileId) : undefined;
    if (!profile) return fail('The saved profile was not found. Refresh the user list.', 404);
    const targetId = profile.cloudUserId || owner;
    const target = await admin.auth.admin.getUserById(targetId);
    const user = target.data.user;
    // Only an explicit, saved account link and Auth's user-not-found response
    // prove this is an orphan. Network/authentication errors must fail closed.
    const orphan = !!profile.cloudUserId && !user && target.error?.status === 404 && target.error?.code === 'user_not_found';
    const targetTenant = user?.app_metadata?.tenant_id || user?.user_metadata?.tenant_id || 'investec';
    if (!orphan && (target.error || !user || targetTenant !== tenant.data || !profile.enrolment?.email || user.email?.toLowerCase() !== profile.enrolment.email.trim().toLowerCase())) return fail('This profile is not linked to a matching Supabase login. Check its saved email and account link first.', 409);
    if (targetId === identity.data.user.id) return fail('You cannot delete your own signed-in account.', 409);
    const protectedAccount = await admin.from('admins').select('user_id').eq('user_id', targetId).limit(1);
    if (protectedAccount.error) return fail('Could not verify account protection.', 500);
    if (protectedAccount.data?.length || profile.role === 'Super User') return fail('Protected administrator accounts cannot be deleted here.', 409);
    const superPermission = await caller.rpc('is_admin');
    const administrator = await admin.from('qualification_administrators').select('user_id').eq('user_id', targetId).limit(1);
    if (superPermission.error || administrator.error) return fail('Could not verify administrator protection.', 500);
    if (superPermission.data !== true && (administrator.data?.length || profile.role === 'Admin')) return fail('Only the Super User can delete administrator accounts.', 403);
    const otherTenant = await admin.from('app_state').select('tenant_id').eq('user_id', targetId).neq('tenant_id', tenant.data).limit(1);
    if (otherTenant.error) return fail('Could not verify account ownership.', 500);
    if (otherTenant.data?.length) return fail('This login has records in another tenant and cannot be deleted here.', 409);
    const deletionSupport = await admin.from('deleted_profiles').select('profile_id').limit(0);
    if (deletionSupport.error) return fail('Install the deleted profile database migration before deleting users. This prevents old devices from restoring deleted profiles.', 503);

    // Read every saved directory copy before making changes. Never match by name.
    const copies: { user_id: string; value: string }[] = [];
    for (let offset = 0; ; offset += 1000) {
      const result = await admin.from('app_state').select('user_id,value').eq('tenant_id', tenant.data).eq('key', 'itss.profiles').order('user_id').range(offset, offset + 999);
      if (result.error) return fail('Could not load profile copies. Nothing has been deleted.', 500);
      copies.push(...(result.data ?? []));
      if ((result.data?.length ?? 0) < 1000) break;
    }
    const ids = new Set<string>([profileId]);
    for (const copy of copies) {
      const list = JSON.parse(copy.value);
      if (!Array.isArray(list)) throw new Error('Invalid saved directory.');
      for (const p of list) {
        const matches = p.id === profileId || p.cloudUserId === targetId;
        if (matches && typeof p.id === 'string') ids.add(p.id);
      }
    }

    // Storage objects must be removed through Storage before deleting their owner.
    const bucket = admin.storage.from('files');
    async function removeFolder(prefix: string): Promise<void> {
      const paths: string[] = [];
      const folders: string[] = [];
      for (let offset = 0; ; offset += 1000) {
        const result = await bucket.list(prefix, { limit: 1000, offset, sortBy: { column: 'name', order: 'asc' } });
        if (result.error) throw new Error('Could not list account files. Retry deletion.');
        for (const item of result.data ?? []) {
          (item.id ? paths : folders).push(`${prefix}/${item.name}`);
        }
        if ((result.data?.length ?? 0) < 1000) break;
      }
      for (const folder of folders) await removeFolder(folder);
      for (let i = 0; i < paths.length; i += 100) {
        const result = await bucket.remove(paths.slice(i, i + 100));
        if (result.error) throw new Error('Some account files could not be removed. Retry deletion.');
      }
    }
    if (!orphan) {
      await removeFolder(`${tenant.data}/${targetId}`);
      await removeFolder(targetId); // Legacy private file paths.
      const deleted = await admin.auth.admin.deleteUser(targetId);
      if (deleted.error) return fail(`Supabase could not delete the login: ${deleted.error.message}`, 400);
    }
    // Durable markers and removal of every directory copy commit together.
    const recorded = await admin.rpc('record_deleted_profiles', { target_tenant: tenant.data, profile_ids: [...ids] });
    if (recorded.error) return fail('The login is gone, but permanent profile removal failed. Retry Delete user to finish cleanup.', 503);
    return Response.json({ ok: true, deletedProfileIds: [...ids], deletedUserId: targetId });
  } catch (error) {
    return fail(error instanceof SyntaxError ? 'Invalid request or saved profile data.' : error instanceof Error ? error.message : 'User deletion failed. Please retry.', 500);
  }
}
