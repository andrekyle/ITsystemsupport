import { instrument, instrumentAnswerKey } from './assessment8968';

const escape = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
type Values = Record<string, string | boolean>;

/** Embed every original page; answers remain real editable HTML form fields. */
export function buildAssessment8968Html(svgs: string[], values: Values = {}, canAssess = false, fontCss = instrument.fontCss): string {
  if (svgs.length !== instrument.pages.length) throw Error('All 20 source pages are required.');
  const field = (id: string, label: string, style = '', readonly = false) => `<textarea aria-label="${escape(label)}" data-answer="${escape(id)}" ${readonly ? 'readonly' : ''} style="${style}">${escape(values[instrumentAnswerKey(id)])}</textarea>`;
  const pages = instrument.pages.map((page, index) => `<section class="page-group"><h2>Page ${page.number} of 20</h2><div class="paper-scroll"><div class="paper" style="width:${page.width}px;height:${page.height}px"><img alt="Original assessment instrument page ${page.number}" src="data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgs[index])}"><div class="source-html">${page.html}</div>${instrument.fields.filter(f => f.page === page.number).map(f => field(f.id, f.label, `position:absolute;left:${f.x}px;top:${f.y}px;width:${f.width}px;height:${f.height}px`, f.role === 'assessor' && !canAssess)).join('')}</div></div><aside>${instrument.questions.filter(q => q.page === page.number).map(q => `<h3>${escape(q.label)} · ${q.marks} marks</h3>${q.id === 'a-q1' ? '<p>Complete the three Motivation cells on the original page.</p>' : `<label>Your answer${field(q.id, q.label + ' answer')}</label>`}${q.requiresContext ? `<label>Speech or advertisement transcript${field(q.id + '-context', q.label + ' transcript')}</label>` : ''}`).join('')}${[7, 10, 15].includes(page.number) ? `<label>Practical task preparation and evidence notes${field(`p${page.number}-practical-notes`, 'Practical evidence notes')}</label>` : ''}</aside></section>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>67465 — 8968 Assessment Instrument</title><style>${fontCss}.source-html{position:absolute;inset:0}.source-html p{position:absolute;margin:0;padding:0;white-space:pre;font-weight:normal}.source-html table,.source-html td,.source-html tr,.source-html tbody{border:0;margin:0;padding:0;background:transparent}body{margin:0;background:#eef1f5;color:#17212f;font:15px/1.5 Arial,sans-serif}header,main{max-width:900px;margin:auto;padding:20px}header{position:sticky;top:0;background:white;z-index:2;border-bottom:1px solid #ddd}h1{font-size:22px;margin:0}button{padding:10px 18px;border:1px solid #abb8c6;border-radius:8px;background:white;cursor:pointer}.page-group{margin-bottom:32px}.paper-scroll{overflow:auto}.paper{position:relative;background:white;margin:auto}.paper img{width:100%;height:100%;display:block}.paper textarea{box-sizing:border-box;resize:none;padding:3px;border:1px solid transparent;border-radius:0;background:transparent;font:12px/1.35 Arial;color:black}.paper textarea:not([readonly]):hover,.paper textarea:focus{outline:1px solid #0078d4;background:#fff}aside{padding:16px;background:white}aside:empty{display:none}label{display:block;margin:12px 0}aside textarea{display:block;box-sizing:border-box;width:100%;min-height:140px;padding:10px;font:15px/1.5 Arial;border:1px solid #aaa;border-radius:6px}@media print{header{position:static}.paper-scroll{overflow:visible}.page-group{break-before:page}.paper{break-inside:avoid}button{display:none}textarea{overflow:visible}}</style></head><body><header><h1>Assessment Instrument · 8968</h1><p>Qualification 67465 only. Original 20-page structure preserved. Save a copy to keep edits. AI checking is available in the signed-in app; practical observation requires an assessor.</p><button id="save">Save editable HTML</button></header><main>${pages}</main><script>document.getElementById('save').addEventListener('click',function(){document.querySelectorAll('textarea').forEach(function(t){t.textContent=t.value;});var u=URL.createObjectURL(new Blob(['<!doctype html>'+document.documentElement.outerHTML],{type:'text/html;charset=utf-8'}));var a=document.createElement('a');a.href=u;a.download='67465-8968-assessment.html';a.click();setTimeout(function(){URL.revokeObjectURL(u)},1000);});</script></body></html>`;
}

export async function downloadAssessment8968(values: Values, canAssess: boolean) {
  const svgs = await Promise.all(instrument.pages.map(async page => {
    const response = await fetch(page.src);
    if (!response.ok) throw Error(`Page ${page.number} could not be downloaded. Please retry.`);
    return response.text();
  }));
  let fontCss = instrument.fontCss;
  for (const match of [...fontCss.matchAll(/url\("([^"]+)"\)/g)]) {
    const response = await fetch(match[1]);
    if (!response.ok) throw Error('The original document fonts could not be downloaded. Please retry.');
    const blob = await response.blob();
    const data = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(Error('Font download failed.')); reader.readAsDataURL(blob); });
    fontCss = fontCss.replace(match[1], data);
  }
  const url = URL.createObjectURL(new Blob([buildAssessment8968Html(svgs, values, canAssess, fontCss)], { type: 'text/html;charset=utf-8' }));
  const link = document.createElement('a'); link.href = url; link.download = '67465-8968-assessment.html'; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
