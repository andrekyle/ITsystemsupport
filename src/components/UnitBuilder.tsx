import { LoadingIndicator } from "./LoadingIndicator";
import "./assessment-upload-tile.css";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";
import type { LogbookSpec, PoeDoc, UnitContent, UnitStandard, WorkbookOutcome, WorkbookQuestion } from "../types";
import type { LessonEdits } from "../store";
import { buildUnitContent, validateUnitContent, lessonPlanFromSource, MAX_SOURCE_LENGTH, MAX_LESSON_PLAN_LENGTH, mergeUnitContentEnhancement } from "../lib/unitBuilder";
import { logbookFromSource, logbookStats, MAX_LOGBOOK_SOURCE_LENGTH } from "../lib/logbookBuilder";
import { useBuiltUnit, useDeletedBuiltUnit, saveBuiltUnit, deleteBuiltUnit, deleteBuiltUnitVersion, restoreDeletedBuiltUnit } from "../lib/useBuiltUnit";
import { unitHistory, unitVersionArchive, MAX_UNIT_HISTORY, readBuiltUnit, type BuiltUnitVersion, type UnitSourceDocuments } from "../lib/builtUnits";
import { importUnitSource } from "../lib/unitSourceImport";
import { importUnitPdf, importLearnerGuidePdf } from "../lib/unitPdfImport";
import { authenticatedApiFetch } from "../lib/authenticatedApiFetch";
import { importLearnerGuideHtml } from "../lib/learnerGuideHtmlImport";
import { importAssessmentGuidePdf } from "../lib/assessmentGuideImport";
import { parseAssessmentWorkbook } from "../lib/assessmentWorkbook";
import { storeUnitReplicaPages } from "../lib/forms";
import { makeUnitExports } from "../lib/unitExports";
import { createAiPresentation, type AiPresentationSlide } from "../lib/aiPresentation";
import { plainSlideText } from "../lib/slideRichText";
import { deleteFile, downloadDoc, getFileBlob, getFileUrl, uploadFile } from "../lib/files";
import { supabase } from "../lib/supabase";
import { loadContentModel, loadPresentationModel, recordTokenUsage } from "../lib/tokens";
import { UnitContentEditor, contentSections } from "./UnitContentEditor";
import { Select } from "./Select";
import { SlideViewer } from "./SlideViewer";
import { PresentationEmptyState, PresentationPanel, PresentationSource } from "./PresentationPanel";
import { Icon } from "../icons";
import "./unit-builder.css";
import "./unit-builder-compact.css";
import "./assessment-guide-upload.css";
import { courseScopedUnit } from "../lib/courseScope";
import { cachedLessonEdits, flushLessonEdits, loadLessonEdits } from "../lib/lessonEditStore";
import { isStaleChunkError, recoverFromStaleChunk } from "../lib/chunkRecovery";
import { saveInlineDraft } from "../lib/inlineDraftStorage";
import { EditingTools, InlineEditingTools } from "./EditingSidebar";
import { ConfirmModal } from "./Modal";

async function readApiJson(response: Response, service: string): Promise<any> {
  const text = await response.text();
  try {
    return JSON.parse(text);
  } catch {
    if (!response.ok) throw new Error(`${service} is temporarily unavailable (HTTP ${response.status}). Please retry in a moment.`);
    throw new Error(`${service} returned an unreadable response. Please retry.`);
  }
}

async function logbookImageDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Upload PNG, JPEG or WebP logbook images.");
  if (file.size > 12 * 1024 * 1024) throw new Error("Choose logbook images under 12 MB each.");
  const bitmap = await createImageBitmap(file);
  try {
    const max = 1200;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not prepare that image for reading.");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72);
  } finally {
    bitmap.close();
  }
}

export function effectiveBuiltContent(content:UnitContent, edits:LessonEdits, retainDeleted = false):UnitContent {
  const next=structuredClone(content);
  next.lesson=next.lesson.map((s,si)=>({...s,heading:edits.headings?.[si]??s.heading,
    paragraphs:edits.sectionBody?.[si]?.paragraphs??s.paragraphs.map((p,pi)=>edits.paragraphs?.[`${si}:${pi}`]??p),
    bullets:edits.sectionBody?.[si]?.bullets??s.bullets?.map((p,pi)=>edits.bullets?.[`${si}:${pi}`]??p),
    slideQuiz:edits.generatedQuizzes?.[si]??s.slideQuiz,
    quizRetries:Object.prototype.hasOwnProperty.call(edits,"quizRetriesAll") ? (edits.quizRetriesAll ?? undefined) : edits.quizRetries && Object.prototype.hasOwnProperty.call(edits.quizRetries,si) ? (edits.quizRetries[si] ?? undefined) : s.quizRetries,
    cards:s.cards?.map((c,ci)=>({...c,title:edits.cards?.[`${si}:${ci}:t`]??c.title,text:edits.cards?.[`${si}:${ci}:d`]??c.text})),
    example:s.example?{...s.example,title:edits.examples?.[`${si}:0:t`]??s.example.title,lines:s.example.lines.map((line,i)=>edits.examples?.[`${si}:0:${i}`]??line)}:undefined,
    examples:s.examples?.map((ex,xi)=>({...ex,title:edits.examples?.[`${si}:${xi+1}:t`]??ex.title,lines:ex.lines.map((line,i)=>edits.examples?.[`${si}:${xi+1}:${i}`]??line)})),
    figures:s.figures?.map(f=>({...f,caption:edits.captions?.[f.id]??f.caption})),
    table:s.table?{headers:s.table.headers.map((h,ci)=>edits.tableCells?.[`${si}:h:${ci}`]??h),rows:s.table.rows.map((r,ri)=>r.map((v,ci)=>edits.tableCells?.[`${si}:${ri}:${ci}`]??v))}:undefined,
  }));
  next.lesson=next.lesson.map((s,si)=>edits.sectionBody?.[si]?.richHtml!==undefined?{...s,bullets:undefined,table:undefined,cards:undefined,example:undefined,examples:undefined}:s);
  if(!retainDeleted)next.lesson=next.lesson.filter((_,si)=>!edits.deletedSections?.includes(si));
  if(edits.lessonPlan) next.lessonPlan=structuredClone(edits.lessonPlan);
  if(edits.logbook) next.logbook=structuredClone(edits.logbook);
  return next;
}

function unitBuilderError(error: unknown, fallback: string): string {
  if (isStaleChunkError(error)) {
    return recoverFromStaleChunk(error)
      ? "The app was updated while it was open. Reloading the latest version…"
      : "The latest app version is not loaded yet. Refresh this page and try again.";
  }
  return error instanceof Error ? error.message : fallback;
}

