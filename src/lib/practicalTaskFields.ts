import type { FormBox, FormDefinition, FormField } from "./formSchema";
import { analysePage } from "./pageAnalysis";

const pending = new WeakMap<FormDefinition, Promise<FormDefinition>>();
const overlaps = (a: FormBox, b: FormBox) => {
  const area = Math.max(0, Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x))
    * Math.max(0, Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y));
  return area > Math.min(a.w*a.h,b.w*b.h)*0.65;
};

/** Complete missing empty table cells without renaming any saved answer fields. */
export function completePracticalTaskFields(source: FormDefinition): Promise<FormDefinition> {
  const existing = pending.get(source);
  if (existing) return existing;
  const request = (async () => {
    const sections = source.sections.map(section => ({...section, fields: [...section.fields]}));
    for (const [index, page] of source.pages.entries()) {
      const image = new Image(); image.crossOrigin="anonymous"; image.src=page.src;
      await image.decode();
      const canvas=document.createElement("canvas");
      canvas.width=image.naturalWidth; canvas.height=image.naturalHeight;
      const context=canvas.getContext("2d",{willReadFrequently:true});
      if (!context) throw new Error("Could not read Practical Task answer cells.");
      context.drawImage(image,0,0);
      const pixels=context.getImageData(0,0,canvas.width,canvas.height);
      const analysis=analysePage({data:pixels.data,width:canvas.width,height:canvas.height,channels:4},[],index+1,true);
      canvas.width=0; canvas.height=0;
      let section=sections.find(item=>item.id===`page_${index+1}`);
      if (!section) { section={id:`page_${index+1}`,title:`Page ${index+1}`,description:"",fields:[],columns:4,widths:[],rows:[],banner:"",pageBreak:false}; sections.push(section); }
      const fields=sections.flatMap(item=>item.fields).filter(field=>field.placement?.page===index+1);
      for (const box of analysis.boxes) {
        if (box.kind!=="cell" || box.text || box.w>0.7 || box.h>0.25 || box.w<0.018 || box.h<0.012) continue;
        if (fields.some(field=>[field.placement?.box,...(field.placement?.options??[])].some(placed=>placed && overlaps(placed,box)))) continue;
        const field:FormField={id:`practical-cell-${index+1}-${Math.round(box.x*10000)}-${Math.round(box.y*10000)}`,
          label:`Page ${index+1}, answer cell ${section.fields.length+1}`,type:box.h>0.035?"textarea":"text",required:false,helpText:"",options:[],
          placement:{page:index+1,box:{x:box.x,y:box.y,w:box.w,h:box.h},options:[]}};
        section.fields.push(field); fields.push(field);
      }
    }
    return {...source,sections};
  })();
  pending.set(source,request);
  void request.catch(()=>pending.delete(source));
  return request;
}
