import {createRoot} from 'react-dom/client';
import {AttendancePage} from '../src/pages/Attendance';
import {DateTimePicker} from '../src/components/DateTimePicker';
import {activeCourse, saveCourse} from '../src/data/courses';
import type {Profile} from '../src/types';
import '../src/styles.css';
import '../src/design-system.css';

const state = globalThis as any;
const tick = () => new Promise(resolve=>setTimeout(resolve,80));
function assert(value:unknown,message:string):asserts value {if(!value)throw new Error(message);}
async function waitFor(check:()=>boolean) {for(let i=0;i<100;i++){if(check())return;await tick();}throw new Error('Timed out: '+check);}
const fixed = new Date('2026-12-16T12:00:00+02:00').getTime();
globalThis.Date = new Proxy(Date,{construct(target,args){return Reflect.construct(target,args.length?args:[fixed]);},get(target,key){return key==='now'?()=>fixed:Reflect.get(target,key);}});
const day='2026-12-16', key=`itss.attendance.${day}`;
const learner:Profile={id:'register-learner',name:'Test Learner',role:'Learner',cohortId:'A',createdAt:day};
const row={name:'Test',surname:'Learner',idNumber:'123',race:'',gender:'',arrival:'09:00',signature:'Test Learner',signatureImage:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="220" height="24"><path d="M1 20 Q40 1 90 20 T210 5" stroke="black" fill="none"/></svg>')};
const root=createRoot(document.getElementById('fixture')!);
function seed() {
  localStorage.setItem(key,JSON.stringify({header:{venue:'Keep venue'},rows:{[learner.id]:row},order:[learner.id]}));
  localStorage.setItem(`${key}.row.${learner.id}`,JSON.stringify(row));
  localStorage.removeItem(`itssDevice.attendanceMigrated.${day}`);
}
function button(label:string, scope:ParentNode=document) {
  const found=[...scope.querySelectorAll<HTMLButtonElement>('button')].find(button=>(button.getAttribute('aria-label')||button.textContent?.trim())===label);
  assert(found,`Button exists: ${label}`);return found;
}
async function render(role:Profile['role'],pause=false) {
  root.render(<div/>);await tick();seed();
  state.pauseAttendanceFlush=pause;state.releaseAttendanceRefresh=undefined;
  root.render(<AttendancePage profile={{id:'register-staff',name:'Staff',role,createdAt:day}} onUpdateProfile={()=>{}}/>);
  await tick();await tick();
}
async function test() {
  localStorage.setItem('itss.profiles',JSON.stringify([learner]));
  const course=activeCourse();saveCourse({...course,learnerIds:[learner.id]});
  const assignment=(role:string)=>({courseIds:[course.id],learnerIds:[learner.id],courseAssignments:{[course.id]:{learnerIds:[learner.id],cohortRoles:{A:[role]}}}});
  for(const role of ['Super User','Admin','Facilitator'] as const){
    localStorage.setItem('itss.staff-assignments.shared',JSON.stringify({'register-staff':assignment('Facilitator')}));
    await render(role,true);
    assert(state.releaseAttendanceRefresh,`${role}: a refresh is held in flight`);
    assert(button('Register date').textContent?.includes('16'), 'Register starts on today rather than the next training session');
    assert(document.querySelector('.att-sig-img'), 'The row has an uploaded signature image');
    button('Remove Test Learner from register').click();await tick();
    assert(document.querySelector('[role="dialog"]')?.textContent?.includes('Test Learner'),'Removal confirms the selected signed user');
    button('Cancel',document.querySelector('[role="dialog"]')!).click();await tick();
    assert(localStorage.getItem(`${key}.row.${learner.id}`),'Cancel preserves the entry');
    button('Remove Test Learner from register').click();await tick();
    button('Remove learner',document.querySelector('[role="dialog"]')!).click();
    await waitFor(()=>!document.querySelector('.att-clear'));
    assert(!localStorage.getItem(`${key}.row.${learner.id}`),`${role}: authoritative row is removed`);
    assert(!JSON.parse(localStorage.getItem(key)!).rows[learner.id],`${role}: aggregate row is removed`);
    assert(JSON.parse(localStorage.getItem(key)!).header.venue==='Keep venue','Removing a learner preserves register details');
    state.releaseAttendanceRefresh();await tick();await tick();
    assert(!document.querySelector('.att-clear'),`${role}: a stale refresh cannot restore the deleted entry`);
    button('Refresh register').click();await tick();await tick();
    assert(!document.querySelector('.att-clear'),`${role}: deletion survives another refresh`);
  }
  await render('Admin',true);
  button('Clear register').click();await tick();
  button('Clear register',document.querySelector('[role="dialog"]')!).click();
  await waitFor(()=>!document.querySelector('.att-clear'));
  state.releaseAttendanceRefresh();await tick();await tick();
  assert(!document.querySelector('.att-clear'),'A stale refresh cannot restore a cleared register');
  localStorage.setItem('itss.staff-assignments.shared','{}');
  await render('Facilitator');assert(!document.querySelector('.att-clear'),'Unassigned facilitators cannot delete entries');
  localStorage.setItem('itss.staff-assignments.shared',JSON.stringify({'register-staff':assignment('Assessor')}));
  await render('Assessor');assert(!document.querySelector('.att-clear'),'Assessment-only staff cannot delete register entries');
  await render('Learner');assert(!document.querySelector('.att-clear'),'Learners cannot delete register entries');
  for (const ignored of [false,true]) {
    const cloud = new Map<string,string>([
      [key,JSON.stringify({header:{},rows:{[learner.id]:row},order:[learner.id]})],
      [`${key}.row.${learner.id}`,JSON.stringify(row)],
    ]);
    state.setAttendanceCloud(cloud,ignored);
    await render('Admin');
    await waitFor(()=>!button('Refresh register').disabled);
    button('Remove Test Learner from register').click();await tick();
    button('Remove learner',document.querySelector('[role="dialog"]')!).click();
    await waitFor(()=>document.body.textContent!.includes(ignored?'has not been confirmed in the cloud':'Learner removed from this register.'));
    assert(cloud.has(`${key}.row.${learner.id}`)===ignored,'Cloud verification distinguishes removal from a silently refused deletion');
    if (!ignored) {
      button('Refresh register').click();await tick();await tick();
      assert(!document.querySelector('.att-clear'),'The uploaded signature stays removed after a cloud refresh');
    } else {
      assert(document.body.textContent?.includes('The cloud register still contains this signed user'),'A blocked cloud deletion displays its actual failure');
    }
    root.render(<div/>);await tick();state.setAttendanceCloud(null);
  }
  // Saved dates include actual typed or drawn signatures, including row-only
  // and cloud-only records; blank/header-only registers are excluded.
  const aggregate = (signedRow:typeof row|null) => JSON.stringify({header:{venue:'Test'},rows:signedRow?{[learner.id]:signedRow}:{},order:signedRow?[learner.id]:[]});
  localStorage.setItem('itss.attendance.2027-01-18',aggregate(null));
  localStorage.setItem('itss.attendance.2027-01-15',aggregate({...row,signature:' ',signatureImage:''}));
  localStorage.setItem('itss.attendance.2026-12-11',aggregate({...row,signatureImage:''}));
  localStorage.setItem('itss.attendance.2026-12-04',aggregate({...row,signature:''}));
  localStorage.setItem(`itss.attendance.2026-11-27.row.${learner.id}`,JSON.stringify(row));
  state.setAttendanceCloud(new Map([
    ['itss.attendance.2026-11-20',aggregate(row)],
    ['itss.attendance.2027-01-11',aggregate(null)],
  ]));
  await render('Admin');
  await waitFor(()=>!!document.querySelector('#att-saved-register'));
  button('Open a saved register').click();await tick();
  const savedLabels=()=>[...document.querySelectorAll('[role="option"]')].map(option=>option.textContent?.trim()).join('|');
  await waitFor(()=>savedLabels().includes('20 November 2026'));
  assert(!savedLabels().includes('January 2027'),'Empty and unsigned local/cloud dates are excluded');
  for(const expected of ['16 December 2026','11 December 2026','4 December 2026','27 November 2026','20 November 2026']) {
    assert(savedLabels().includes(expected),`Signed date is listed: ${expected}`);
  }
  button('Open a saved register').click();await tick();
  button('Clear register').click();await tick();
  button('Clear register',document.querySelector('[role="dialog"]')!).click();
  await waitFor(()=>!button('Clear register').disabled);
  button('Open a saved register').click();await tick();
  await waitFor(()=>!savedLabels().includes('16 December 2026'));
  assert(savedLabels().includes('11 December 2026'),'Clearing the current date preserves other signed dates');
  root.render(<div/>);await tick();state.setAttendanceCloud(null);
  let changed='';
  root.render(<DateTimePicker value="1999-01-02" withTime={false} ariaLabel="Test date" onChange={value=>{changed=value;}}/>);await tick();
  button('Test date').click();await tick();
  assert(document.querySelector('.dtp-month')?.textContent?.includes('December 2026'),'Date picker opens on the current month even for an old saved value');
  assert(!changed,'Opening the calendar preserves the saved date');
  button('Previous month').click();await tick();
  assert(document.querySelector('.dtp-month')?.textContent?.includes('November'),'Users can navigate to past dates');
  button('Test date').click();await tick();button('Test date').click();await tick();
  assert(document.querySelector('.dtp-month')?.textContent?.includes('December 2026'),'Reopening resets the calendar to today');
  button('Today').click();await tick();assert(changed===day,'Today selects the current local date');
  document.body.dataset.result='passed';document.getElementById('result')!.textContent='PASS: Admin, Super User and assigned facilitator deletion; cancellation; stale refresh protection; other roles restricted; signed-date list excludes empty registers and updates after clearing; register and date picker start on today.';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=String(error);});
