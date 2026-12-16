from pathlib import Path
import shutil
p=Path('sites/four-journeys/dist')
for role in ['facilitator','learner','client','assessment']:
    shutil.copyfile(Path('deliverables/journey-images')/(role+'.png'),p/'assets'/('story-'+role+'.png'))
h=(p/'index.html').read_text(encoding='utf-8')
h=h.replace('<a href="#assessment">Assessment flow</a>','<a href="#gallery">Screen gallery</a><a href="#assessment">Assessment flow</a>')
cards=''
roles=[('facilitator','Facilitator','Guide every learner.','Plan delivery|Support learning|Check evidence|Hand to assessor'),('learner','Learner','Build confidence. Build evidence.','Open programme|Learn & practise|Complete work|Act on feedback'),('client','Client portal','See the programme clearly.','Open portal|View cohort|Explore progress|Follow up'),('assessment','Assessment','A clear quality pathway.','Facilitator prepares|Assessor reviews|Moderator confirms')]
for key,title,tagline,steps in roles:
    nodes=''.join(f'<li><span>{i+1}</span>{label}</li>' for i,label in enumerate(steps.split('|')))
    cards+=f'<article class="story-card {key}"><img src="assets/story-{key}.png" alt="Illustration of the {title.lower()} experience" loading="lazy" width="1672" height="941"><div class="story-copy"><p class="eyebrow">{title}</p><h3>{tagline}</h3><ol class="journey-map" aria-label="{title} flow">{nodes}</ol><button type="button" data-open-journey="{key}">Explore {title.lower()}</button></div></article>'
section='<section class="story-section section" id="overview"><div class="section-heading"><div><p class="eyebrow">FOUR PERSPECTIVES. ONE CONNECTED EXPERIENCE.</p><h2>The journey at a glance.</h2></div><p>From the first learning activity to the final internal review, everyone has a clear next step.</p></div><div class="story-grid">'+cards+'</div><p class="source-note">Illustrative journey imagery. Explore the actual application screens below.</p></section>'
h=h.replace('<section id="journeys"',section+'<section id="journeys"')
gallery='<section id="gallery" class="section gallery-section"><div class="section-heading"><div><p class="eyebrow">INSIDE THE PLATFORM</p><h2>See the experience.</h2></div><p>Eight actual app screens. Browse by journey, then open a screen to explore the details.</p></div><div class="gallery-filters" role="group" aria-label="Filter screenshots"><button data-filter="all" aria-pressed="true">All screens</button><button data-filter="facilitator" aria-pressed="false">Facilitator</button><button data-filter="learner" aria-pressed="false">Learner</button><button data-filter="client" aria-pressed="false">Client portal</button><button data-filter="assessment" aria-pressed="false">Assessment</button></div><div class="gallery-grid" id="screen-gallery"></div><p class="source-note">Actual application screens with fictional demonstration records. Select any image to enlarge it.</p></section>'
h=h.replace('<section id="assessment"',gallery+'<section id="assessment"')
h=h.replace('<div class="hero-copy">','<div class="hero-copy"><div class="hero-pills"><span>Facilitator</span><span>Learner</span><span>Client</span><span>Assessment</span></div>')
(p/'index.html').write_text(h,encoding='utf-8')
js=(p/'app.js').read_text(encoding='utf-8')
js=js.replace("const data=journeys[journey],item=data.steps[step];","const data=journeys[journey],item=data.steps[step];\n $('journey-panel').dataset.role=journey;")
js+='''
document.querySelectorAll('[data-open-journey]').forEach(button=>button.onclick=()=>{
 journey=button.dataset.openJourney;step=0;render();$('journeys').scrollIntoView({behavior:'smooth'});$('tab-'+journey).focus({preventScroll:true});
});
const galleryScreens=[
 ['facilitator','facilitator','Delivery dashboard','Your starting point for programme delivery'],
 ['facilitator','facilitator-tracker','Programme tracker','Follow learners and prepare the handover'],
 ['learner','learner','Learning programme','A clear view of modules and unit standards'],
 ['learner','learner-unit','Learning workspace','Resources and activities in one place'],
 ['client','client','Client dashboard','The published programme picture'],
 ['client','client-ai','Programme assistant','Explore questions and report topics'],
 ['assessment','assessor','Assessor queue','Review evidence and record decisions'],
 ['assessment','moderator','Moderator queue','Review assessment decisions']
];
function renderGallery(filter='all'){
 $('screen-gallery').replaceChildren(...galleryScreens.filter(s=>filter==='all'||s[0]===filter).map(([role,file,title,description])=>{
 const button=document.createElement('button');button.type='button';button.className='gallery-card '+role;
 const picture=document.createElement('img');picture.src='assets/'+file+'.png';picture.alt=title+' with demonstration records';picture.width=1440;picture.height=1000;picture.loading='lazy';
 const copy=document.createElement('span');copy.className='gallery-copy';
 const label=document.createElement('small');label.textContent=role==='client'?'Client portal':role;
 const heading=document.createElement('strong');heading.textContent=title;
 const caption=document.createElement('span');caption.textContent=description;
 copy.append(label,heading,caption);button.append(picture,copy);
 button.onclick=()=>{$('large-screen').src=picture.src;$('large-screen').alt=picture.alt;$('lightbox-title').textContent=title;$('lightbox').showModal();};return button;
 }));
 document.querySelectorAll('[data-filter]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.filter===filter)));
}
document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>renderGallery(b.dataset.filter));
renderGallery();
'''
(p/'app.js').write_text(js,encoding='utf-8')
