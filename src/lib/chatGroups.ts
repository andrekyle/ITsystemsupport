import { supabase } from './supabase';
import { TENANT_ID } from './tenant';

export interface ChatGroup { id: string; tenant_id: string; course_id: string | null; name: string; kind: 'group' | 'admin'; created_at: string }
export interface GroupMessage { id: string; group_id: string; sender_user_id: string; sender_name: string; body: string; sent_at: string }
export const groupCourseKey = (course: string) => course === 'itssinvestec2026' ? 'itss' : course;
function client() { if (!supabase) throw new Error('Sign in with cloud access to use group chat.'); return supabase; }
export function groupChatError(cause: unknown) {
  const message = (cause as { message?: string })?.message || 'Group chat could not be loaded. Please retry.';
  return /does not exist|schema cache|could not find/i.test(message) ? 'Apply the chat groups database migration, then retry.' : message;
}
export async function loadChatGroups(course: string): Promise<{ groups: ChatGroup[]; admin: boolean }> {
  const sb = client();
  const [result, admin] = await Promise.all([
    sb.from('chat_groups').select('*').eq('tenant_id', TENANT_ID).order('created_at', { ascending: false }),
    sb.rpc('can_manage_company_administration'),
  ]);
  if (result.error) throw result.error;
  return { groups: ((result.data ?? []) as ChatGroup[]).filter(group => group.kind === 'admin' || group.course_id === groupCourseKey(course)), admin: !admin.error && admin.data === true };
}
export async function createChatGroup(name: string, course: string, members: string[]): Promise<ChatGroup> {
  const result = await client().rpc('create_chat_group', { p_name: name.trim(), p_course_id: groupCourseKey(course), p_member_ids: members });
  if (result.error) throw result.error;
  return Array.isArray(result.data) ? result.data[0] : result.data;
}
export async function openAdminChatGroup(): Promise<ChatGroup> {
  const result = await client().rpc('ensure_admin_chat_group');
  if (result.error) throw result.error;
  return Array.isArray(result.data) ? result.data[0] : result.data;
}
export async function loadGroupMessages(id: string, limit: number): Promise<GroupMessage[]> {
  const sb = client();
  const access = await sb.from('chat_groups').select('id').eq('id', id).maybeSingle();
  if (access.error) throw access.error;
  if (!access.data) throw new Error('This group is no longer available to your account.');
  const result = await sb.from('chat_group_messages').select('*').eq('group_id', id)
    .order('sent_at', { ascending: false }).order('id', { ascending: false }).limit(limit);
  if (result.error) throw result.error;
  return (result.data as GroupMessage[]).reverse();
}
export async function sendGroupMessage(id: string, body: string): Promise<GroupMessage> {
  const result = await client().rpc('send_chat_group_message', { p_group_id: id, p_body: body.trim() });
  if (result.error) throw result.error;
  return Array.isArray(result.data) ? result.data[0] : result.data;
}
