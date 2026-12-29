import { createRoot } from 'react-dom/client';
import { CompanyAdminDashboard } from '../src/components/CompanyAdminDashboard';
import { Sidebar } from '../src/components/Sidebar';
import type { LearnerRow } from '../src/pages/Analytics';
import type { Profile, Route } from '../src/types';
import '../src/styles.css';
import '../src/pages/dashboard-appearance.css';
import '../src/design-system.css';
import '../src/pages/dashboard-cockpit.css';

const tick = () => new Promise(resolve => setTimeout(resolve,40));
function assert(value: unknown, message: string) { if (!value) throw new Error(message); }
async function test() {
  localStorage.clear();
  document.documentElement.dataset.theme='light';
  const root=createRoot(document.getElementById('fixture')!);
  const admin: Profile={id:'admin',name:'Office administrator',role:'Admin',staffRoles:[],createdAt:'2026-12-28'};
  const users: Profile[]=[admin,...['A','B','Outside qualification'].map((cohortId,i)=>({id:`learner-${i}`,name:`Learner ${i}`,role:'Learner' as const,cohortId,createdAt:'2026-12-28'}))];
  const learners=[{profile:users[1],completion:.5,attendanceRate:.8,atRisk:true},{profile:users[2],completion:1,attendanceRate:null,atRisk:false}] as LearnerRow[];
  users[1].lastLogin='2026-12-29T08:00:00Z';
  users[1].avatar='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28"><rect width="28" height="28" fill="blue"/></svg>');
  let route: Route|undefined; let refreshed=false;
  const props={users,learners,loading:false,error:false,updated:new Date(),onRefresh:()=>{refreshed=true;},navigate:(value:Route)=>{route=value;}};
  root.render(<CompanyAdminDashboard {...props}/>); await tick();
  assert(document.querySelector('.cockpit-completion strong')?.textContent==='75%','Dashboard calculates selected qualification progress');
  assert(document.querySelector('.cockpit-metric:nth-child(3) > strong')?.textContent==='3','Dashboard counts company learners');
  assert(document.querySelector('.cockpit-metrics')?.textContent?.includes('Company cohorts3'),'Dashboard counts company cohorts');
  const activityPhoto=document.querySelector<HTMLImageElement>('.cockpit-avatar img')!;
  assert(activityPhoto?.getAttribute('src')===users[1].avatar,'Recent activity uses the saved profile image');
  await activityPhoto.decode();
  assert(document.querySelector('.cockpit-updates article')!.getBoundingClientRect().height<65,'Activity rows stay compact');
  const rows=document.querySelectorAll('tbody tr');
  assert(rows.length===3,'Cohorts outside the current qualification stay visible');
  assert(rows[2].textContent?.includes('Not recorded'),'Missing attendance is not fabricated');
  const dashboard=document.querySelector<HTMLElement>('.company-admin-dashboard')!;
  assert(dashboard.scrollWidth<=dashboard.clientWidth+1,'Dashboard fits the viewport; the table scrolls inside its own container');
  const cockpit=document.querySelector<HTMLElement>('.portal-cockpit')!;
  assert(cockpit.getBoundingClientRect().width<=dashboard.clientWidth,'Compact workspace stays within the dashboard');
  if(innerWidth>=1100) {
    assert(Math.abs(document.querySelector('.cockpit-updates')!.getBoundingClientRect().top-document.querySelector('.cockpit-chart')!.getBoundingClientRect().top)<5,'Activity panel sits beside the workspace on desktop');
    assert(document.querySelectorAll('.cockpit-metric').length===4,'All company metrics are visible');
  }
  const orb=document.querySelector<HTMLElement>('.company-admin-tool-orb')!;
  assert(getComputedStyle(orb).width==='24px' && getComputedStyle(orb).backgroundImage==='none','Dashboard tools use compact flat icons');
  document.documentElement.dataset.theme='dark'; await tick();
  assert(getComputedStyle(dashboard).colorScheme==='dark','Dashboard follows the selected dark theme');
  document.documentElement.dataset.theme='light';
  const find=(text:string)=>[...document.querySelectorAll<HTMLButtonElement>('button')].find(node=>node.textContent?.includes(text));
  find('Users and cohorts')!.click(); assert(route?.page==='students','Management tool opens users');
  find('Refresh data')!.click(); assert(refreshed,'Refresh requests new data');
  root.render(<CompanyAdminDashboard {...props} error/>); await tick();
  assert(document.querySelector('[role=alert]')?.textContent?.includes('totals may be incomplete'),'Unavailable cloud data is disclosed');
  for (const kind of ['learner-dashboard','admin-overview']) {
    root.render(<div className={`dashboard-surface ${kind}`}><div className="dashboard-workspace"><div className="dashboard-stats admin-tiles">{[1,2].map(id=><div key={id} className="stat-card admin-tile"><span className="dashboard-metric-icon">{id}</span><span className="lbl">Progress</span></div>)}</div></div></div>); await tick();
    const card=document.querySelector<HTMLElement>('.admin-tile:nth-child(2)')!;
    assert(getComputedStyle(card).backgroundImage==='none',`${kind} uses flat neutral panels`);
    assert(getComputedStyle(card.querySelector('.dashboard-metric-icon')!).width==='28px',`${kind} shares compact metric icons`);
  }
  root.render(<Sidebar collapsed={false} profile={admin} route={{page:'dashboard'}} navigate={value=>{route=value;}}/>); await tick();
  const sidebar=document.querySelector('nav')!;
  assert(sidebar.textContent?.includes('Users and cohorts'),'Company navigation includes management');
  for(const unwanted of ['My course','Portfolio of evidence','Appendix C','Qualification packs','Moderation queue']) assert(!sidebar.textContent?.toLowerCase().includes(unwanted.toLowerCase()),`Company navigation hides ${unwanted}`);
  assert(sidebar.textContent?.includes('Company Administrator'),'Account badge identifies the assigned role');
  const deliveryAdmin: Profile = {...admin, adminProfile:'delivery'};
  root.render(<Sidebar collapsed={false} profile={deliveryAdmin} route={{page:'dashboard'}} navigate={()=>{}}/>); await tick();
  assert(document.querySelector('nav .badge')?.textContent === 'Admin','Business profile badge says Admin');
  assert(document.querySelector('nav')?.textContent?.includes('Users and cohorts'),'Business Admin can manage users and cohorts');
  assert(!document.querySelector('nav')?.textContent?.includes('Company Administrator'),'Business Admin is separate from Company Administrator');
  root.render(<CompanyAdminDashboard {...props} deliveryAdmin/>); await tick();
  assert(document.querySelector('.cockpit-page-heading')?.textContent?.includes('Delivery · Admin'),'Business dashboard is a delivery workspace');
  assert(document.getElementById('company-admin-tools-heading')?.textContent==='Delivery tools','Business Admin has descriptive delivery tools');
  root.render(<Sidebar collapsed={false} profile={{...admin,staffRoles:['Facilitator']}} route={{page:'dashboard'}} navigate={()=>{}}/>); await tick();
  assert(document.querySelector('nav')?.textContent?.toLowerCase().includes('my course'),'Existing delivery admin navigation is retained');
  root.render(<CompanyAdminDashboard {...props}/>); await tick();
  document.body.dataset.result='passed'; document.getElementById('result')!.textContent='PASS: company dashboard metrics, all cohorts, missing data, tool navigation, mobile layout and focused role navigation';
}
test().catch(error=>{document.body.dataset.result='failed';document.getElementById('result')!.textContent=String(error.stack||error);});