type BuilderView="content"|"build"|"files"|"versions"|"delete";
const BUILDER_ART: Record<BuilderView, string> = {
  content: "/images/learning-activities/client-portals.svg",
  build: "/images/learning-activities/forms.svg",
  files: "/images/learning-activities/exports.svg",
  versions: "/images/learning-activities/training-calendar.svg",
  delete: "/images/learning-activities/attention.svg",
};
export function UnitBuilder({unit,content,edits,onSaved,inlineDraft,onCancelInline,profileId,inlineActionsTarget,open=true}:{unit:UnitStandard;content?:UnitContent;edits:LessonEdits;onSaved:()=>void;inlineDraft?:UnitContent;onCancelInline:()=>void;profileId:string;inlineActionsTarget?:HTMLElement|null;open?:boolean}) {
  const built=useBuiltUnit(unit.us);
  const deletedBackup=useDeletedBuiltUnit(unit.us);
  const [view,setView]=useState<BuilderView|null>(null);
  const [dirty,setDirty]=useState(false);
  const scrollRef=useRef<HTMLDivElement>(null);
  const [source,setSource]=useState(built?.source??"");
  const [generateLessons,setGenerateLessons]=useState(!built && !content?.lesson.length);
  const [ai,setAi]=useState(true);
  const [minutes,setMinutes]=useState(300);
  const [activityBlocks,setActivityBlocks]=useState<{heading:string;text:string}[]>([{heading:"",text:""}]);
  const [selfAssessmentContent,setSelfAssessmentContent]=useState("");
  const [logbookContent,setLogbookContent]=useState("");
  const [logbookImageName,setLogbookImageName]=useState("");
  const [quizContent,setQuizContent]=useState("");
  const [practicalTask,setPracticalTask]=useState<UnitContent["practicalTask"]>(content?.practicalTask);
  const [learnerWorkbook,setLearnerWorkbook]=useState<UnitContent["learnerWorkbook"]>(content?.learnerWorkbook);
  const [workbookTemplate,setWorkbookTemplate]=useState<UnitContent["workbook"]>(content?.learnerWorkbook?.workbookTemplateBuilt ? content?.workbook : undefined);
  const [learnerGuide,setLearnerGuide]=useState<UnitContent["learnerGuide"]>(content?.learnerGuide);
  const [practicalTaskFileName,setPracticalTaskFileName]=useState("");
  const [sourceDocumentFiles,setSourceDocumentFiles]=useState<Partial<Record<keyof UnitSourceDocuments,File>>>({});
  const [editableDocuments,setEditableDocuments]=useState<NonNullable<UnitContent["editableDocuments"]>>(content?.editableDocuments ?? []);
  const hasPdfDocuments=!!(learnerGuide?.replica||learnerWorkbook?.replica||practicalTask?.replica||editableDocuments.some(item=>item.document.replica)||Object.values(built?.files.sourceDocuments??{}).some(Boolean));
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [draft,setDraft]=useState<UnitContent|null>(null);
  const [newTabKind, setNewTabKind] = useState("customTabs");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [versionToDelete, setVersionToDelete] = useState<BuiltUnitVersion | null>(null);
  const [deleteName, setDeleteName] = useState("");
  const addTab = () => {
    if (!draft) return;
    setDirty(true);
    if (newTabKind === "customTabs") {
      setDraft({ ...draft, customTabs: [...(draft.customTabs ?? []), { id: `custom-${crypto.randomUUID()}`, title: "New tab", text: "Add your content here." }] });
      return;
    }
    const defaults = buildUnitContent(unit, "# New lesson\n\nAdd the learning objectives, teaching notes and practical examples for this unit. Explain each topic in detail and include instructions for the learners to follow.", { minutes: 300 });
    const key = newTabKind as keyof UnitContent;
    if (key === "practicalTask") {
      setDraft({ ...draft, practicalTask: draft.practicalTask ?? { title: "Practical Task", subtitle: unit.title, notice: "Complete each section and provide the required evidence.", sections: [{ id: "task-1", title: "Practical activity", items: [{ id: "response-1", text: "Describe and complete the practical activity.", responseLabel: "Learner response and evidence" }] }] } });
      return;
    }
    setDraft({ ...draft, [key]: draft[key] ?? defaults[key] ?? (key === "evaluation" ? { intro: "Evaluate this unit", questions: ["What did you learn?"] } : []) });
  };
  const downloadContent = () => {
    const value = draft ?? effectiveBuiltContent(content ?? { lesson: [], exercises: [], assignments: [], quiz: [] }, edits, true);
    const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: "application/json" }));
    const link = document.createElement("a"); link.href = url; link.download = `US-${unit.us}-editable-content.json`; link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const importSavedContent = async (file: File | undefined) => {
    if (!file) return;
    setError("");
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error("Choose a saved content file smaller than 20 MB.");
      const next = JSON.parse(await file.text()) as UnitContent;
      if (!next || ![next.lesson, next.exercises, next.assignments, next.quiz].every(Array.isArray)) throw new Error("Choose an editable content file downloaded from the unit editor.");
      validateUnitContent(next, false);
      setDraft(next); setDirty(true); setView("content");
      setMessage("Content uploaded for review. Save your changes to publish it to the unit tabs.");
    } catch (e) { setError(e instanceof Error ? e.message : "The content file could not be read."); }
  };
  const [warning,setWarning]=useState("");
  const [fileName,setFileName]=useState("");
  const [confirmBuild,setConfirmBuild]=useState(false);
  const [confirmRebuild,setConfirmRebuild]=useState(false);
  const versions=unitHistory(built);
  const versionLabel=(version:BuiltUnitVersion)=>new Date(version.createdAt).toLocaleString("en-ZA",{dateStyle:"medium",timeStyle:"short"});
  const versionHint=(version:BuiltUnitVersion)=>`${version.content.lesson.length} lesson${version.content.lesson.length===1?"":"s"} · ${version.aiUsed?"AI build":"built-in build"}`;
  const [busyProgress,setBusyProgress]=useState(0);
  const inlineSaveError=(error:unknown)=>{
    if(!isStaleChunkError(error))return error instanceof Error?error.message:"The inline changes could not be saved. Your current content is unchanged.";
    if(!inlineDraft||!saveInlineDraft(profileId,unit.us,inlineDraft))return "The app was updated, but this browser could not preserve the inline draft for a reload. Keep this page open and copy your changes before refreshing.";
    return recoverFromStaleChunk(error)
      ? "The app was updated. Your inline draft is preserved and the latest version is loading…"
      : "Your inline draft is preserved. Refresh this page, then save it again.";
  };
  const finishBusy=(after?:()=>void)=>{
    setBusyProgress(100);
    window.setTimeout(()=>{setBusy("");after?.();},450);
  };
  useEffect(()=>{
    if(built)setSource(built.source);
    setPracticalTask(content?.practicalTask);
    setLearnerWorkbook(content?.learnerWorkbook);
    setWorkbookTemplate(content?.learnerWorkbook?.workbookTemplateBuilt ? content?.workbook : undefined);
    setLearnerGuide(content?.learnerGuide);
    setEditableDocuments(content?.editableDocuments??[]);
  },[built?.revision,unit.us]);
  useEffect(()=>{
    if(!busy){setBusyProgress(0);return;}
    setBusyProgress(1);
    const timer=window.setInterval(()=>setBusyProgress(value=>{
      if(value>=99)return 99;
      if(value>=85)return value+1;
      return Math.min(99,value+Math.max(2,Math.ceil((100-value)/14)));
    }),140);
    return()=>window.clearInterval(timer);
  },[busy]);
  const doneBusy=(after?:()=>void)=>setBusyProgress(value=>{
    const remaining=Math.max(1,100-value);
    for(let step=1;step<=remaining;step++) window.setTimeout(()=>setBusyProgress(Math.min(100,value+step)),step*18);
    window.setTimeout(()=>finishBusy(after),remaining*18+120);
    return value;
  });

  const publish=async(next:UnitContent,sourceText:string,aiUsed:boolean,documentsOnly=false)=>{
    if(documentsOnly){
      // A document-only save must not fail because an unrelated, previously
      // saved lesson or quiz is incomplete. Validate just the new documents.
      const changedDocuments:UnitContent={lesson:[],exercises:[],assignments:[],quiz:[],
        learnerGuide:sourceDocumentFiles.learnerGuide?next.learnerGuide:undefined,
        learnerWorkbook:sourceDocumentFiles.learnerWorkbook?next.learnerWorkbook:undefined,
        practicalTask:sourceDocumentFiles.practicalTask?next.practicalTask:undefined,
        workbook:sourceDocumentFiles.learnerWorkbook?next.workbook:undefined};
      validateUnitContent(changedDocuments,false);
    }else validateUnitContent(next, !draft && !inlineDraft);
    next=structuredClone(next);
    setBusy("Saving original PDF pages and editable fields...");
    for(const document of [next.learnerGuide,next.learnerWorkbook,next.practicalTask,...(next.editableDocuments??[]).map(item=>item.document)]){
      if(document?.replica)document.replica.pages=await storeUnitReplicaPages(document.replica.pages);
    }
    setBusy("Creating PDF, PowerPoint and answer guide…");
    const exportContent={...next,lesson:next.lesson.filter((_,si)=>!edits.deletedSections?.includes(si))};
    const files=await makeUnitExports(unit,exportContent);
    setBusy("Saving the unit and course materials…");
    const prefix=`shared/unitbuilder/${courseScopedUnit(unit.us)}`;
    const [pdf,pptx,answers]=await Promise.all([uploadFile(prefix,files.pdf),uploadFile(prefix,files.pptx),uploadFile(prefix,files.answers)]);
    const revision=crypto.randomUUID();
    if(Object.keys(edits).length){
      // Keep rich text, quizzes, figures, videos, and layout edits attached
      // to the new revision. The old published revision remains untouched if
      // either save fails.
      const key=`itss.lessonedits.${courseScopedUnit(`${unit.us}.built-${revision}`)}`;
      await flushLessonEdits(key,edits);
    }
    const sourceDocuments={...(built?.files.sourceDocuments??{})};
    const sourceEntries=Object.entries(sourceDocumentFiles) as [keyof UnitSourceDocuments,File][];
    if(sourceEntries.length){
      setBusy("Uploading the original unit documentsâ€¦");
      const uploaded=await Promise.all(sourceEntries.map(async([kind,file])=>[kind,await uploadFile(`${prefix}/source-documents`,file)] as const));
      uploaded.forEach(([kind,document])=>{sourceDocuments[kind]=document;});
    }
    // Merge file metadata from the latest persisted revision as well. This is
    // important when two builder tabs are open: uploading one PDF must not
    // discard a source document or generated file saved by the other tab.
    const latestBuilt=readBuiltUnit(unit.us);
    const latestSourceDocuments={...(latestBuilt?.files.sourceDocuments??{}),...sourceDocuments};
    await saveBuiltUnit(unit.us,{revision,createdAt:new Date().toISOString(),source:sourceText,content:next,files:{pdf,pptx,answers,material:latestBuilt?.files.material??built?.files.material,materialEditable:latestBuilt?.files.materialEditable??built?.files.materialEditable,sourceDocuments:Object.keys(latestSourceDocuments).length?latestSourceDocuments:undefined},aiUsed,planSource:latestBuilt?.planSource??built?.planSource});
    setSourceDocumentFiles({});
    setSource(sourceText);setDraft(null);setDirty(false);setMessage("Unit saved. Uploaded PDFs keep their original layout, with editable fields. Tabs and download files are ready.");onSaved();
  };
  const readLogbookImages=async(files: FileList|null)=>{
    const selected=Array.from(files??[]).filter(file=>file.type.startsWith("image/"));
    if(!selected.length)return;
    if(selected.length>8){setError("Upload up to 8 logbook images at a time.");return;}
    setError("");setMessage("");setBusy(selected.length===1?"Reading logbook image�":"Reading logbook images�");
    try{
      const images=await Promise.all(selected.map(logbookImageDataUrl));
      const token=(await supabase?.auth.getSession())?.data.session?.access_token;
      const response=await fetch("/api/extract-logbook-image",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({images,model:loadContentModel()}),signal:AbortSignal.timeout(85_000)});
      const result=await readApiJson(response,"The logbook reading service");
      if(!response.ok)throw new Error(result.error??"The logbook image could not be read.");
      setLogbookContent(current=>[current.trim(),String(result.text??"").trim()].filter(Boolean).join("\n\n"));
      setLogbookImageName(selected.map(file=>file.name).join(", "));
      setMessage("Logbook image read. Check the extracted content before building.");
    }catch(e){setError(e instanceof Error?e.message:"The logbook image could not be read.");}
    finally{setBusy("");}
  };
  const build=async()=>{
    setError("");setMessage("");setWarning("");setBusy(!generateLessons?"Preparing original PDF pages and editable fields...":"Building lessons and preserving original PDF documents...");
    try {
      const workbook=sourceDocumentFiles.learnerWorkbook?learnerWorkbook:undefined;
      const practical=sourceDocumentFiles.practicalTask?practicalTask:undefined;
      const guide=sourceDocumentFiles.learnerGuide?learnerGuide:undefined;
      if ([workbook,guide,...editableDocuments.filter(item=>!/\bpractical[\s_-]*tasks?\b/i.test(item.title)).map(item=>item.document)].some(document=>document?.replica?.display==="image")) throw new Error("An older document still uses page images. Upload its original PDF again to convert it to real HTML before rebuilding.");
      const documentsOnly=!generateLessons;
      // Document uploads/edits are scoped mutations. Re-read the latest saved
      // content before applying them so an old builder tab can never publish a
      // stale snapshot over newer tabs, learner-facing content, or submissions.
      const latestSavedContent = documentsOnly ? readBuiltUnit(unit.us)?.content : undefined;
      let next:UnitContent=documentsOnly
        ? structuredClone(latestSavedContent ?? content ?? {lesson:[],exercises:[],assignments:[],quiz:[]})
        : buildUnitContent(unit,source,{minutes});
      if(!documentsOnly){
        next.assessmentInstrumentDeleted=content?.assessmentInstrumentDeleted;
        next.practicalTask=content?.practicalTask;
        next.learnerWorkbook=content?.learnerWorkbook;
        next.learnerGuide=content?.learnerGuide;
      }
      const preservedWorkbook=!workbook&&unit.us==="114074"&&content?.workbook?structuredClone(content.workbook):undefined;
      if(preservedWorkbook)next.workbook=preservedWorkbook;
      if(practical)next.practicalTask=practical;
      if(workbook){
        if(!workbookTemplate)throw new Error("OpenAI has not built the structured workbook. Upload the PDF again; nothing was published.");
        next.learnerWorkbook=workbook;next.workbook=workbookTemplate;delete next.assessmentInstrumentDeleted;
      }
      if(guide)next.learnerGuide=guide;
      next.editableDocuments=editableDocuments;
      // Pasted or photographed logbook content builds the logbook directly; AI output (when on) may refine it.
      const pastedLogbook=generateLessons&&logbookContent.trim()?logbookFromSource(unit,logbookContent):undefined;
      if(pastedLogbook)next.logbook=pastedLogbook;
      const suppliedActivities=activityBlocks.map((block,index)=>({block,index})).filter(({block})=>block.heading.trim()||block.text.trim());
      if(generateLessons&&suppliedActivities.length)next.exercises=suppliedActivities.map(({block,index})=>({
        id:`generated-activity-${index+1}`,
        title:block.heading.trim()||`Activity ${index+1}`,
        task:block.text.trim()||`Complete Activity ${index+1}.`,
        steps:block.text.split(/\r?\n/).map(line=>line.replace(/^[-•\d.)\s]+/,"").trim()).filter(Boolean),
      }));
      if(ai&&!documentsOnly){
        setBusy("Researching the unit standard and creating the tabs with OpenAI...");
        const token=(await supabase?.auth.getSession())?.data.session?.access_token;
        const response=await fetch("/api/enhance-unit-content",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({unit,source,minutes,model:loadContentModel(),presentationModel:loadPresentationModel(),lessonStructure:next.lesson.map(section=>({heading:section.heading,paragraphs:section.paragraphs})),activityContent:activityBlocks.map((block,index)=>`Activity ${index+1} heading:\n${block.heading.trim()||`Activity ${index+1}`}\n\nActivity ${index+1} content:\n${block.text.trim()}`).filter(text=>text.trim()).join("\n\n--- ACTIVITY SEPARATOR ---\n\n"),selfAssessmentContent,logbookContent}),signal:AbortSignal.timeout(85_000)});
        const result=await readApiJson(response,"The AI build service");
        if(!response.ok) throw new Error(result.error??"AI generation failed. Turn it off to build entirely with built-in code.");
        next=mergeUnitContentEnhancement(next,result.content,unit);setWarning("");
        if(preservedWorkbook)next.workbook=preservedWorkbook;
        if(result.usage) void recordTokenUsage({us:unit.us,model:result.model??"gpt-4.1-mini",promptTokens:result.usage.input_tokens??result.usage.prompt_tokens??0,completionTokens:result.usage.output_tokens??result.usage.completion_tokens??0,totalTokens:result.usage.total_tokens??0});
      }
      if(ai&&!documentsOnly&&quizContent.trim()){
        if(quizContent.trim().length<100)throw new Error("Add at least 100 characters of quiz source content.");
        setBusy("Generating the unit quiz with OpenAI...");
        const token=(await supabase?.auth.getSession())?.data.session?.access_token;
        const response=await fetch("/api/enhance-unit-quiz",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({source:quizContent,count:5,model:loadContentModel()}),signal:AbortSignal.timeout(30_000)});
        const result=await readApiJson(response,"The quiz generator");
        if(!response.ok||!Array.isArray(result.questions))throw new Error(result.error??"The quiz could not be generated.");
        next.quiz=result.questions;
        if(result.usage)void recordTokenUsage({us:unit.us,model:result.model??"gpt-4.1-mini",promptTokens:result.usage.input_tokens??result.usage.prompt_tokens??0,completionTokens:result.usage.output_tokens??result.usage.completion_tokens??0,totalTokens:result.usage.total_tokens??0});
      }
      if (!documentsOnly) {
        // Reuse supplied teaching text for reading resources; keep authored material intact.
        next.studyNotes = content?.studyNotes?.length ? structuredClone(content.studyNotes) : next.lesson.map(section => ({ title: plainSlideText(section.heading), text: [...section.paragraphs, ...(section.bullets ?? [])].map(plainSlideText).join("\n\n") }));
        if (!next.learnerGuide) next.learnerGuide = { title: "Learner Guide", subtitle: unit.title, sections: next.lesson.map((section, index) => ({ id: `guide-${index}`, title: plainSlideText(section.heading), items: [...section.paragraphs, ...(section.bullets ?? [])].map((text, i) => ({ id: `guide-${index}-${i}`, text: plainSlideText(text) })) })) };
        next.evaluation = content?.evaluation ? structuredClone(content.evaluation) : { intro: `Evaluate the learning session for ${unit.title}.`, questions: ["Which topics were most useful to you?", "Which topics need more explanation or practice?", "How will you apply this learning in your workplace?", "What could improve the learning session?"] };
      }
      const htmlAiUsed=[guide,workbook,practical,...editableDocuments.map(item=>item.document)].some(document=>document?.replica?.display==="digital");
      const latestBeforePublish=documentsOnly?readBuiltUnit(unit.us):undefined;
      await publish(next,documentsOnly?(latestBeforePublish?.source??built?.source??""):source,htmlAiUsed||(documentsOnly?(latestBeforePublish?.aiUsed??built?.aiUsed??false):ai),documentsOnly);
      doneBusy(()=>select("content"));
    }catch(e){setError(unitBuilderError(e,"The unit could not be built. Your current content is unchanged."));setBusy("");}
  };
  const sourceDocumentName=(kind:keyof UnitSourceDocuments)=>sourceDocumentFiles[kind]?.name??built?.files.sourceDocuments?.[kind]?.name??"PDF up to 20 MB";
  const chooseSourceDocument=async(kind:keyof UnitSourceDocuments,file?:File)=>{
    if(!file)return;
    setError("");setMessage("");
    try{
      setBusy("Converting PDF to HTML with code and AI...");
      const title={learnerGuide:"Learner Guide",learnerWorkbook:"Assessment Instrument",practicalTask:"Practical Task"}[kind];
      const converted=await importUnitPdf(file,title,(done,total)=>setBusy(`Rebuild agent: converting ${title} to canonical HTML: ${done}/${total} pages...`));
      let generatedWorkbook:UnitContent["workbook"];
      if(kind==="learnerWorkbook"){
        setBusy("OpenAI: extracting the source workbook tasks for the Unit 114046 layout...");
        const token=(await supabase?.auth.getSession())?.data.session?.access_token;
        const response=await fetch("/api/build-learner-workbook",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({unit,sourceText:converted.sourceText,model:loadContentModel()}),signal:AbortSignal.timeout(120_000)});
        const result=await readApiJson(response,"The workbook builder");
        if(!response.ok||!result.workbook)throw new Error(result.error??"OpenAI could not build the workbook. Nothing was changed.");
        generatedWorkbook=result.workbook;
        if(result.usage)void recordTokenUsage({us:unit.us,model:result.model??"gpt-4.1-mini",promptTokens:result.usage.input_tokens??0,completionTokens:result.usage.output_tokens??0,totalTokens:result.usage.total_tokens??0});
      }
      if(kind==="learnerGuide"){
        setLearnerGuide(converted);
      }else if(kind==="practicalTask"){
        setPracticalTask(converted);setPracticalTaskFileName(file.name);
      }else{
        setLearnerWorkbook({...converted,workbookTemplateBuilt:true});setWorkbookTemplate(generatedWorkbook);
      }
      setSourceDocumentFiles(current=>({...current,[kind]:file}));
      setMessage(`${file.name}: all ${converted.sourcePageCount} pages converted to HTML text and editable answer areas. Review the conversion before publishing.`);
    }catch(err){setError(err instanceof Error?err.message:String(err));}
    finally{setBusy("");}
  };
  const chooseDocumentSet=async(selected:File[])=>{
    if(!selected.length)return;
    setError("");setMessage("");
    try{
      if(selected.length>3)throw new Error("Choose up to three PDFs at once. Nothing was changed.");
      const ordered: {kind:keyof UnitSourceDocuments;file:File;title:string}[]=[];
      for(const file of selected){
        const name=file.name.toLowerCase();
        const kind:keyof UnitSourceDocuments|undefined=/learner[\s_-]*guide/.test(name)?"learnerGuide":/learner[\s_-]*workbook|assessment[\s_-]*guide/.test(name)?"learnerWorkbook":/practical[\s_-]*task/.test(name)?"practicalTask":undefined;
        if(!kind)throw new Error(`Cannot identify ${file.name}. Include Learner Guide, Assessment Instrument, or Practical Task in each PDF filename.`);
        if(ordered.some(item=>item.kind===kind))throw new Error(`More than one ${kind} PDF was selected. Choose one of each document type.`);
        ordered.push({kind,file,title:{learnerGuide:"Learner Guide",learnerWorkbook:"Assessment Instrument",practicalTask:"Practical Task"}[kind]});
      }
      const converted=await Promise.all(ordered.map(async item=>{
        setBusy(`Rebuild agent: converting ${item.title} to editable HTML...`);
        const document=await importUnitPdf(item.file,item.title,(done,total)=>setBusy(`Rebuild agent: ${item.title} ${done}/${total} pages...`));
        let workbook:UnitContent["workbook"];
        if(item.kind==="learnerWorkbook"){
          const token=(await supabase?.auth.getSession())?.data.session?.access_token;
          const response=await fetch("/api/build-learner-workbook",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({unit,sourceText:document.sourceText,model:loadContentModel()}),signal:AbortSignal.timeout(120_000)});
          const result=await readApiJson(response,"The workbook builder");
          if(!response.ok||!result.workbook)throw new Error(result.error??"OpenAI could not build the workbook. Nothing was changed.");
          workbook=result.workbook;
        }
        return {...item,document,workbook};
      }));
      const nextFiles:Partial<Record<keyof UnitSourceDocuments,File>>={};
      for(const item of converted){
        nextFiles[item.kind]=item.file;
        if(item.kind==="learnerGuide")setLearnerGuide(item.document);
        else if(item.kind==="learnerWorkbook"){setLearnerWorkbook({...item.document,workbookTemplateBuilt:true});setWorkbookTemplate(item.workbook);}
        else {setPracticalTask(item.document);setPracticalTaskFileName(item.file.name);}
      }
      setSourceDocumentFiles(current=>({...current,...nextFiles}));
      setMessage(`${converted.length} PDF${converted.length===1?"":"s"} converted to editable HTML. Check the page and field counts below, then publish to make them available in the course.`);
    }catch(err){setError(err instanceof Error?err.message:String(err));}
    finally{setBusy("");}
  };
  const createAiDeck=async()=>{
    if(!built||!content)return;
    setError("");setMessage("");setBusy("Creating AI PowerPoint slide content…");
    try{
      const current=effectiveBuiltContent(content,edits);
      const deckSource=current.lesson.map((section,index)=>[
        `Lesson ${index+1}: ${plainSlideText(section.heading)}`,
        ...section.paragraphs.map(plainSlideText),
        ...(section.bullets??[]).map(plainSlideText),
        ...(section.cards??[]).flatMap(card=>[plainSlideText(card.title),plainSlideText(card.text)]),
        ...(section.table?[section.table.headers.map(plainSlideText).join(" | "),...section.table.rows.map(row=>row.map(plainSlideText).join(" | "))]:[]),
        ...(section.example?[plainSlideText(section.example.title),...section.example.lines.map(plainSlideText)]:[]),
        ...(section.examples??[]).flatMap(example=>[plainSlideText(example.title),...example.lines.map(plainSlideText)]),
      ].filter(Boolean).join("\n")).join("\n\n");
      if(deckSource.length<100)throw new Error("Add lesson content before creating an AI PowerPoint.");
      if(deckSource.length>100_000)throw new Error("This unit has more than 100,000 characters of lesson content. Shorten the lesson content before creating an AI PowerPoint.");
      setBusy("Generating an AI PowerPoint from this unit’s lessons…");
      const token=(await supabase?.auth.getSession())?.data.session?.access_token;
      const response=await fetch("/api/generate-ai-presentation",{
        method:"POST",
        headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},
        body:JSON.stringify({us:unit.us,title:unit.title,source:deckSource,model:loadPresentationModel()}),
        signal:AbortSignal.timeout(75_000),
      });
      const result=await readApiJson(response,"The AI PowerPoint service");
      if(!response.ok)throw new Error(result.error??"The AI PowerPoint could not be generated. Please retry.");
      if(!Array.isArray(result.slides)||result.slides.length<4)throw new Error("The AI returned an incomplete presentation. Please retry.");
      const file=await createAiPresentation(unit,result.slides as AiPresentationSlide[]);
      const url=URL.createObjectURL(file);
      const link=document.createElement("a");
      link.href=url;
      link.download=file.name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      setMessage(`Downloaded ${file.name}${result.model?` · ${result.model}`:""}. The saved unit files were not changed.`);
    }catch(error){setError(unitBuilderError(error,"The AI PowerPoint could not be created. The current unit is unchanged."));}
    finally{setBusy("");}
  };
  const inlineActions = inlineDraft ? <>
        <button type="button" className="btn ghost" disabled={!!busy} onClick={async()=>{setError("");try{await publish(effectiveBuiltContent(inlineDraft,edits,true),built?.source??source,built?.aiUsed??false);}catch(e){setError(inlineSaveError(e));}finally{setBusy("");}}}>{busy || "Save inline changes and update files"}</button>
        <button type="button" className="btn ghost" disabled={!!busy} onClick={onCancelInline}>Cancel inline changes</button>
      {inlineActionsTarget && error && <p role="alert" className="auth-error">{error}</p>}
      </> : null;
  const activeView:BuilderView=view??(built || content?.lesson.length ? "content" : "build");
  const select=(next:BuilderView)=>{setView(next);setError("");setMessage("");setConfirmBuild(false);setConfirmDelete(false);setDeleteName("");};
  // Keep the original slide indices in saved units. The revision's deletion
  // flags hide slides once; removing them here would apply those flags again.
  const baseline=()=>effectiveBuiltContent(content??{lesson:[],exercises:[],assignments:[],quiz:[]},edits,true);
  // The structured draft is taken from the live unit each time the editor is shown, unless edits are pending.
  useEffect(()=>{
    if(!open||inlineDraft||activeView!=="content")return;
    if(!draft||!dirty){setDraft(baseline());setDirty(false);}
  },[open,inlineDraft,activeView,built?.revision,content,edits]);
  const updateDraft=(next:UnitContent)=>{setDraft(next);setDirty(true);};
  const discardDraft=()=>{setDraft(baseline());setDirty(false);setError("");};
  const saveDraftOnly=async()=>{
    if(!built||!draft||busy)return;
    setError("");setMessage("");setBusy("Saving changes without rebuilding files...");
    try{
      const editKey=`itss.lessonedits.${courseScopedUnit(`${unit.us}.built-${built.revision}`)}`;
      const currentEdits=await loadLessonEdits<LessonEdits>(editKey,cachedLessonEdits(editKey,edits));
      const revision=crypto.randomUUID();
      // Structured content and live slide overrides advance together under
      // one revision. Existing exports stay untouched until Rebuild is used.
      await flushLessonEdits(editKey,currentEdits);
      await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(`${unit.us}.built-${revision}`)}`,currentEdits);
      await saveBuiltUnit(unit.us,{revision,createdAt:new Date().toISOString(),source:built.source,content:structuredClone(draft),files:{...built.files},aiUsed:built.aiUsed,planSource:built.planSource});
      setDirty(false);
      setMessage("Changes saved as one unit version. PDF, PowerPoint and answer files were not rebuilt.");
      onSaved();
    }catch(e){setError(unitBuilderError(e,"The changes could not be saved."));}
    finally{setBusy("");}
  };
  const jumpTo=(key:string)=>scrollRef.current?.querySelector(`[data-unit-section="${key}"]`)?.scrollIntoView({block:"start",behavior:"smooth"});
  const sections=contentSections(draft);
  const restore=async(version:BuiltUnitVersion)=>{setError("");setMessage("");setBusy("Restoring saved version…");try{await saveBuiltUnit(unit.us,unitVersionArchive(version));onSaved();setMessage(`The version saved on ${versionLabel(version)} is now live. The version it replaced is still restorable.`);}catch(e){setError(String(e));}finally{setBusy("");}};
  const removeVersion=async(version:BuiltUnitVersion)=>{
    setError("");setMessage("");setBusy("Deleting saved version...");
    try{await deleteBuiltUnitVersion(unit.us,version.revision);onSaved();setVersionToDelete(null);setMessage(`The version saved on ${versionLabel(version)} was deleted.`);}
    catch(e){setVersionToDelete(null);setError(e instanceof Error?e.message:"The saved version could not be deleted.");}
    finally{setBusy("");}
  };
  const navItems:{id:BuilderView;label:string;icon:string;hint:string}[]=[
    {id:"content",label:"Content and structure",icon:"layers",hint:"Edit every tab of this unit"},
    {id:"build",label:built?"Rebuild documents":"Build documents",icon:"document",hint:"Original PDFs, editable fields"},
    ...(built?[
      {id:"files" as const,label:"Files and exports",icon:"download",hint:"PDF, PowerPoint and answer guide"},
      {id:"versions" as const,label:"Version history",icon:"clock",hint:versions.length?`${versions.length} restorable`:"No earlier versions"},
      ...(unit.us==="114046"?[]:[{id:"delete" as const,label:"Delete unit",icon:"trash",hint:"Remove this build"}]),
    ]:[]),
  ];
  const heading={content:"Content and structure",build:built?"Rebuild documents":"Build documents",files:"Files and exports",versions:"Version history",delete:"Delete unit"}[activeView];
  const intro={
    content:dirty?"You have unsaved changes. Use the save icon to update the unit without rebuilding files.":"Slide edits and structured content use the same saved unit version. Rebuild files only when needed.",
    build:"Upload PDFs to convert them into real HTML using code and AI. Keep the source wording and layout, with editable answer fields. Lesson generation is separate.",
    files:"Regenerate the download files from the content that is live now.",
    versions:`The last ${MAX_UNIT_HISTORY} builds stay restorable.`,
    delete:"Remove this built unit. Learner work is retained.",
  }[activeView];
  const status=(busy||message||warning||error)?<div className={`unit-workspace-status${error?" is-error":""}`}>
    {busy&&<p role="status"><span className="unit-workspace-spinner" aria-hidden="true"/>{busy}</p>}
    {message&&<p role="status">{message}</p>}
    {warning&&<p role="status">{warning}</p>}
    {error&&<p role="alert" className="auth-error">{error}</p>}
    {!busy&&<button type="button" className="unit-editor-icon-btn" aria-label="Dismiss message" onClick={()=>{setMessage("");setWarning("");setError("");}}><Icon name="close" size={14}/></button>}
  </div>:null;
  return <InlineEditingTools><section className="unit-builder">
    {versionToDelete&&<ConfirmModal title="Delete saved version?" message={`Delete the version saved on ${versionLabel(versionToDelete)}? This cannot be undone.`} confirmLabel="Delete version" danger busy={!!busy} onCancel={()=>setVersionToDelete(null)} onConfirm={()=>void removeVersion(versionToDelete)}/>}
    {confirmRebuild&&<ConfirmModal
      title="Rebuild unit files?"
      message={<p style={{margin:0}}>This will save the current unit and regenerate its PDF, editable PowerPoint, and answer guide. Use the blue save icon instead if you only want to save your changes.</p>}
      confirmLabel="Rebuild files"
      cancelLabel="Cancel"
      busy={!!busy}
      onCancel={()=>setConfirmRebuild(false)}
      onConfirm={()=>{setConfirmRebuild(false);setError("");void publish(draft!,built?.source??source,built?.aiUsed??false).then(()=>doneBusy()).catch(e=>{setError(unitBuilderError(e,"The unit changes could not be saved."));setBusy("");});}}
    />}
    {inlineActionsTarget && createPortal(inlineActions, inlineActionsTarget)}
    <div className="unit-workspace">
      <nav className="unit-workspace-nav" aria-label="Unit editor sections">
        <p className="unit-workspace-nav-caption">Builder</p>
        <div className="unit-workspace-nav-group">
          {navItems.map(item=><button key={item.id} type="button" className={`unit-workspace-nav-item${activeView===item.id?" is-active":""}${item.id==="delete"?" is-danger":""}`} aria-current={activeView===item.id?"page":undefined} disabled={!!inlineDraft||!!busy} onClick={()=>select(item.id)}>
            {item.id === "delete" ? <Icon name={item.icon} size={16}/> : <img className="unit-builder-nav-art" src={BUILDER_ART[item.id]} alt="" width="32" height="32" />}
            <span className="unit-workspace-nav-copy"><span>{item.label}</span><small>{item.hint}</small></span>
          </button>)}
        </div>
        {activeView==="content"&&!inlineDraft&&sections.length>0&&<div className="unit-workspace-outline">
          <p className="unit-workspace-outline-title">On this page</p>
          {sections.map(section=><button key={section.key} type="button" className="unit-workspace-outline-item" onClick={()=>jumpTo(section.key)}>
            <span>{section.label}</span>{section.count!==null&&<span className="unit-editor-count">{section.count}</span>}
          </button>)}
        </div>}
      </nav>
      <div className="unit-workspace-main">
        <header className="unit-workspace-head">
          <div className="unit-workspace-title">
            <img className="unit-builder-heading-art" src={BUILDER_ART[activeView]} alt="" width="56" height="56" />
            <h2><Icon name={navItems.find(item => item.id === activeView)?.icon || "layers"} size={16}/>{inlineDraft?"Inline slide changes":heading}</h2>
            <p>{inlineDraft?"Slide text edited on the lesson page is waiting to be saved.":intro}</p>
          </div>
          {activeView==="content"&&!inlineDraft&&draft&&<div className="unit-workspace-head-actions" role="toolbar" aria-label="Content commands">
            <button type="button" className="btn ghost" disabled={!!busy} onClick={downloadContent}><Icon name="download" size={15}/>Download editable content</button>
            <label className="unit-import-button"><span>Upload saved content</span><input aria-label="Upload saved unit content" type="file" accept=".json,application/json" disabled={!!busy} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void importSavedContent(file); }}/></label>
            <div className="unit-workspace-add-tab">
              <Select disabled={!!busy} ariaLabel="Tab to add" value={newTabKind} onChange={setNewTabKind} options={[
                { value: "customTabs", label: "Custom content tab" }, { value: "lessonPlan", label: "Lesson plan" },
                { value: "logbook", label: "Logbook" }, { value: "practicalTask", label: "Practical task" }, { value: "selfAssessment", label: "Self assessment" },
                { value: "evaluation", label: "Evaluation" }, { value: "quizzes", label: "Additional quizzes" },
                { value: "studyNotes", label: "Notes" }, { value: "lesson", label: "Lesson" }, { value: "exercises", label: "Activities" }, { value: "quiz", label: "Quiz" }, { value: "workbook", label: "Assessment Instrument" },
              ]} />
              <button type="button" className="btn ghost" disabled={!!busy} onClick={addTab}><Icon name="plus" size={15}/>Add tab</button>
            </div>
            {dirty&&<button type="button" className="btn ghost" disabled={!!busy} onClick={discardDraft}>Discard changes</button>}
            {built&&<button type="button" className="btn ghost" disabled={!!busy} onClick={async()=>{setError("");setBusy("Creating backup…");try{const snapshot=draft??built.content;await saveBuiltUnit(unit.us,{...built,revision:crypto.randomUUID(),createdAt:new Date().toISOString(),content:structuredClone(snapshot),files:{...built.files}});setMessage("Backup created. Your current lesson slides are preserved in Version history.");}catch(e){setError(unitBuilderError(e,"The lesson backup could not be created."));}finally{setBusy("");}}}>Back up current lesson</button>}
            {built&&<button type="button" className="unit-workspace-save-only" aria-label="Save changes without rebuilding files" data-app-tooltip="Save changes only" disabled={!!busy} onClick={()=>void saveDraftOnly()}><Icon name="save" size={20}/></button>}
            <button type="button" className="btn unit-build-action unit-workspace-save" disabled={!!busy||!dirty} aria-busy={!!busy} style={{"--progress":`${busyProgress}%`} as CSSProperties} onClick={()=>setConfirmRebuild(true)}><span>{busy?`Saving ${busyProgress}%`:dirty?"Save all changes and rebuild files":"All changes saved"}</span></button>
          </div>}
        </header>
        <div className="unit-workspace-scroll" ref={scrollRef} role="region" aria-label="Unit editor content" tabIndex={0}>
          {inlineDraft?<div className="unit-workspace-notice">
            <h3>Finish the inline slide changes first</h3>
            <p>Save the slide edits to update every tab and the download files, or cancel them to discard those edits. The structured editor unlocks afterwards.</p>
            {!inlineActionsTarget&&<div className="unit-workspace-notice-actions">{inlineActions}</div>}
          </div>
          :activeView==="content"?(draft?<UnitContentEditor disabled={!!busy} value={draft as never} onChange={v=>updateDraft(v as unknown as UnitContent)}/>:<p className="muted">Preparing the unit content…</p>)
          :activeView==="build"?<div className="unit-builder-panel unit-build-view">
            {!built&&deletedBackup&&<div className="unit-action-card unit-deleted-backup-card">
              <div className="unit-action-card-copy"><h3>Deleted build backup available</h3><p>Restore the saved lessons, learner activities, quizzes and files from the build deleted on {new Date(deletedBackup.createdAt).toLocaleString("en-ZA",{dateStyle:"medium",timeStyle:"short"})}.</p></div>
              <button type="button" className="btn" disabled={!!busy} onClick={()=>{setError("");setBusy("Restoring deleted build…");void restoreDeletedBuiltUnit(unit.us).then(()=>{setMessage("The deleted build has been restored.");onSaved();}).catch(e=>setError(e instanceof Error?e.message:"The deleted build could not be restored.")).finally(()=>setBusy(""));}}><Icon name="refresh" size={15}/>Restore deleted build</button>
            </div>}
            {built&&<p className="muted">Publishing PDFs keeps existing lesson content unless you explicitly enable lesson generation. The last {MAX_UNIT_HISTORY} versions stay restorable from Version history. Learner work is retained.</p>}
            <section className="unit-build-step">
              <header className="unit-build-step-head"><span className="unit-editor-index">1</span><div><h3>Convert PDFs to editable HTML</h3><p>Code preserves the printed text and table geometry. AI identifies answer fields, colour panels and artwork. No rewritten questions or replacement covers. Review the converted layout before publishing.</p></div></header>
              <div className="unit-settings-card">
                <div className="unit-source-field"><strong>PDF document agent</strong><span>Upload any one of the Assessment Instrument, Learner Guide or Practical Task PDFs, or upload several together. Only the documents you select are converted; the others remain unchanged.</span><div className="unit-settings-row"><span className="unit-settings-copy"><strong>Upload document set</strong><span>Select one, two or three named PDFs. Existing published documents stay unchanged until you save.</span></span><label className="unit-import-button"><span>Choose PDFs</span><input aria-label="Upload assessment instrument, learner guide or practical task PDFs" type="file" accept="application/pdf,.pdf" multiple disabled={!!busy} onChange={e=>{const files=Array.from(e.target.files??[]);e.target.value="";void chooseDocumentSet(files);}}/></label></div><span>Or upload one at a time below. Maximum 20 MB and 250 pages per PDF.</span>
                  {unit.us==="114076"&&<div className="unit-settings-row"><span className="unit-settings-copy"><strong>Unit 114076 source workbook</strong><span>Use the actual 12-page workbook bundled with this course, not the retired generic activity form.</span></span><button type="button" className="btn ghost sm" disabled={!!busy} onClick={()=>void (async()=>{setError("");try{const response=await fetch("/downloads/US-114076-Learner-Workbook.pdf");if(!response.ok)throw new Error("The bundled Unit 114076 workbook PDF could not be loaded.");await chooseSourceDocument("learnerWorkbook",new File([await response.blob()],"US-114076-Learner-Workbook.pdf",{type:"application/pdf"}));}catch(error){setError(error instanceof Error?error.message:"The source workbook could not be loaded.");}})()}>Convert source workbook</button></div>}
                  {([[
                    "learnerGuide","Learner Guide PDF","Upload learner guide PDF"
                  ],[
                    "practicalTask","Practical Task PDF","Upload practical task PDF"
                  ],[
                    "learnerWorkbook","Assessment Instrument PDF","Upload assessment instrument PDF"
                  ]] as [keyof UnitSourceDocuments,string,string][]).map(([kind,label,aria])=><div className="unit-settings-row" key={kind}><span className="unit-settings-copy"><strong>{label}</strong><span>{kind==="practicalTask"?(practicalTaskFileName||sourceDocumentName(kind)):sourceDocumentName(kind)}</span></span><label className="unit-import-button"><span>{built?.files.sourceDocuments?.[kind]||sourceDocumentFiles[kind]?"Replace PDF":"Choose PDF"}</span><input aria-label={aria} type="file" accept="application/pdf,.pdf" disabled={!!busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";void chooseSourceDocument(kind,file);}}/></label></div>)}
                  {learnerGuide?.replica&&<span className="muted">Learner Guide: {learnerGuide.sourcePageCount} pages ({learnerGuide.replica.display==="digital"?"HTML with editable fields":"older image version - rebuild to convert"}).</span>}
                  {practicalTask?.replica&&<span className="muted">Practical Task: {practicalTask.sourcePageCount} pages ({practicalTask.replica.display==="digital"?"HTML with editable fields":"older image version - rebuild to convert"}).</span>}
                  {learnerWorkbook?.replica&&<span className="muted">Assessment Instrument: {learnerWorkbook.sourcePageCount} pages ({learnerWorkbook.replica.display==="digital"?"HTML with editable fields":"older image version - rebuild to convert"}).</span>}
                </div>
                <div className="unit-source-field"><strong>Additional editable HTML tabs</strong><span>Each PDF is converted with the same code and AI workflow.</span><div className="unit-settings-row"><span className="unit-settings-copy"><strong>Add another PDF</strong><span>PDF up to 20 MB and 250 pages · multiple documents supported</span></span><label className="unit-import-button"><span>Choose PDF</span><input aria-label="Upload an additional editable PDF" type="file" accept="application/pdf,.pdf" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Converting PDF to HTML with code and AI...");setError("");try{const base=file.name.replace(/\.pdf$/i,"").replace(/^SAQA\s*-?\s*\d+\s*-?\s*/i,"").trim()||"Document";const title=/learner\s*workbook/i.test(base)?"Assessment Instrument":/learner\s*guide/i.test(base)?"Learner Guide":/practical/i.test(base)?"Practical Task":base;const document=await importUnitPdf(file,title,(done,total)=>setBusy(`Converting ${title} to HTML with code and AI: ${done}/${total} pages...`));const entry={id:crypto.randomUUID(),title,sourceName:file.name,document};setEditableDocuments(current=>[...current,entry]);setMessage(`Added ${file.name}: ${document.sourcePageCount} HTML pages with editable fields. Review before publishing.`);}catch(err){setError(err instanceof Error?err.message:String(err));}finally{setBusy("");}}}/></label></div>{editableDocuments.map(item=><div className="unit-settings-row" key={item.id}><span className="unit-settings-copy"><strong>{item.title}</strong><span>{item.sourceName} · {item.document.sourcePageCount??item.document.sections.length} pages</span></span><button type="button" className="btn ghost sm" disabled={!!busy} onClick={()=>setEditableDocuments(current=>current.filter(document=>document.id!==item.id))}>Remove</button></div>)}</div>
              </div>
            </section>
            <section className="unit-build-step">
              <header className="unit-build-step-head"><span className="unit-editor-index">2</span><div><h3>Optional lesson generation</h3><p>Leave off to publish only the converted HTML documents above. This separate source text creates lesson slides; it does not rewrite the uploaded unit documents.</p></div></header>
              <div className="unit-settings-card">
                <label className="unit-settings-row"><span className="unit-settings-copy"><strong>Also generate lesson tabs</strong><span>Generate lessons and supporting tabs from your source text. Turn off to publish uploaded documents only.</span></span><input className="unit-ai-switch" type="checkbox" role="switch" checked={generateLessons} disabled={!!busy} onChange={e=>setGenerateLessons(e.target.checked)}/></label>
                {generateLessons&&<>
                <div className="unit-settings-row"><div className="unit-settings-copy"><strong>Import content</strong><span>{fileName || "TXT, Markdown, PDF, DOCX or PPTX"}</span></div>
                  <label className="unit-import-button"><span>Choose file</span><input aria-label="Import teaching content" type="file" accept=".txt,.md,.pdf,.docx,.pptx" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Reading source document…");setError("");try{setSource(await importUnitSource(file));setFileName(file.name);}catch(err){setError(String(err));}finally{setBusy("");}}}/></label>
                </div>
                <label className="unit-source-field"><strong>Source content</strong><span>Paste the teaching material for this unit.</span><textarea rows={7} value={source} maxLength={MAX_SOURCE_LENGTH} disabled={!!busy} onChange={e=>setSource(e.target.value)} placeholder={`Paste the content for US ${unit.us} here…`}/></label>
                </>}
              </div>
            </section>
            {generateLessons&&<section className="unit-build-step">
              <header className="unit-build-step-head"><span className="unit-editor-index">3</span><div><h3>Optional supporting content</h3><p>Activity, self-assessment and logbook text applies to lesson generation only.</p></div></header>
              <div className="unit-settings-card">
                <div className="unit-generation-grid">
                  <section className="unit-generation-card">
                    <div><strong>Assessment Instrument</strong><span>Upload an existing workbook or generate one from the activities below. Edit the structured result in Content and structure.</span></div>
                    <label className="unit-import-button"><span>{sourceDocumentFiles.learnerWorkbook?"Replace workbook":"Upload workbook"}</span><input aria-label="Upload assessment instrument for generation" type="file" accept="application/pdf,.pdf" disabled={!!busy} onChange={e=>{const file=e.target.files?.[0];e.target.value="";void chooseSourceDocument("learnerWorkbook",file);}}/></label>
                    <small>Generated when this unit is built</small>
                  </section>
                  <section className="unit-generation-card">
                    <div><strong>Activity</strong><span>Upload activity notes, then edit each generated activity below before building.</span></div>
                    <label className="unit-import-button"><span>Upload activity</span><input aria-label="Upload activity source" type="file" accept=".txt,.md,.pdf,.docx,.pptx" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Reading activity source...");setError("");try{setActivityBlocks([{heading:file.name.replace(/\.[^.]+$/,"")||"Activity 1",text:await importUnitSource(file)}]);}catch(err){setError(String(err));}finally{setBusy("");}}}/></label>
                    <small>Generated when this unit is built</small>
                  </section>
                  <section className="unit-generation-card">
                    <div><strong>Logbook</strong><span>Upload a document or page images, edit the extracted text, then generate the logbook structure.</span></div>
                    <label className="unit-import-button"><span>Upload logbook</span><input aria-label="Upload logbook source document" type="file" accept=".txt,.md,.pdf,.docx,.pptx" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Reading logbook source...");setError("");try{setLogbookContent(await importUnitSource(file));setLogbookImageName(file.name);}catch(err){setError(String(err));}finally{setBusy("");}}}/></label>
                    <small>Generated when this unit is built</small>
                  </section>
                  <section className="unit-generation-card">
                    <div><strong>Quiz</strong><span>Upload or paste source notes. OpenAI generates five validated questions; the built-in builder supplies a quiz when no separate source is provided.</span></div>
                    <label className="unit-import-button"><span>Upload quiz source</span><input aria-label="Upload quiz source" type="file" accept=".txt,.md,.pdf,.docx,.pptx" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Reading quiz source...");setError("");try{setQuizContent(await importUnitSource(file));}catch(err){setError(String(err));}finally{setBusy("");}}}/></label>
                    <small>{ai?"Generated with OpenAI on build":"Built-in quiz generated on build"}</small>
                  </section>
                </div>
                <div className="unit-source-field"><strong>Activity and assessment instrument content</strong><span>Add each activity in its own box. Include its specific outcome, exact question wording and marks. Every distinct marked question becomes its own learner-workbook answer box; questions under the same specific outcome stay grouped together.</span>
                  {activityBlocks.map((block,index)=><div className="unit-activity-block" key={index}>
                    <div className="unit-activity-block-head"><span className="unit-editor-index">{index+1}</span><strong>Activity {index+1}</strong>
                      <div className="unit-editor-item-actions" role="group" aria-label={`Activity ${index+1} actions`}>
                        <button type="button" className="unit-editor-icon-btn" data-app-tooltip="Move up" aria-label={`Move activity ${index+1} up`} disabled={!!busy||index===0} onClick={()=>setActivityBlocks(blocks=>{const next=[...blocks];[next[index-1],next[index]]=[next[index],next[index-1]];return next;})}><Icon name="chevronUp" size={15}/></button>
                        <button type="button" className="unit-editor-icon-btn danger" data-app-tooltip="Remove activity" aria-label={`Remove activity ${index+1}`} disabled={!!busy||activityBlocks.length===1} onClick={()=>setActivityBlocks(blocks=>blocks.filter((_,i)=>i!==index))}><Icon name="trash" size={15}/></button>
                      </div>
                    </div>
                    <label>Activity {index+1} heading<input type="text" value={block.heading} disabled={!!busy} onChange={e=>setActivityBlocks(blocks=>blocks.map((item,i)=>i===index?{...item,heading:e.target.value}:item))} placeholder="Example: Specific Outcome 1 — Network access"/></label>
                    <label>Activity {index+1} content<textarea rows={5} value={block.text} disabled={!!busy} onChange={e=>setActivityBlocks(blocks=>blocks.map((item,i)=>i===index?{...item,text:e.target.value}:item))} placeholder={"Example:\nTask 1: Identify physical components of LAN — 5 marks\nTask 2: Define Network Access Control — 5 marks"}/></label>
                  </div>)}
                  <button type="button" className="unit-editor-add" disabled={!!busy} onClick={()=>setActivityBlocks(blocks=>[...blocks,{heading:"",text:""}])}><Icon name="plus" size={14}/>Add another activity</button>
                </div>
                <label className="unit-source-field"><strong>Self-assessment content</strong><span>Paste or describe the competence checklist learners must tick after the lesson.</span><textarea rows={4} value={selfAssessmentContent} disabled={!!busy} onChange={e=>setSelfAssessmentContent(e.target.value)} placeholder="Example: I can prepare a time estimate..., I can explain cost components..., revisit areas needing more practice..."/></label>
                <div className="unit-source-field"><strong>Logbook content</strong><span>Paste the logbook content, or upload clear images of the logbook pages and check the extracted text.</span>
                  <div className="unit-settings-row unit-logbook-import"><span className="unit-settings-copy"><strong>Read logbook image</strong><span>{logbookImageName || "PNG, JPEG or WebP screenshots/photos"}</span></span><label className="unit-import-button"><span>Upload image</span><input aria-label="Upload logbook image" type="file" accept="image/png,image/jpeg,image/webp" multiple disabled={!!busy} onChange={async e=>{const files=e.target.files;e.target.value="";await readLogbookImages(files);}}/></label></div>
                  <label>Logbook text<textarea rows={7} value={logbookContent} disabled={!!busy} onChange={e=>setLogbookContent(e.target.value)} placeholder="Example: embedded knowledge questions with checklist ticks, practical activities, workplace activities, other activities, project evidence and project checklist..."/></label>
                </div>
                <label className="unit-source-field"><strong>Quiz source</strong><span>Edit the exact source material the quiz must assess. Leave blank to generate the built-in quiz from the lesson source.</span><textarea rows={6} value={quizContent} disabled={!!busy} onChange={e=>setQuizContent(e.target.value)} placeholder="Paste the facts, processes and scenarios that the quiz questions must assess..."/></label>
              </div>
            </section>}
            {generateLessons&&<section className="unit-build-step">
              <header className="unit-build-step-head"><span className="unit-editor-index">4</span><div><h3>Lesson generation settings</h3><p>These settings apply only to separately supplied lesson source text. Uploaded PDFs are never redesigned or rewritten.</p></div></header>
              <div className="unit-settings-card">
                <label className="unit-settings-row"><span className="unit-settings-copy"><strong>Session duration</strong><span>Planned teaching time in minutes.</span></span><input aria-label="Session duration in minutes" className="unit-duration" type="number" min={60} max={2400} value={minutes} disabled={!!busy} onChange={e=>setMinutes(Math.min(2400,Math.max(60,Number(e.target.value))))}/></label>
                <label className="unit-settings-row"><span className="unit-settings-copy"><strong>Build with OpenAI web research</strong><span>Use OpenAI to structure professional lesson slides and build the supporting tabs.</span></span><input className="unit-ai-switch" type="checkbox" role="switch" checked={ai} disabled={!!busy} onChange={e=>setAi(e.target.checked)}/></label>
              </div>
            </section>}
            <div className="unit-build-footer">
              {confirmBuild&&!busy&&<p className="unit-confirm" role="alert">{!generateLessons?"Publish the selected PDFs without changing their layout or replacing existing lessons?":"Rebuild the lessons and supporting content while keeping uploaded PDFs unchanged?"} The current version stays restorable for the next {MAX_UNIT_HISTORY} builds.</p>}
              <div className="unit-build-footer-actions">
                <button type="button" className="btn unit-build-action" disabled={!!busy||(generateLessons?source.trim().length<100:!hasPdfDocuments)} aria-busy={!!busy} style={{"--progress":`${busyProgress}%`} as CSSProperties} onClick={()=>{if(built&&!confirmBuild){setConfirmBuild(true);setError("");setMessage("");return;}setConfirmBuild(false);void build();}}><span>{busy?`Creating ${busyProgress}%`:confirmBuild?"Yes, publish the updated unit":!generateLessons?"Save editable HTML documents":!built?"Build complete unit standard":"Rebuild complete unit standard"}</span></button>
                {confirmBuild&&!busy&&<button type="button" className="btn ghost" onClick={()=>setConfirmBuild(false)}>Cancel</button>}
                {!busy&&<span className="muted">{generateLessons?"Add at least 100 characters of separate lesson source text. Uploaded document wording is retained.":"Upload PDFs to convert them to HTML with code and AI. Lesson generation is off."}</span>}
              </div>
            </div>
          </div>
          :activeView==="files"?<div className="unit-workspace-cards">
            {built&&built.files.sourceDocuments&&Object.values(built.files.sourceDocuments).some(Boolean)&&<div className="unit-action-card">
              <div className="unit-action-card-copy"><h3>Original unit documents</h3><p>The source PDFs uploaded with this build. Replacements are uploaded from Rebuild documents.</p></div>
              <div className="unit-action-card-actions">
                {(["learnerGuide","practicalTask","learnerWorkbook"] as (keyof UnitSourceDocuments)[]).map(kind=>{
                  const document=built.files.sourceDocuments?.[kind];
                  if(!document)return null;
                  const label={learnerGuide:"Learner Guide PDF",practicalTask:"Practical Task PDF",learnerWorkbook:"Assessment Instrument PDF"}[kind];
                  return <button type="button" className="btn ghost" key={kind} disabled={!!busy} onClick={()=>void downloadDoc(document).catch(()=>setError(`${label} could not be downloaded. Please retry.`))}><Icon name="download" size={15}/>{label}</button>;
                })}
              </div>
            </div>}
            {built&&<div className="unit-action-card">
              <div className="unit-action-card-copy"><h3>Saved files</h3><p>Download the latest saved teaching and assessment documents.</p></div>
              <div className="unit-action-card-actions">{([['pdf','Lesson PDF'],['pptx','Editable PowerPoint'],['answers','Answer guide']] as const).map(([key,label]) => <button key={key} type="button" className="btn ghost" disabled={!!busy || !built.files[key]} onClick={() => void downloadDoc(built.files[key]!).catch(() => setError(`${label} could not be downloaded. Retry.`))}><Icon name="download" size={15}/>{label}</button>)}</div>
            </div>}
            {built&&<div className="unit-action-card">
              <div className="unit-action-card-copy"><h3>Download files</h3><p>Rebuild the PDF, editable PowerPoint and answer guide from the content that is live now.</p></div>
              <button type="button" className="btn ghost" disabled={!!busy} onClick={async()=>{setError("");try{await publish(effectiveBuiltContent(content??built.content,edits,true),built.source,built.aiUsed);}catch(e){setError(unitBuilderError(e,"The PDF and PowerPoint could not be updated."));}finally{setBusy("");}}}>Update PDF and PowerPoint</button>
            </div>}
            {built&&content&&<div className="unit-action-card">
              <div className="unit-action-card-copy"><h3>AI PowerPoint</h3><p>Generate a presentation deck from this unit's lessons with AI. It downloads immediately; the saved unit files are not changed.</p></div>
              <button type="button" className="btn ghost" disabled={!!busy} onClick={()=>void createAiDeck()}><Icon name="presenter" size={15}/>{busy?"Creating AI PowerPoint…":"Create AI PowerPoint"}</button>
            </div>}
          </div>
          :activeView==="versions"?(versions.length?<ul className="unit-version-list">{versions.map(version=><li key={version.revision} className="unit-action-card">
            <div className="unit-action-card-copy"><h3>{versionLabel(version)}</h3><p>{versionHint(version)}</p></div>
            <div className="unit-action-card-actions"><button type="button" className="btn ghost" disabled={!!busy} onClick={()=>void restore(version)}>Restore this version</button><button type="button" className="btn ghost danger-text" disabled={!!busy} onClick={()=>setVersionToDelete(version)}>Delete version</button></div>
          </li>)}</ul>:<div className="unit-workspace-notice"><h3>No earlier versions yet</h3><p>Each save or rebuild keeps the previous build here so you can restore it.</p></div>)
          :<div className="unit-action-card is-danger">
            <div className="unit-action-card-copy"><h3>Delete this unit build</h3><p>A recoverable backup is created before the live build is removed. Learner progress and submissions are retained.</p></div>
            <div className="unit-action-card-actions">
              {!confirmDelete&&<button type="button" className="btn ghost danger-text" disabled={!!busy} onClick={()=>{setConfirmDelete(true);setDeleteName("");setError("");setMessage("");}}>Delete unit</button>}
              {confirmDelete&&!busy&&<div className="unit-delete-confirmation">
                <label>Type <strong>{`US ${unit.us}`}</strong> to confirm<input type="text" autoComplete="off" value={deleteName} onChange={event=>setDeleteName(event.target.value)} placeholder={`US ${unit.us}`}/></label>
                <button type="button" className="btn ghost danger-text" disabled={deleteName.trim()!==`US ${unit.us}`} onClick={()=>{setConfirmDelete(false);setBusy("Creating safety backup and deleting unit…");void deleteBuiltUnit(unit.us).then(()=>{setMessage("Unit deleted. A restorable backup is available here.");setDraft(null);setDirty(false);setView("build");onSaved();}).catch(e=>setError(e instanceof Error?e.message:"The unit could not be deleted.")).finally(()=>setBusy(""));}}>Create backup and delete</button>
                <button type="button" className="btn ghost" onClick={()=>{setConfirmDelete(false);setDeleteName("");}}>Cancel</button>
              </div>}
            </div>
          </div>}
        </div>
        {status}
      </div>
    </div>
  </section></InlineEditingTools>;
}

/** Save one replaced part of a built unit (lesson plan, logbook), rebuilding the exported files. */
async function publishUnitPart(unit:UnitStandard,built:BuiltUnitVersion,next:UnitContent,setBusy:(text:string)=>void,extra:{planSource?:string}={}):Promise<void>{
  validateUnitContent(next);
  setBusy("Rebuilding the PDF, PowerPoint and answer guide…");
  const files=await makeUnitExports(unit,next);
  setBusy("Saving…");
  const prefix=`shared/unitbuilder/${courseScopedUnit(unit.us)}`;
  const [pdf,pptx,answers]=await Promise.all([uploadFile(prefix,files.pdf!),uploadFile(prefix,files.pptx!),uploadFile(prefix,files.answers!)]);
  await saveBuiltUnit(unit.us,{revision:crypto.randomUUID(),createdAt:new Date().toISOString(),source:built.source,content:next,files:{pdf,pptx,answers,material:built.files.material,materialEditable:built.files.materialEditable,sourceDocuments:built.files.sourceDocuments},aiUsed:built.aiUsed,planSource:extra.planSource??built.planSource});
}

/** Upload and publish only a learner guide PDF or page-based HTML guide. */
export function LearnerGuideUpload({unit,content,uploadArea=false,iconOnly=false,actionsTarget,onPublished}:{unit:UnitStandard;content?:UnitContent;uploadArea?:boolean;iconOnly?:boolean;actionsTarget?:HTMLElement|null;onPublished?:(content:UnitContent)=>void}) {
  const guideInput=useRef<HTMLInputElement>(null);
  const built=useBuiltUnit(unit.us);
  const currentGuide=built?.content.learnerGuide??content?.learnerGuide;
  const [pendingGuide,setPendingGuide]=useState<UnitContent["learnerGuide"]>();
  const [pendingFile,setPendingFile]=useState<File>();
  const [busy,setBusy]=useState("");
  const [processingProgress,setProcessingProgress]=useState<number|null>(null);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const reportProgress=(done:number,total:number,label:string)=>{
    setProcessingProgress(total>0?Math.round(done/total*100):0);
    setBusy(`${label}: ${done}/${total} pages…`);
  };
  const convert=async(file?:File)=>{
    if(!file||busy)return;
    setPendingGuide(undefined);setPendingFile(undefined);setError("");setMessage("");
    const isHtml=/\.html?$/i.test(file.name);
    setProcessingProgress(0);
    setBusy(isHtml?"Reading Learner Guide HTML…":"Preparing Learner Guide PDF…");
    try{
      const guide=isHtml
        ?await importLearnerGuideHtml(file,"Learner Guide",(done,total)=>reportProgress(done,total,"Importing Learner Guide HTML"))
        :await importLearnerGuidePdf(file,(done,total)=>reportProgress(done,total,"Preparing Learner Guide PDF"));
      if(!guide.replica)throw new Error("The Learner Guide pages could not be prepared. The current guide is unchanged.");
      setPendingGuide(guide);setPendingFile(file);
      setProcessingProgress(null);
      await save(guide,file);
    }catch(reason){setError(reason instanceof Error?reason.message:`The Learner Guide ${isHtml?"HTML":"PDF"} could not be imported.`);}
    finally{setBusy("");setProcessingProgress(null);}
  };
  const save=async(preparedGuide=pendingGuide,sourceFile=pendingFile)=>{
    if(!preparedGuide||!sourceFile)return;
    setError("");setMessage("");
    try{
      const guide=structuredClone(preparedGuide);
      setBusy("Preparing the Learner Guide for publishing...");
      if(guide.replica)guide.replica.pages=await storeUnitReplicaPages(guide.replica.pages,(done,total)=>setBusy(total?`Uploading Learner Guide pages: ${done}/${total}`:"Preparing Learner Guide pages..."));
      validateUnitContent({lesson:[],exercises:[],assignments:[],quiz:[],learnerGuide:guide},false);
      const prefix=`shared/unitbuilder/${courseScopedUnit(unit.us)}`;
      setBusy("Saving the original Learner Guide...");
      const sourceDocument=await uploadFile(`${prefix}/source-documents`,sourceFile);
      const latest=readBuiltUnit(unit.us)??built;
      const next=structuredClone(latest?.content??content??{lesson:[],exercises:[],assignments:[],quiz:[]});
      next.learnerGuide=guide;
      // Uploads may take time; merge the guide into the newest content before saving.
      const latestBeforePublish=readBuiltUnit(unit.us)??latest;
      const publishedContent=structuredClone(latestBeforePublish?.content??next);
      publishedContent.learnerGuide=guide;
      const sourceDocuments={...(latestBeforePublish?.files.sourceDocuments??{}),learnerGuide:sourceDocument};
      await saveBuiltUnit(unit.us,{
        revision:crypto.randomUUID(),
        createdAt:new Date().toISOString(),
        source:latestBeforePublish?.source??"",
        content:publishedContent,
        files:{
          ...latestBeforePublish?.files,
          sourceDocuments,
        },
        aiUsed:guide.replica?.display==="digital"||(latestBeforePublish?.aiUsed??false),
        planSource:latestBeforePublish?.planSource,
      });
      onPublished?.(publishedContent);
      setPendingGuide(undefined);setPendingFile(undefined);
      setMessage(/\.html?$/i.test(sourceFile.name)
        ?"Learner Guide uploaded and published. It is now available in the Learner Guide tab."
        :"Learner Guide uploaded and published. The original PDF pages are now available in the Learner Guide tab.");
    }catch(reason){setError(unitBuilderError(reason,"The Learner Guide could not be saved. The current unit is unchanged."));}
    finally{setBusy("");}
  };
  const replaceAction = (<button type="button" className={uploadArea?"assessment-upload-area assessment-image-upload":iconOnly?"icon-btn learner-guide-replace-icon":"btn unit-import-button"} aria-label={iconOnly?"Replace learner guide PDF or HTML":undefined} title={iconOnly?"Replace learner guide PDF or HTML":undefined} disabled={!!busy} aria-busy={!!busy} onClick={()=>guideInput.current?.click()}
        onDragOver={event=>{if(uploadArea)event.preventDefault();}} onDrop={event=>{event.preventDefault();if(uploadArea&&!busy)void convert(event.dataTransfer.files?.[0]);}}>
        {uploadArea?<><img src="/images/checklist/learner-guide.svg" alt="" width="84" height="84" /><span className="assessment-image-copy"><strong>No learner guide has been uploaded</strong><small>Upload a PDF or HTML file to add the learner guide for this unit.</small><small>Choose a PDF or HTML file, or drop it here.</small></span><span className="assessment-image-action"><Icon name="upload" size={14}/>Upload learner guide</span></>:<><Icon name="upload" size={16}/><span>{iconOnly ? busy ? "Replacing guide…" : "Replace guide" : busy||(currentGuide?"Replace Learner Guide PDF or HTML":"Choose Learner Guide PDF or HTML")}</span></>}
      </button>);
  return <div className="learner-guide-upload">
    {!uploadArea && !iconOnly && <p>{currentGuide ? "Uploaded the wrong guide? Choose the correct PDF or page-based HTML file to replace it automatically. The current guide stays available until the replacement is published." : "Choose a PDF or a page-based HTML guide to upload and publish it automatically. PDF pages are preserved as supplied."}</p>}
    {currentGuide&&!iconOnly&&<p>Current guide: {built?.files.sourceDocuments?.learnerGuide?.name??currentGuide.sourceName??currentGuide.title}</p>}
    <div className="learner-guide-upload-actions">
      <input ref={guideInput} hidden aria-label="Upload Learner Guide PDF or HTML" type="file" accept="application/pdf,text/html,application/xhtml+xml,.pdf,.html,.htm" disabled={!!busy} onChange={event=>{const file=event.target.files?.[0];event.target.value="";void convert(file);}}/>
      {iconOnly && actionsTarget ? createPortal(replaceAction, actionsTarget) : replaceAction}
      {processingProgress!==null&&<div className="learner-guide-progress" role="progressbar" aria-label="Learner Guide file processing" aria-valuemin={0} aria-valuemax={100} aria-valuenow={processingProgress}>
        <svg viewBox="0 0 44 44" aria-hidden="true"><circle className="learner-guide-progress-track" cx="22" cy="22" r="18"/><circle className="learner-guide-progress-value" cx="22" cy="22" r="18" pathLength={100} strokeDasharray={`${processingProgress} 100`}/></svg>
        <span>{processingProgress}%</span>
      </div>}
    </div>
    {iconOnly&&busy&&<p role="status">{busy}</p>}
    {message&&<p role="status">{message}</p>}
    {error&&<p role="alert" className="auth-error">{error}</p>}
    {error&&pendingGuide?.replica?.pages[0]&&<div className="learner-guide-upload-preview">
      <strong>Preview · page 1 of {pendingGuide.replica.pages.length}</strong>
      <img src={pendingGuide.replica.pages[0].src} alt={`Learner Guide page 1 of ${pendingGuide.replica.pages.length}`} />
      <span>Publishing failed. Retry uploading and publishing these pages.</span>
    </div>}
    {error&&pendingGuide&&<button type="button" className="btn unit-guide-save" disabled={!!busy} onClick={()=>void save()}>{busy||"Retry publishing Learner Guide"}</button>}
  </div>;
}

/** Extract assessed activities once, review, then publish the editable workbook. */
export function LearnerWorkbookUpload({unit,content,targetTab,actionsTarget,active=true,uploadArea=false,onPublished}:{unit:UnitStandard;content?:UnitContent;targetTab?:{id:string;title:string};actionsTarget?:HTMLElement|null;active?:boolean;uploadArea?:boolean;onPublished?:(content:UnitContent)=>void}) {
  const uploadInput = useRef<HTMLInputElement>(null);
  const reviewRef = useRef<HTMLDivElement>(null);
  const built=useBuiltUnit(unit.us);
  const [pendingDocument,setPendingDocument]=useState<UnitContent["learnerWorkbook"]>();
  const [pendingWorkbook,setPendingWorkbook]=useState<UnitContent["workbook"]>();
  const [pendingFile,setPendingFile]=useState<File>();
  const [busy,setBusy]=useState("");
  const [progress,setProgress]=useState<number|null>(null);
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const readyForReview = !!pendingWorkbook;
  useEffect(() => {
    if (!active || !readyForReview) return;
    reviewRef.current?.scrollIntoView({ block: "nearest" });
    reviewRef.current?.focus({ preventScroll: true });
  }, [active, readyForReview]);
  const convert=async(file?:File,prepared?:UnitContent["learnerWorkbook"])=>{
    if(!file)return;
    if(!prepared){setPendingDocument(undefined);setPendingFile(file);}
    setPendingWorkbook(undefined);setError("");setMessage("");setProgress(0);
    try{
      setBusy("Reading the Assessment Instrument PDF...");
      const document=prepared??await importAssessmentGuidePdf(file,targetTab?.title??unit.title,(done,total)=>{setProgress(total?Math.round(done/total*40):0);setBusy(`Reading PDF: ${done}/${total} pages`);},unit.us);
      setPendingDocument(document);setPendingFile(file);setProgress(40);
      setBusy("AI is extracting workbook outcomes, activities and marks...");
      const response=await authenticatedApiFetch("/api/build-learner-workbook",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({unit,sourceText:document.sourceText,assessmentSection:targetTab?"summative":undefined,model:loadContentModel()}),signal:AbortSignal.timeout(120_000)});
      const result=await readApiJson(response,"The workbook generator");
      if(!response.ok||!result.workbook)throw new Error(result.error??"The workbook could not be generated.");
      const {workbook,renumberedTasks:locallyRenumbered}=parseAssessmentWorkbook(result.workbook,{requireSummativeMarks:true,assessmentSection:targetTab?"summative":undefined});
      if(targetTab){
        workbook.outcomes=workbook.outcomes.map(outcome=>({...outcome,id:`${targetTab.id}.${outcome.id}`,assessmentSection:"summative",questions:outcome.questions.map(question=>({...question,id:`${targetTab.id}.${question.id}`,assessmentSection:"summative"}))}));
      }
      validateUnitContent({lesson:[],exercises:[],assignments:[],quiz:[],workbook},false);
      setPendingDocument({...document,workbookTemplateBuilt:true});setPendingWorkbook(workbook);setPendingFile(file);setProgress(70);
      if(result.usage)void recordTokenUsage({us:unit.us,model:result.model??"gpt-4.1-mini",promptTokens:result.usage.input_tokens??0,completionTokens:result.usage.output_tokens??0,totalTokens:result.usage.total_tokens??0});
      const renumbered=Math.max(Number(result.renumberedTasks)||0,locallyRenumbered);
      setMessage(`${document.sourcePageCount??0} pages read. ${workbook.outcomes.length} outcomes and ${workbook.outcomes.reduce((total,outcome)=>total+outcome.questions.length,0)} activities ready to review.${renumbered?` ${renumbered} repeated task number${renumbered===1?" was":"s were"} assigned unique numbers so answers save separately.`:""}`);
    }catch(reason){setError(reason instanceof Error?reason.message:"The Assessment Instrument could not be generated.");}
    finally{setBusy("");}
  };
  const save=async()=>{
    if(!pendingDocument||!pendingWorkbook||!pendingFile||busy)return;
    setError("");setMessage("");
    try{
      setBusy("Publishing the Assessment Instrument...");
      const document=structuredClone(pendingDocument);
      validateUnitContent({lesson:[],exercises:[],assignments:[],quiz:[],learnerWorkbook:document,workbook:pendingWorkbook},false);
      const prefix=`shared/unitbuilder/${courseScopedUnit(unit.us)}${targetTab?`/tabs/${targetTab.id}`:""}`;
      setProgress(70);
      const sourceDocument=await uploadFile(`${prefix}/source-documents`,pendingFile,value=>setProgress(70+Math.round(value*.25)));
      setProgress(95);setBusy("Saving the editable Assessment Instrument...");
      const current=readBuiltUnit(unit.us)??built;
      const next=structuredClone(current?.content??content??{lesson:[],exercises:[],assignments:[],quiz:[]});
      if(targetTab){
        next.editableDocuments=[...(next.editableDocuments??[]).filter(item=>item.id!==targetTab.id),{id:targetTab.id,title:targetTab.title,sourceName:pendingFile.name,document,workbook:structuredClone(pendingWorkbook),sourceFile:sourceDocument}];
      }else{
        next.learnerWorkbook=document;next.workbook=structuredClone(pendingWorkbook);delete next.assessmentInstrumentDeleted;
      }
      const files=targetTab?{...current?.files}:{...current?.files,sourceDocuments:{...(current?.files.sourceDocuments??{}),learnerWorkbook:sourceDocument}};
      const revision=crypto.randomUUID();
      // Assessment publishing changes the unit revision, not its slides. Carry
      // the full edit overlay forward before exposing the new revision.
      const editId=current?`${unit.us}.built-${current.revision}`:unit.us;
      const editKey=`itss.lessonedits.${courseScopedUnit(editId)}`;
      const edits=await loadLessonEdits<LessonEdits>(editKey,{});
      await flushLessonEdits(`itss.lessonedits.${courseScopedUnit(`${unit.us}.built-${revision}`)}`,cachedLessonEdits(editKey,edits));
      await saveBuiltUnit(unit.us,{revision,createdAt:new Date().toISOString(),source:current?.source??"",content:next,files,aiUsed:true,planSource:current?.planSource});
      onPublished?.(next);
      setProgress(100);setPendingDocument(undefined);setPendingWorkbook(undefined);setPendingFile(undefined);setMessage(`${targetTab?.title??"Assessment Instrument"} published. It is now available and editable in this tab.`);
    }catch(reason){setError(`Publishing stopped before changing the course. ${unitBuilderError(reason,"The Assessment Instrument could not be published. The current unit is unchanged.")}`);}
    finally{setBusy("");}
  };
  const updateOutcome=(id:string,patch:Partial<WorkbookOutcome>)=>setPendingWorkbook(current=>current?{...current,outcomes:current.outcomes.map(outcome=>outcome.id===id?{...outcome,...patch}:outcome)}:current);
  const updateQuestion=(outcomeId:string,questionId:string,patch:Partial<WorkbookQuestion>)=>setPendingWorkbook(current=>current?{...current,outcomes:current.outcomes.map(outcome=>outcome.id===outcomeId?{...outcome,questions:outcome.questions.map(question=>question.id===questionId?{...question,...patch}:question)}:outcome)}:current);
  const outcomes=pendingWorkbook?.outcomes??[];
  return <div className="learner-guide-upload learner-workbook-upload" aria-busy={!!busy}>
    {progress!==null&&<div className="assessment-live-progress">
      <div className="assessment-live-progress-heading" role="status">
        <span>{error?"Processing paused":progress===100?"Published":busy||"Ready to review"}</span>
        <strong>{progress}%</strong>
      </div>
      <div className="assessment-live-progress-track" role="progressbar" aria-label="Assessment processing"
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
        <span style={{width:`${progress}%`}} />
      </div>
      <ol className="assessment-live-stages" aria-label="Processing stages">
        {[{label:"Read PDF",start:0,end:40},{label:"Extract",start:40,end:70},{label:"Publish",start:70,end:100}].map((stage,index)=><li key={stage.label}
          className={progress>=stage.end?"complete":progress>=stage.start?"active":""} aria-current={progress>=stage.start&&progress<stage.end?"step":undefined}>
          <span className="assessment-stage-number">{progress>=stage.end?<Icon name="check" size={12}/>:index+1}</span>{stage.label}
        </li>)}
      </ol>
    </div>}
    <input hidden ref={uploadInput} aria-label={`Upload ${targetTab?.title??"Assessment Instrument"} PDF`} type="file" accept="application/pdf,.pdf" disabled={!!busy} onChange={event=>{const file=event.target.files?.[0];event.target.value="";void convert(file);}}/>
    {active && uploadArea && !readyForReview && progress !== 100 && <button type="button" className="assessment-upload-area assessment-image-upload" disabled={!!busy}
      onClick={()=>uploadInput.current?.click()} onDragOver={event=>event.preventDefault()}
      onDrop={event=>{event.preventDefault();if(!busy)void convert(event.dataTransfer.files?.[0]);}}>
      <img src="/images/checklist/summative.svg" alt="" width="84" height="84" /><span className="assessment-image-copy"><strong>No assessment instrument has been uploaded</strong><small>Upload a PDF to add the assessment instrument for this unit.</small><small>Choose a PDF or drop it here. Up to 20 MB.</small></span><span className="assessment-image-action"><Icon name="upload" size={14}/>Upload assessment instrument</span>
    </button>}
    {active && !uploadArea && (() => {
      const action = <button type="button" className="assessment-upload-icon" disabled={!!busy} aria-busy={!!busy}
        aria-label={`Upload ${targetTab?.title??"Assessment Instrument"} PDF`} title={`Upload ${targetTab?.title??"Assessment Instrument"} PDF (up to 20 MB)`}
        onClick={()=>uploadInput.current?.click()}><Icon name="upload" size={17}/><span className="unit-tool-upload-copy">Upload assessment</span></button>;
      return actionsTarget ? createPortal(action, actionsTarget) : action;
    })()}
    {outcomes.length>0&&<div className="assessment-upload-review" ref={reviewRef} tabIndex={-1} aria-label="Review extracted activities">
      <h3>Review activities</h3><p>Check the questions and marks before publishing.</p>
      {outcomes.map(outcome=><section key={outcome.id}>
        <h4><span className="assessment-review-section-label">{outcome.assessmentSection === "summative" ? "Summative assessment · " : ""}Outcome {outcome.specificOutcome}</span>
          <input className="assessment-review-title" aria-label={`Specific outcome ${outcome.specificOutcome} title`} value={outcome.title} disabled={!!busy} onChange={event=>updateOutcome(outcome.id,{title:event.target.value})}/>
        </h4>
        {outcome.learningOutcomes.length>0&&<details className="assessment-review-learning"><summary>Learning outcomes <span>({outcome.learningOutcomes.length})</span></summary><ol>{outcome.learningOutcomes.map((point,index)=><li key={index}>
          <textarea aria-label={`Specific outcome ${outcome.specificOutcome} learning outcome ${index+1}`} rows={2} value={point} disabled={!!busy} onChange={event=>updateOutcome(outcome.id,{learningOutcomes:outcome.learningOutcomes.map((item,i)=>i===index?event.target.value:item)})}/>
        </li>)}</ol></details>}
        <div className="assessment-upload-table" role="region" aria-label={`Outcome ${outcome.specificOutcome} questions`} tabIndex={0}><table><thead><tr><th scope="col">Task</th><th scope="col">Question</th><th scope="col">Marks</th></tr></thead><tbody>{outcome.questions.map(question=><tr key={question.id}>
          <td><input aria-label={`Task ${question.task} label`} value={question.sourceLabel??question.task} disabled={!!busy} onChange={event=>updateQuestion(outcome.id,question.id,{sourceLabel:event.target.value})}/></td>
          <td><textarea aria-label={`Task ${question.task} question`} rows={Math.max(2,question.text.split("\n").length)} value={question.text} disabled={!!busy} onChange={event=>updateQuestion(outcome.id,question.id,{text:event.target.value})}/></td>
          <td><input aria-label={`Task ${question.task} marks`} type="number" min={0} step="any" value={Number.isNaN(question.marks)?"":question.marks} disabled={!!busy} onChange={event=>updateQuestion(outcome.id,question.id,{marks:event.target.valueAsNumber})}/></td>
        </tr>)}</tbody></table></div>
      </section>)}
    </div>}
    {message&&<p role="status" className="assessment-upload-status">{message}</p>}{error&&<p role="alert" className="auth-error">{error}</p>}
    {error&&pendingFile&&!pendingWorkbook&&<button type="button" className="btn" disabled={!!busy} onClick={()=>void convert(pendingFile,pendingDocument)}>{pendingDocument?"Retry generation":"Retry reading PDF"}</button>}
    {pendingWorkbook&&<button type="button" className="btn solid unit-guide-save" disabled={!!busy} onClick={()=>void save()}>{busy?"Publishing...":`Publish ${targetTab?.title??"Assessment Instrument"}`}</button>}
  </div>;
}

/** Replace only the lesson plan of a built unit from pasted facilitator notes. */
export function LessonPlanBuilder({unit,content}:{unit:UnitStandard;content?:UnitContent}) {
  const built=useBuiltUnit(unit.us);
  const [open,setOpen]=useState(false);
  const [planSource,setPlanSource]=useState("");
  const [loaded,setLoaded]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [fileName,setFileName]=useState("");
  const [preview,setPreview]=useState<UnitContent["lessonPlan"]>(undefined);
  useEffect(()=>{
    if(!built||loaded===built.revision)return;
    setPlanSource(built.planSource??"");
    setLoaded(built.revision);
  },[built?.revision,built?.planSource,loaded]);
  const base=content??built?.content;
  if(!built||!base)return null;
  const planStats=(plan:NonNullable<UnitContent["lessonPlan"]>)=>{
    const rows=plan.sections.flatMap(section=>section.rows);
    const minutes=rows.reduce((total,row)=>total+(parseInt(row.time??"",10)||0),0);
    return `${plan.sections.length} section${plan.sections.length===1?"":"s"} · ${rows.length} activities · ${Math.floor(minutes/60)} h ${minutes%60} min`;
  };
  const parsePlan=()=>{
    const text=planSource.trim();
    if(!text)throw new Error("Paste the lesson plan content first.");
    if(text.length>MAX_LESSON_PLAN_LENGTH)throw new Error("Shorten the lesson plan content (maximum 40,000 characters).");
    const plan=lessonPlanFromSource(unit,text);
    if(!plan)throw new Error('No lesson plan activities were found. Start each activity on its own line, for example "20 min | Meet, Greet & Seat".');
    return plan;
  };
  const save=async()=>{
    setError("");setMessage("");
    try{
      const plan=parsePlan();
      await publishUnitPart(unit,built,{...structuredClone(base),lessonPlan:plan},setBusy,{planSource:planSource.trim()});
      setPreview(undefined);setMessage(`Lesson plan saved — ${planStats(plan)}. The previous version stays restorable from the builder.`);setOpen(false);
    }catch(e){setError(unitBuilderError(e,"The lesson plan could not be saved. The current plan is unchanged."));}
    finally{setBusy("");}
  };
  return <section className="unit-builder">
    {!open && <div className="unit-builder-bar">
      <button type="button" className="btn ghost" disabled={!!busy} onClick={()=>{setOpen(!open);setError("");setPreview(undefined);}}><Icon name="presenter" size={16}/>{open?"Close lesson plan builder":"Build lesson plan from notes"}</button>
    </div>}
    {open&&<div className="unit-builder-panel">
      <h2>Lesson plan · US {unit.us}</h2>
      <p>Paste the facilitator schedule for this unit. It replaces the plan below exactly as written — the rest of the unit is untouched.</p>
      <div className="unit-settings-card">
        <EditingTools active title="Import lesson plan">
        <div className="unit-settings-row"><div className="unit-settings-copy"><strong>Import lesson plan</strong><span>{fileName||"TXT, Markdown, PDF, DOCX or PPTX"}</span></div>
          <label className="unit-import-button"><span>Choose file</span><input aria-label="Import lesson plan" type="file" accept=".txt,.md,.pdf,.docx,.pptx" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Reading lesson plan document…");setError("");try{setPlanSource(await importUnitSource(file));setFileName(file.name);setPreview(undefined);}catch(err){setError(String(err));}finally{setBusy("");}}}/></label>
        </div>
        </EditingTools>
        <label className="unit-source-field"><strong>Lesson plan content</strong><span>Import the Word (.docx) or PDF facilitator guide — the Time / Activity / Resources table is read row by row, including bulleted steps and resource cells such as “LM p4-6”. You can also paste straight from Word. Otherwise start each activity on a new line with its time (“20 min | Meet, Greet &amp; Seat” or “09:00 – 09:20 Meet, Greet &amp; Seat”), and use “# ” for a section heading.</span><textarea rows={12} value={planSource} maxLength={MAX_LESSON_PLAN_LENGTH} disabled={!!busy} onChange={e=>{setPlanSource(e.target.value);setPreview(undefined);}} placeholder={"Title: Facilitator Preparation\nDate: Friday, 17 July 2026\nVenue: Investec, Sandton\nFacilitator: Andre Snell\nPrep:\n- Study the notes in this lesson plan before class.\n\n# Unit Standard "+unit.us+"\n09:00 – 09:20 | Meet, Greet & Seat\nLearners sign the class register and settle.\nResources: Class Register, LM p1\n\n45 min | Introduction — Facilitator & Class\n- Read through the learner material and facilitate discussion.\nResources: LM p4\n\n10 min | Break"}/></label>
      </div>
      {preview&&<div className="unit-confirm">
        <strong>{preview.title}</strong> — {planStats(preview)}
        <ul className="plan-preview">{preview.sections.map((section,index)=><li key={index}>{section.heading??"Session set-up"}: {section.rows.map(row=>`${row.time?`${row.time} · `:""}${row.title}`).join(" • ")}</li>)}</ul>
      </div>}
      <EditingTools active title={`Lesson plan ${unit.us}`}>
      <button type="button" className="btn ghost" disabled={!!busy||!planSource.trim()} onClick={()=>{setError("");setMessage("");try{setPreview(parsePlan());}catch(e){setPreview(undefined);setError(e instanceof Error?e.message:String(e));}}}>Preview plan</button>
      <button type="button" className="btn unit-build-action" disabled={!!busy||!planSource.trim()} aria-busy={!!busy} onClick={()=>void save()}><span>{busy?"Saving…":"Save lesson plan"}</span></button>
      <button type="button" className="btn ghost" disabled={!!busy} onClick={()=>{setOpen(false);setPreview(undefined);}}>Close</button>
      {error&&<p role="alert" className="auth-error">{error}</p>}
      </EditingTools>
    </div>}
    {busy&&<p role="status">{busy}</p>}{message&&<p role="status">{message}</p>}{!open&&error&&<p role="alert" className="auth-error">{error}</p>}
  </section>;
}

/** Replace only the logbook of a built unit from a pasted, imported or photographed logbook form. */
export function LogbookBuilder({unit,content}:{unit:UnitStandard;content?:UnitContent}) {
  const built=useBuiltUnit(unit.us);
  const [open,setOpen]=useState(false);
  const [source,setSource]=useState("");
  const [busy,setBusy]=useState("");
  const [error,setError]=useState("");
  const [message,setMessage]=useState("");
  const [fileName,setFileName]=useState("");
  const [preview,setPreview]=useState<LogbookSpec|undefined>(undefined);
  const base=content??built?.content;
  if(!built||!base)return null;
  const parse=()=>{
    const text=source.trim();
    if(!text)throw new Error("Paste or import the logbook content first.");
    if(text.length>MAX_LOGBOOK_SOURCE_LENGTH)throw new Error("Shorten the logbook content (maximum 40,000 characters).");
    const spec=logbookFromSource(unit,text);
    if(!spec)throw new Error('No numbered logbook checklist rows could be identified. Add one activity per line, for example "1. Explain the purpose of a cost/benefit analysis.", or import a table with a number and activity description in each row.');
    return spec;
  };
  const readImages=async(files:FileList|null)=>{
    const selected=Array.from(files??[]).filter(file=>file.type.startsWith("image/"));
    if(!selected.length)return;
    if(selected.length>8){setError("Upload up to 8 logbook images at a time.");return;}
    setError("");setMessage("");setBusy(selected.length===1?"Reading logbook image…":"Reading logbook images…");
    try{
      const images=await Promise.all(selected.map(logbookImageDataUrl));
      const token=(await supabase?.auth.getSession())?.data.session?.access_token;
      const response=await fetch("/api/extract-logbook-image",{method:"POST",headers:{"Content-Type":"application/json",...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify({images,model:loadContentModel()})});
      const result=await readApiJson(response,"The logbook reading service");
      if(!response.ok)throw new Error(result.error??"The logbook image could not be read.");
      setSource(current=>[current.trim(),String(result.text??"").trim()].filter(Boolean).join("\n\n"));
      setFileName(selected.map(file=>file.name).join(", "));setPreview(undefined);
      setMessage("Logbook image read. Check the extracted content, then preview or save.");
    }catch(e){setError(e instanceof Error?e.message:"The logbook image could not be read.");}
    finally{setBusy("");}
  };
  const save=async()=>{
    setError("");setMessage("");
    try{
      const spec=parse();
      await publishUnitPart(unit,built,{...structuredClone(base),logbook:spec},setBusy);
      setPreview(undefined);setMessage(`Logbook saved — ${logbookStats(spec)}. The previous version stays restorable from the builder.`);setOpen(false);
    }catch(e){setError(unitBuilderError(e,"The logbook could not be saved. The current logbook is unchanged."));}
    finally{setBusy("");}
  };
  return <section className="unit-builder logbook-builder">
    {!open && <div className="unit-builder-bar">
      <button type="button" className="btn ghost" disabled={!!busy} onClick={()=>{setOpen(!open);setError("");setMessage("");setPreview(undefined);}}><Icon name="book" size={16}/>{open?"Close logbook builder":"Build logbook from notes"}</button>
    </div>}
    {open&&<div className="unit-builder-panel logbook-builder-panel">
      <header className="logbook-builder-heading">
        <h2>Build logbook · US {unit.us}</h2>
        <p>Import a form or paste its content, review the preview, then save. This updates the logbook structure only; learners’ saved entries and the rest of the unit stay unchanged.</p>
      </header>
      <section className="logbook-import-card" aria-label="Import logbook content">
        <div className="logbook-import-copy">
          <strong>1. Start with an existing form</strong>
          <span>Upload a DOCX, PDF, PPTX or text file, or read up to 8 logbook page images.</span>
          {fileName&&<span className="logbook-file-name">Selected: {fileName}</span>}
        </div>
        <div className="logbook-import-actions">
          <label className="unit-import-button"><span>Choose a document</span><input aria-label="Import logbook document" type="file" accept=".txt,.md,.pdf,.docx,.pptx" disabled={!!busy} onChange={async e=>{const file=e.target.files?.[0];e.target.value="";if(!file)return;setBusy("Reading logbook document…");setError("");setMessage("");try{setSource(await importUnitSource(file));setFileName(file.name);setPreview(undefined);}catch(err){setError(String(err));}finally{setBusy("");}}}/></label>
          <label className="unit-import-button"><span>Read page images</span><input aria-label="Read logbook page images" type="file" accept="image/*" multiple disabled={!!busy} onChange={e=>{const files=e.target.files;void readImages(files).finally(()=>{e.target.value="";});}}/></label>
        </div>
      </section>
      <label className="unit-source-field logbook-source-field">
        <strong>2. Review or edit the logbook content</strong>
        <span>Paste the form below or edit the imported text. Include headings for the sections you want in the logbook.</span>
        <textarea aria-label="Logbook content" rows={18} value={source} maxLength={MAX_LOGBOOK_SOURCE_LENGTH} disabled={!!busy} onChange={e=>{setSource(e.target.value);setPreview(undefined);}}/>
      </label>
      {preview&&<div className="unit-confirm">
        <strong>3. Preview: {preview.assignmentTitle}</strong> — {logbookStats(preview)}
        <ul className="plan-preview">
          <li>Project: {preview.project.time?`${preview.project.time} · `:""}{preview.project.title}{preview.project.resource?` · ${preview.project.resource}`:""}</li>
          <li>Knowledge questions: {preview.knowledgeQuestions.map((row,index)=>`${index+1}. ${row.text}`).join(" • ")}</li>
          <li>Practical activities: {preview.practicalActivities.map((row,index)=>`${preview.knowledgeQuestions.length+index+1}. ${row.text}`).join(" • ")||"—"}</li>
          <li>Workplace activities: {preview.workplaceActivities.join(" • ")||"—"}</li>
          <li>Other activities: {preview.otherActivities.map(item=>item.activity).join(" • ")||"—"}</li>
          <li>Project checklist: {preview.projectChecklist.map(item=>`${item.no}. ${item.name}`).join(" • ")}</li>
        </ul>
      </div>}
      {error&&<p role="alert" className="auth-error logbook-builder-error">{error}</p>}
      <div className="logbook-editor-actions">
        <button type="button" className="btn ghost" disabled={!!busy||!source.trim()} onClick={()=>{setError("");setMessage("");try{setPreview(parse());}catch(e){setPreview(undefined);setError(e instanceof Error?e.message:String(e));}}}>Preview logbook</button>
        <button type="button" className="btn unit-build-action logbook-save" disabled={!!busy||!source.trim()} aria-busy={!!busy} onClick={()=>void save()}><span>{busy?"Saving…":"Save logbook"}</span></button>
        <button type="button" className="btn ghost" disabled={!!busy} onClick={()=>{setOpen(false);setPreview(undefined);}}>Close</button>
      </div>
    </div>}
    {busy&&<p role="status">{busy}</p>}{message&&<p role="status">{message}</p>}{!open&&error&&<p role="alert" className="auth-error">{error}</p>}
  </section>;
}

export function BuiltUnitDownloads({us,staff,onSaveChanges,savingChanges=false}:{us:string;staff:boolean;onSaveChanges?:()=>Promise<void>;savingChanges?:boolean}){
  const built=useBuiltUnit(us);
  const pdfRef=useRef<HTMLInputElement|null>(null);
  const editableRef=useRef<HTMLInputElement|null>(null);
  const [error,setError]=useState("");
  const [busy,setBusy]=useState("");
  const [message,setMessage]=useState("");
  const [confirmRemove,setConfirmRemove]=useState(false);
  const [uploadPct,setUploadPct]=useState<number|null>(null);
  const [materialUrl,setMaterialUrl]=useState<string|null>(null);
  const [materialError,setMaterialError]=useState("");
  const isPdf=(doc?:PoeDoc)=>!!doc&&(/\.pdf$/i.test(doc.name)||doc.type.includes("pdf"));
  const isEditable=(doc?:PoeDoc)=>!!doc&&(/\.(ppt|pptx)$/i.test(doc.name)||doc.type.includes("presentation"));
  const displayMaterial=isPdf(built?.files.material)?built?.files.material:undefined;
  // `files.pptx` is the generated unit export, not an uploaded presentation.
  // Falling back to it here made a removed presentation immediately reappear.
  const editableMaterial=built?.files.materialEditable??(isEditable(built?.files.material)?built?.files.material:undefined);
  useEffect(()=>{
    let cancelled=false;
    setMaterialUrl(null);
    setMaterialError("");
    if(displayMaterial) void getFileUrl(displayMaterial).then(url=>{ if(!cancelled) { setMaterialUrl(url); if(!url) setMaterialError("The presentation file is unavailable."); } }).catch(error=>{if(!cancelled) setMaterialError(error instanceof Error ? error.message : "The presentation could not be opened.");});
    return()=>{cancelled=true;};
  },[displayMaterial?.path,displayMaterial?.data,displayMaterial?.uploadedAt]);
  if(!built)return null;
  const saveMaterial=async(next:{material?:PoeDoc;materialEditable?:PoeDoc})=>{
    // Replacing course-material files must not create a content revision.
    // Slide edits are keyed by the built revision, so changing it for a file
    // upload can detach the visible edits just before the user presses Save.
    const editKey=`itss.lessonedits.${courseScopedUnit(`${us}.built-${built.revision}`)}`;
    const edits=await loadLessonEdits<LessonEdits>(editKey,cachedLessonEdits(editKey,{}));
    await flushLessonEdits(editKey,edits);
    await saveBuiltUnit(us,{revision:built.revision,createdAt:new Date().toISOString(),source:built.source,content:built.content,files:{...built.files,...next},aiUsed:built.aiUsed,planSource:built.planSource});
  };
  const onPdf=async(file:File|undefined)=>{
    if(!file)return;
    if(file.size>10*1024*1024){setError("PDF presentations must be 10 MB or smaller.");return;}
    if(!/\.pdf$/i.test(file.name)&&!file.type.includes("pdf")){setError("Upload a PDF export for the displayed course material. Upload the editable PowerPoint separately.");return;}
    setError("");setMessage("");setBusy("Uploading course material...");setUploadPct(0);
    try{
      const doc=await uploadFile(`shared/unitbuilder/${courseScopedUnit(us)}/material`,file,setUploadPct);
      await saveMaterial({material:doc,materialEditable:editableMaterial});
      setMessage("Course material saved without rebuilding the unit files.");
    }catch(e){setError(e instanceof Error?e.message:"The course material could not be uploaded.");}
    finally{setBusy("");setUploadPct(null);}
  };
  const onEditable=async(file:File|undefined)=>{
    if(!file)return;
    if(!/\.(ppt|pptx)$/i.test(file.name)&&!file.type.includes("presentation")){setError("Upload the editable slides as a PowerPoint file (.ppt or .pptx).");return;}
    setError("");setMessage("");setBusy("Uploading editable slides...");setUploadPct(0);
    try{
      const doc=await uploadFile(`shared/unitbuilder/${courseScopedUnit(us)}/material`,file,setUploadPct);
      await saveMaterial({material:displayMaterial,materialEditable:doc});
      setMessage("PowerPoint saved without rebuilding the unit files.");
    }catch(e){setError(e instanceof Error?e.message:"The editable slides could not be uploaded.");}
    finally{setBusy("");setUploadPct(null);}
  };
  const removeMaterial=async()=>{
    if(busy)return;
    const paths=Array.from(new Set([displayMaterial?.path,editableMaterial?.path].filter((path):path is string=>!!path)));
    setConfirmRemove(false);setError("");setMessage("");setBusy("Removing presentation...");
    try{
      await saveMaterial({material:undefined,materialEditable:undefined});
      await Promise.all(paths.map(path=>deleteFile(path)));
      setMaterialUrl(null);
      setMessage("Presentation removed.");
    }catch(e){setError(e instanceof Error?e.message:"The presentation could not be removed.");}
    finally{setBusy("");}
  };
  return <PresentationPanel unitCode={us} title={displayMaterial?.name} actions={staff && <button type="button" className="presentation-upload-button" disabled={!!busy} onClick={()=>pdfRef.current?.click()}>
    <Icon name="upload" size={16}/>{displayMaterial?"Replace presentation":"Upload presentation (.pdf)"}
  </button>} toolbar={<>
    {displayMaterial&&<button type="button" className="btn ghost sm" onClick={()=>void downloadDoc(displayMaterial).catch(()=>setError("The file could not be downloaded. Please retry."))}><Icon name="download" size={15}/>Download PDF</button>}
    {staff&&displayMaterial&&onSaveChanges&&<button type="button" className="btn ghost sm" disabled={!!busy||savingChanges} onClick={()=>{setError("");setMessage("");void onSaveChanges().then(()=>setMessage("Changes saved.")).catch(e=>setError(e instanceof Error?e.message:"The changes could not be saved."));}}><Icon name="save" size={15}/>{savingChanges?"Saving changes...":"Save changes"}</button>}
    {staff&&(displayMaterial||editableMaterial)&&<button type="button" className="btn ghost sm danger-text" disabled={!!busy} onClick={()=>setConfirmRemove(true)}><Icon name="trash" size={15}/>Remove presentation</button>}
  </>}>
    <input ref={pdfRef} type="file" hidden accept=".pdf,application/pdf" onChange={e=>{const file=e.target.files?.[0];e.target.value="";void onPdf(file);}}/>
    <input ref={editableRef} type="file" hidden accept=".ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation" onChange={e=>{const file=e.target.files?.[0];e.target.value="";void onEditable(file);}}/>
    {uploadPct!==null&&<div className="upload-progress plan-upload-progress" role="progressbar" aria-label="Presentation upload" aria-valuemin={0} aria-valuemax={100} aria-valuenow={uploadPct}><div className="track"><div className="fill" style={{width:`${uploadPct}%`}}/></div><span className="pct">Uploading {uploadPct}%</span></div>}
    {displayMaterial?(materialUrl?<SlideViewer src={materialUrl} allowDownload={staff}/>:materialError?<p role="alert">{materialError}</p>:<LoadingIndicator label="Loading presentation…" />):<PresentationEmptyState staff={staff} hasSource={!!editableMaterial}/>}
    {(staff||editableMaterial)&&<PresentationSource>
      {editableMaterial&&<><span>{editableMaterial.name}</span><button type="button" className="btn ghost sm" onClick={()=>void downloadDoc(editableMaterial).catch(()=>setError("The PowerPoint could not be downloaded. Please retry."))}><Icon name="download" size={15}/>Download PowerPoint</button></>}
      {staff&&<button type="button" className="btn ghost sm" disabled={!!busy} onClick={()=>editableRef.current?.click()}><Icon name="upload" size={15}/>{editableMaterial?"Replace source (.pptx)":"Add source (.pptx)"}</button>}
    </PresentationSource>}
    {(busy||message)&&<p role="status">{busy||message}</p>}{error&&<p role="alert" className="auth-error">{error}</p>}
    {confirmRemove&&<ConfirmModal title="Remove presentation?" message="Delete the uploaded presentation PDF and its optional PowerPoint source from this unit? This cannot be undone." confirmLabel="Remove presentation" danger busy={!!busy} onCancel={()=>setConfirmRemove(false)} onConfirm={()=>void removeMaterial()}/>}
  </PresentationPanel>;
}
