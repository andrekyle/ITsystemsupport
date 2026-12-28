import { createRoot } from 'react-dom/client';
import { CompanyAdminDashboard } from '../src/components/CompanyAdminDashboard';
import { Sidebar } from '../src/components/Sidebar';
import type { LearnerRow } from '../src/pages/Analytics';
import type { Profile, Route } from '../src/types';
import '../src/styles.css';
import '../src/pages/dashboard-appearance.css';
import '../src/design-system.css';
import '../src/pages/dashboard-floating.css';

const tick = () => new Promise(resolve => setTimeout(resolve,40));
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
async function test() {
  localStorage.clear();
  document.documentElement.dataset.theme='light';
  const root=createRoot(document.getElementById('fixture')!);
  const admin: Profile={id:'admin',name:'Office administrator',role:'Admin',staffRoles:[],createdAt:'2026-12-28'};
  const users: Profile[]=[admin,...['A','B','Outside qualification'].map((cohortId,i)=>({id:`learner-${i}`,name:`Learner ${i}`,role:'Learner' as const,cohortId,createdAt:'2026-12-28'}))];
  const learners=[{profile:users[1],completion:.5,attendanceRate:.8,atRisk:true},{profile:users[2],completion:1,attendanceRate:null,atRisk:false}] as LearnerRow[];
  let route: Route|undefined; let refreshed=false;
  const props={users,learners,loading:false,error:false,updated:new Date(),onRefresh:()=>{refreshed=true;},navigate:(value:Route)=>{route=value;}};
  root.render(<CompanyAdminDashboard {...props}/>); await tick();
  const metrics=[...document.querySelectorAll('.company-admin-metrics strong')].map(node=>node.textContent);
  assert(JSON.stringify(metrics)===JSON.stringify(['3','3','75%','1']),'Dashboard counts company cohorts and calculates selected qualification progress');
  const rows=document.querySelectorAll('tbody tr');
  assert(rows.length===3,'Cohorts outside the current qualification stay visible');
  assert(rows[2].textContent?.includes('Not recorded'),'Missing attendance is not fabricated');
  const dashboard=document.querySelector<HTMLElement>('.company-admin-dashboard')!;
  assert(dashboard.scrollWidth<=dashboard.clientWidth+1,'Dashboard fits the viewport; the table scrolls inside its own container');
  const orb=document.querySelector<HTMLElement>('.company-admin-tool-orb')!;
  assert(getComputedStyle(orb).width==='64px' && getComputedStyle(orb).backgroundImage.includes('gradient'),'Dashboard tools use the reference-inspired circular gradient icons');
  document.documentElement.dataset.theme='dark'; await tick();
  assert(getComputedStyle(dashboard).getPropertyValue('--float-paper').trim()==='#252b36','Dashboard surfaces adapt to dark mode');
  document.documentElement.dataset.theme='light';
  const find=(text:string)=>[...document.querySelectorAll<HTMLButtonElement>('button')].find(node=>node.textContent?.includes(text));
  find('Users and cohorts')!.click(); assert(route?.page==='students','Management tool opens users');
  find('Refresh data')!.click(); assert(refreshed,'Refresh requests new data');
  root.render(<CompanyAdminDashboard {...props} error/>); await tick();
  assert(document.querySelector('[role=alert]')?.textContent?.includes('totals may be incomplete'),'Unavailable cloud data is disclosed');
  for (const kind of ['learner-dashboard','admin-overview']) {
    root.render(<div className={`dashboard-surface ${kind}`}><div className="dashboard-workspace"><div className="dashboard-stats admin-tiles">{[1,2].map(id=><div key={id} className="stat-card admin-tile"><span className="dashboard-metric-icon">{id}</span><span className="lbl">Progress</span></div>)}</div></div></div>); await tick();
    const card=document.querySelector<HTMLElement>('.admin-tile:nth-child(2)')!;
    assert(getComputedStyle(card).backgroundColor==='rgb(255, 255, 255)',`${kind} uses white cards, including the previously highlighted card`);
    assert(getComputedStyle(card.querySelector('.dashboard-metric-icon')!).width==='64px',`${kind} shares the floating circular icon styling`);
  }
  root.render(<Sidebar collapsed={false} profile={admin} route={{page:'dashboard'}} navigate={value=>{route=value;}}/>); await tick();
  const sidebar=document.querySelector('nav')!;
  assert(sidebar.textContent?.includes('Users and cohorts'),'Company navigation includes management');
  for(const unwanted of ['My course','Portfolio of evidence','Appendix C','Qualification packs','Moderation queue']) assert(!sidebar.textContent?.toLowerCase().includes(unwanted.toLowerCase()),`Company navigation hides ${unwanted}`);
  assert(sidebar.textContent?.includes('Company Administrator'),'Account badge identifies the assigned role');
  root.render(<Sidebar collapsed={false} profile={{...admin,staffRoles:['Facilitator']}} route={{page:'dashboard'}} navigate={()=>{}}/>); await tick();
  assert(document.querySelector('nav')?.textContent?.toLowerCase().includes('my course'),'Existing delivery admin navigation is retained');
  root.render(<CompanyAdminDashboard {...props}/>); await tick();
  document.body.dataset.result='passed'; document.getElementById('result')!.textContent='PASS: company dashboard metrics, all cohorts, missing data, tool navigation, mobile layout and focused role navigation';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=String(error.stack||error);});
