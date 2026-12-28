import { build } from 'esbuild';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { runBrowserTest } from './browser-test-runner.mjs';
const dir = mkdtempSync(join(tmpdir(),'all-cohort-access-'));
const source = readFileSync('src/pages/People.tsx','utf8');
// Exercise the actual account form without loading the complete learner directory.
const component = source.slice(source.indexOf('function AdminPanel({'),source.indexOf('/* ---------- summary table (staff)'));
await build({stdin:{resolveDir:resolve('.'),loader:'tsx',contents:`
 import {useEffect,useState} from 'react';
 import {createRoot} from 'react-dom/client';
 import {Icon} from './src/icons';
 import {Select} from './src/components/Select';
 import {BusyLabel,useBusyAction} from './src/components/BusyAction';
 import {availableStaffRoles,DELIVERY_ROLES,isAdminRole} from './src/types';
 import {ASSIGNMENTS_KEY,assignmentFor,readAssignments,saveStaffAssignment,useAssignments} from './src/lib/assignments';
 const cloudEnabled=false;
 const logAudit=()=>{};
 const flushKey=async()=>{};
 const hashPassword=async()=>'';
 ${component}
 const assert=(ok,message)=>{if(!ok)throw Error(message)};
 const tick=()=>new Promise(r=>setTimeout(r,100));
 const root=createRoot(document.getElementById('fixture'));
 const viewer={id:'admin',name:'Admin',role:'Super User'};
 const student={id:'staff',cloudUserId:'staff-auth',name:'Staff',role:'Facilitator',staffRoles:['Facilitator']};
 const assignment={courseIds:['itss'],learnerIds:[],courseAssignments:{itss:{learnerIds:[],cohortRoles:{}}}};
 let fail=false;
 const render=()=>root.render(<AdminPanel student={student} viewer={viewer} onPatch={async()=>!fail} onDelete={()=>{}} onLogin={async()=>true}/>);
 const toggle=()=>document.querySelector('#ad-all-cohorts');
 async function save(){document.querySelector('button[form="admin-account-details"]').click();await tick();await tick();}
 async function test(){
  localStorage.clear();saveStaffAssignment(viewer,student,assignment);render();await tick();
  assert(toggle()?.getAttribute('role')==='switch','Accessible cohort access switch');
  assert(!toggle().checked,'Default is assigned cohorts');toggle().click();await tick();await save();
  assert(readAssignments()['staff-auth'].allCohorts===true,'Grant saved to linked account');
  assert(document.querySelector('[role=status]').textContent.includes('saved'),'Save feedback');
  root.render(null);await tick();render();await tick();assert(toggle().checked,'Grant survives remount');
  toggle().click();await tick();document.querySelector('.account-settings-footer button[type=button]').click();await tick();
  assert(toggle().checked,'Cancel restores saved grant');
  fail=true;toggle().click();await tick();await save();assert(readAssignments()['staff-auth'].allCohorts===true,'Failed profile save leaves permissions unchanged');
  fail=false;await save();assert(readAssignments()['staff-auth'].allCohorts===false,'Revocation saved');
  assert(document.documentElement.scrollWidth<=innerWidth,'Account settings fit viewport');
  document.body.dataset.result='passed';document.getElementById('result').textContent='PASS: all-cohort switch, linked-account save, feedback, reload, cancel, failed-save recovery, revocation and responsive layout.';
 }
 test().catch(e=>{document.body.dataset.result='failed';document.getElementById('result').textContent=String(e.stack||e)});
`},bundle:true,jsx:'automatic',outfile:join(dir,'test.js'),define:{'import.meta.env':'{}'},loader:{'.svg':'dataurl'}});
writeFileSync(join(dir,'app.css'),['src/styles.css','src/pages/users-directory.css'].map(path=>readFileSync(path,'utf8')).join('\n'));
writeFileSync(join(dir,'index.html'),'<!doctype html><html data-theme="light"><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="app.css"><link rel="stylesheet" href="test.css"></head><body><div id="fixture"></div><pre id="result"></pre><script src="test.js"></script></body></html>');
await runBrowserTest(dir,{width:1400,height:1000});
await runBrowserTest(dir,{width:390,height:844});
