import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Header } from '../src/components/Header';
import type { Profile } from '../src/types';
import '../src/styles.css';
import '../src/design-system.css';

const tick = () => new Promise(resolve => setTimeout(resolve, 180));
function assert(value: unknown, message: string): asserts value { if (!value) throw Error(message); }
let profileOpened = 0;
let signedOut = 0;
function Fixture() {
  const [profile, setProfile] = useState<Profile>({ id: 'menu-admin', name: 'Programme Finance Manager', role: 'Admin', staffRoles: [], createdAt: '2026-12-29', avatar: 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#0084ff"/></svg>') });
  return <Header profile={profile} route={{page:'students'}} theme="light" onToggleTheme={()=>{}} onToggleSidebar={()=>{}} onSignOut={()=>{signedOut++;}} onUpdateProfile={patch=>setProfile(current=>({...current,...patch}))} onOpenProfile={()=>{profileOpened++;}}/>;
}
async function test() {
  createRoot(document.getElementById('fixture')!).render(<Fixture/>);
  await tick();
  const trigger = document.querySelector<HTMLButtonElement>('[aria-label="Open account menu"]')!;
  for (const theme of ['light', 'dark']) {
    document.documentElement.dataset.theme = theme;
    trigger.click(); await tick();
    const menu = document.querySelector<HTMLElement>('[role="dialog"][aria-label="Account menu"]')!;
    assert(menu, 'Account popup opens');
    const box = menu.getBoundingClientRect();
    assert(box.width<=264 && box.left>=0 && box.right<=innerWidth, 'Compact menu fits viewport');
    assert(getComputedStyle(menu.querySelector('.pm-item')!).fontWeight==='400', 'Action labels use regular weight');
    assert(menu.querySelector('.pm-item')===document.activeElement, 'Opening focuses the first action');
    assert(menu.querySelector('.pm-head')?.textContent?.includes('Programme Finance Manager'), 'Menu identifies the account');
    const avatar=menu.querySelector('.pm-head :is(.avatar,.avatar-img)')!.getBoundingClientRect();
    assert(avatar.width===32 && avatar.height===32, 'Account avatar remains a compact circle');
    const qualification = menu.querySelector<HTMLButtonElement>('[role="combobox"]')!;
    qualification.click(); await tick();
    assert(qualification.getAttribute('aria-expanded')==='true', 'Qualification list opens');
    qualification.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await tick();
    assert(qualification.getAttribute('aria-expanded')==='false' && menu.isConnected, 'First Escape closes only the qualification list');
    qualification.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await tick();
    assert(!document.querySelector('.profile-menu') && document.activeElement===trigger, 'Second Escape closes menu and restores trigger focus');
  }
  trigger.click(); await tick();
  [...document.querySelectorAll<HTMLButtonElement>('.pm-item')].find(button=>button.textContent?.includes('Remove picture'))!.click(); await tick();
  assert(![...document.querySelectorAll('.pm-item')].some(button=>button.textContent?.includes('Remove picture')), 'Removing picture updates available actions');
  assert([...document.querySelectorAll('.pm-item')].some(button=>button.textContent?.includes('Add profile picture')), 'Picture upload remains available');
  document.querySelector<HTMLButtonElement>('.pm-item')!.click(); await tick();
  assert(profileOpened===1 && !document.querySelector('.profile-menu'), 'View profile opens profile and closes popup');
  trigger.click(); await tick();
  document.querySelector<HTMLButtonElement>('.pm-signout')!.click();
  assert(signedOut===1, 'Sign out keeps its original action');
  document.documentElement.dataset.theme='light'; await tick();
  document.body.dataset.result='passed';
  document.getElementById('result')!.textContent='PASS: compact profile menu, responsive layout, qualification keyboard dismissal, profile actions and sign out in both themes';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=String(error.stack||error);});
