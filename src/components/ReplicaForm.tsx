import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactElement, type ReactNode, type RefObject } from "react";
import { FitSheet } from "./FitSheet";
import { AnnotationLayer, annotationAt, FillSignBar, SignatureDialog, type FillSign } from "./FillSign";
import { CHOICE_FIELD_TYPES, replicaDateGroups, type FormAnswer, type FormAnswers, type FormBox, type FormDefinition, type FormField, type PageLayer, type ReplicaDateGroup } from "../lib/formSchema";

/** Editing hooks for the form builder: move/resize boxes, draw a box for a
 *  field that has none yet. Absent for learners filling the form in. */
export interface ReplicaAdjust {
  /** optionIndex -1 = the field's own box, otherwise one option's tick box */
  onBox: (fieldId: string, optionIndex: number, box: FormBox) => void;
  /** field waiting for a box to be drawn on a page */
  armed: string | null;
  onDraw: (fieldId: string, page: number, box: FormBox) => void;
}

/** Builder editing of the rebuilt page's printed text ("" removes the run). */
export type LayerTextEdit = (page: number, index: number, text: string) => void;

/** A field that appears somewhere on the page images. */
export function isPlaced(field: FormField): boolean {
  return !!field.placement && (!!field.placement.box || field.placement.options.some(Boolean));
}

/** A field whose every answer spot is on the pages: its box, or for a choice
 *  field a tick box per option (or a box to hold the loose ones). Anything
 *  less is also listed under the pages so no answer is lost. */
export function isFullyPlaced(field: FormField): boolean {
  if (!isPlaced(field)) return false;
  const placement = field.placement!;
  if (!CHOICE_FIELD_TYPES.includes(field.type) || placement.box) return true;
  return field.options.every((_, index) => placement.options[index]);
}

const PAGE_WIDTH = 1000;
const MIN_BOX = 0.006;

const boxStyle = (box: FormBox, extra?: CSSProperties): CSSProperties => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
  // type sized to the box: 62% of its height, but never wider than the page allows
  fontSize: `min(2.1cqw, ${(box.h * 62).toFixed(2)}cqh)`,
  ...extra,
});

/**
 * The uploaded pages themselves, with the fields laid over the exact boxes
 * they were bound to — the digital form is the paper form.
 */
export function ReplicaForm({ definition, answers, onChange, errors = {}, adjust, fill, onLayerText, readOnlyFields }: {
  definition: FormDefinition;
  answers: FormAnswers;
  onChange: (fieldId: string, value: FormAnswer) => void;
  errors?: Record<string, string>;
  adjust?: ReplicaAdjust;
  /** Acrobat-style marks anywhere on the page */
  fill?: FillSign;
  /** builder: printed text of the rebuilt page is editable in place */
  onLayerText?: LayerTextEdit;
  readOnlyFields?: readonly string[];
}) {
  const prefix = useId();
  const fields = definition.sections.flatMap(section => section.fields);
  const dates = replicaDateGroups(fields, definition.pages);
  // a signature tool click waits for the signature dialog the first time
  const [pendingSignature, setPendingSignature] = useState<{ page: number; x: number; y: number; ratio: number } | null>(null);
  const place = (page: number, x: number, y: number, ratio: number) => {
    if (!fill || fill.disabled) return;
    const tool = fill.tool ?? (fill.clickToType ? "text" : null);
    if (!tool) return;
    if (tool === "signature" && !fill.signature) { setPendingSignature({ page, x, y, ratio }); return; }
    const mark = { ...annotationAt(tool, x, y, ratio), page, ...(tool === "signature" ? fill.signature : {}) };
    fill.onChange([...fill.annotations, mark]);
    fill.setSelected(mark.id);
    // symbols keep the tool for the next box; text and signatures are placed one at a time
    if (tool === "text" || tool === "signature") fill.setTool(null);
  };
  return (
    <div className={`srf-wrap paper-form-wrap replica-wrap${fill?.clickToType ? " replica-direct-entry" : ""}${adjust ? " replica-adjust" : ""}${fill?.tool ? " replica-placing" : ""}${onLayerText ? " replica-editing-text" : ""}`}>
      {fill && !fill.clickToType && <FillSignBar fill={fill} />}
      {definition.pages.map((page, index) => (
        <FitSheet width={PAGE_WIDTH} key={index}>
          <ReplicaPage
            page={index + 1}
            src={page.src}
            layer={definition.display === "digital" ? page.layer : undefined}
            ratio={page.width / page.height}
            title={definition.title}
            fields={fields.filter(field => isPlaced(field) && field.placement!.page === index + 1)}
            dates={dates.filter(group => group.year.placement!.page === index + 1)}
            prefix={prefix}
            answers={answers}
            errors={errors}
            onChange={onChange}
            adjust={adjust}
            fill={fill}
            onPlace={place}
            onLayerText={onLayerText}
            readOnlyFields={readOnlyFields}
          />
        </FitSheet>
      ))}
      {pendingSignature && fill && (
        <SignatureDialog
          onCancel={() => { setPendingSignature(null); fill.setTool(null); }}
          onApply={signature => {
            fill.setSignature(signature);
            const { page, x, y, ratio } = pendingSignature;
            setPendingSignature(null);
            const mark = { ...annotationAt("signature", x, y, ratio), page, ...signature };
            fill.onChange([...fill.annotations, mark]);
            fill.setSelected(mark.id);
            fill.setTool(null);
          }}
        />
      )}
    </div>
  );
}

/** Pointer deltas arrive in screen pixels; the sheet may be scaled down. */
function pageFraction(element: HTMLElement, clientX: number, clientY: number): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  return {
    x: Math.min(1, Math.max(0, (clientX - rect.left) / rect.width)),
    y: Math.min(1, Math.max(0, (clientY - rect.top) / rect.height)),
  };
}

const clampBox = (box: FormBox): FormBox => {
  const w = Math.min(Math.max(box.w, MIN_BOX), 1);
  const h = Math.min(Math.max(box.h, MIN_BOX), 1);
  const x = Math.min(Math.max(box.x, 0), 1 - w);
  const y = Math.min(Math.max(box.y, 0), 1 - h);
  const round = (v: number) => Math.round(v * 10000) / 10000;
  return { x: round(x), y: round(y), w: round(w), h: round(h) };
};

function ReplicaPage({ page, src, layer, ratio, title, fields, dates, prefix, answers, errors, onChange, adjust, fill, onPlace, onLayerText, readOnlyFields }: {
  page: number;
  src: string;
  layer?: PageLayer;
  ratio: number;
  title: string;
  fields: FormField[];
  dates: ReplicaDateGroup[];
  prefix: string;
  answers: FormAnswers;
  errors: Record<string, string>;
  onChange: (fieldId: string, value: FormAnswer) => void;
  adjust?: ReplicaAdjust;
  fill?: FillSign;
  onPlace: (page: number, x: number, y: number, ratio: number) => void;
  onLayerText?: LayerTextEdit;
  readOnlyFields?: readonly string[];
}) {
  const pageRef = useRef<HTMLDivElement>(null);
  const dateIds = new Set(dates.flatMap(group => [group.year.id, group.month.id, group.day.id]));
  const drawing = useRef<{ fieldId: string; start: { x: number; y: number } } | null>(null);
  const onPaper = (target: EventTarget | null, current: HTMLElement) => target === current || (target as HTMLElement).tagName === "IMG" || (target as HTMLElement).classList?.contains("rp-layer");

  // a click on bare paper places the active mark, or drops the selection
  const clickPaper = (event: ReactMouseEvent<HTMLDivElement>) => {
    if (!fill || !pageRef.current || !onPaper(event.target, event.currentTarget)) return;
    if (fill.tool || fill.clickToType) {
      const point = pageFraction(pageRef.current, event.clientX, event.clientY);
      onPlace(page, point.x, point.y, ratio);
    } else {
      fill.setSelected(null);
    }
  };

  const startDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!adjust?.armed || !pageRef.current || !onPaper(event.target, event.currentTarget)) return;
    event.preventDefault();
    drawing.current = { fieldId: adjust.armed, start: pageFraction(pageRef.current, event.clientX, event.clientY) };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
  };
  const endDraw = (event: ReactPointerEvent<HTMLDivElement>) => {
    const draw = drawing.current;
    if (!draw || !pageRef.current || !adjust) return;
    drawing.current = null;
    const end = pageFraction(pageRef.current, event.clientX, event.clientY);
    const box = clampBox({ x: Math.min(draw.start.x, end.x), y: Math.min(draw.start.y, end.y), w: Math.abs(end.x - draw.start.x), h: Math.abs(end.y - draw.start.y) });
    // a click without a drag gets a default-sized box at that spot
    if (box.w < 0.02 || box.h < 0.01) adjust.onDraw(draw.fieldId, page, clampBox({ x: draw.start.x, y: draw.start.y - 0.012, w: 0.2, h: 0.024 }));
    else adjust.onDraw(draw.fieldId, page, box);
  };

  return (
    <div
      ref={pageRef}
      className={`replica-page${layer ? " digital" : ""}${adjust?.armed ? " replica-drawing" : ""}`}
      style={{ "--ratio": ratio, width: PAGE_WIDTH, height: Math.round(PAGE_WIDTH / ratio) } as CSSProperties}
      onPointerDown={adjust ? startDraw : undefined}
      onPointerUp={adjust ? endDraw : undefined}
      onClick={fill ? clickPaper : undefined}
    >
      {layer ? <DigitalPage layer={layer} ratio={ratio} onText={onLayerText ? (index, text) => onLayerText(page, index, text) : undefined} /> : <img src={src} alt={`${title || "Form"} - page ${page}`} draggable={false} />}
      {fields.filter(field => !dateIds.has(field.id)).map(field => (
        <ReplicaField key={field.id} field={field} ratio={ratio} pageRef={pageRef} prefix={prefix} value={answers[field.id]} error={errors[field.id]} onChange={value => onChange(field.id, value)} adjust={adjust} readOnly={readOnlyFields?.includes(field.id)} />
      ))}
      {dates.map(group => <ReplicaDateFields key={group.year.id} group={group} ratio={ratio} pageRef={pageRef} prefix={prefix} answers={answers} errors={errors} onChange={onChange} adjust={adjust} />)}
      {fill && <AnnotationLayer page={page} ratio={ratio} pageRef={pageRef} fill={fill} />}
    </div>
  );
}

const FONT_STACKS: Record<string, string> = {
  arial: "Arial, 'Liberation Sans', Helvetica, sans-serif",
  "arial-narrow": "'Arial Narrow', 'Liberation Sans Narrow', Arial, sans-serif",
  calibri: "Calibri, Carlito, 'Segoe UI', Arial, sans-serif",
  cambria: "Cambria, Caladea, Georgia, serif",
  times: "'Times New Roman', Tinos, 'Liberation Serif', Times, serif",
  georgia: "Georgia, 'Times New Roman', serif",
  garamond: "Garamond, 'EB Garamond', Georgia, serif",
  verdana: "Verdana, Geneva, sans-serif",
  tahoma: "Tahoma, Geneva, sans-serif",
  segoe: "'Segoe UI', Tahoma, Arial, sans-serif",
  trebuchet: "'Trebuchet MS', Tahoma, sans-serif",
  mono: "'Courier New', Cousine, Courier, monospace",
  century: "'Century Schoolbook', 'Century Gothic', Georgia, serif",
  palatino: "'Palatino Linotype', 'Book Antiqua', Palatino, serif",
  comic: "'Comic Sans MS', 'Comic Neue', cursive",
  impact: "Impact, 'Arial Black', sans-serif",
  sans: "Arial, Helvetica, sans-serif",
};

/**
 * The page rebuilt from its own text and shapes: every run sits where it was
 * printed, in the printed face, size and ink, and is stretched or squeezed by
 * a hair so a substitute font still fills exactly the printed width.
 */
function DigitalPage({ layer, ratio, onText }: { layer: PageLayer; ratio: number; onText?: (index: number, text: string) => void }) {
  const rootRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let cancelled = false;
    const fit = () => {
      if (cancelled) return;
      const pageWidth = root.getBoundingClientRect().width;
      if (!pageWidth) return;
      root.querySelectorAll<HTMLElement>(".rp-text").forEach(span => {
        span.style.transform = "";
        const natural = span.getBoundingClientRect().width;
        const target = Number(span.dataset.w) * pageWidth;
        if (!natural || !target) return;
        const scale = Math.min(1.3, Math.max(0.6, target / natural));
        span.style.transform = `${span.dataset.rotation ? `rotate(${span.dataset.rotation}deg) ` : ""}${Math.abs(scale-1)>0.015 ? `scaleX(${scale.toFixed(4)})` : ""}`;
      });
    };
    fit();
    // substitute fonts may still be loading on first paint
    void document.fonts?.ready.then(fit);
    return () => { cancelled = true; };
  }, [layer]);
  const box = (shape: { x: number; y: number; w: number; h: number }): CSSProperties => ({ left: `${shape.x * 100}%`, top: `${shape.y * 100}%`, width: `${shape.w * 100}%`, height: `${shape.h * 100}%` });
  return (
    <div ref={rootRef} className={`rp-layer${onText ? " editable" : ""}`} aria-hidden={onText ? undefined : "true"}>
      {layer.fills.map((fill, index) => <div key={`f${index}`} className="rp-fill" style={{ ...box(fill), background: fill.c }} />)}
      {layer.pictures.map((picture, index) => <img key={`p${index}`} className="rp-picture" src={picture.src} alt="" draggable={false} style={box(picture)} />)}
      {layer.rules.map((rule, index) => {
        // hairlines keep at least one device pixel; dotted rules use a border instead of a fill
        const horizontal = rule.w >= rule.h * ratio;
        const style: CSSProperties = { ...box(rule), [horizontal ? "minHeight" : "minWidth"]: "1px" };
        if (rule.d) return <div key={`r${index}`} className="rp-rule dotted" style={{ ...style, borderTop: horizontal ? `max(1px, ${(rule.h * 100).toFixed(3)}cqh) dotted ${rule.c}` : undefined, borderLeft: horizontal ? undefined : `max(1px, ${(rule.w * 100).toFixed(3)}cqw) dotted ${rule.c}`, height: horizontal ? 0 : style.height, width: horizontal ? style.width : 0 }} />;
        return <div key={`r${index}`} className="rp-rule" style={{ ...style, background: rule.c }} />;
      })}
      {layer.frames.map((frame, index) => <div key={`b${index}`} className="rp-frame" style={{ ...box(frame), borderColor: frame.c, borderWidth: `max(1px, ${((frame.t ?? 0.001) * 100).toFixed(3)}cqw)` }} />)}
      {layer.combs.map((comb, index) => {
        const n = comb.n ?? 1;
        const stroke = `max(1px, ${((comb.t ?? 0.001) * 100).toFixed(3)}cqw)`;
        return (
          <div
            key={`c${index}`}
            className="rp-frame rp-comb"
            style={{
              ...box(comb),
              borderColor: comb.c,
              borderWidth: stroke,
              // one divider per character box
              backgroundImage: `repeating-linear-gradient(to right, transparent, transparent calc(100% / ${n} - ${stroke}), ${comb.c} calc(100% / ${n} - ${stroke}), ${comb.c} calc(100% / ${n}))`,
            }}
          />
        );
      })}
      {layer.text.map((run, index) => (
        <span
          key={`t${index}`}
          className="rp-text"
          data-w={run.w}
          data-rotation={run.rotation || undefined}
          contentEditable={onText ? true : undefined}
          suppressContentEditableWarning
          spellCheck={false}
          data-app-tooltip={onText ? "Click to edit this text; clear it to remove it" : undefined}
          onBlur={onText ? event => { const next = (event.currentTarget.textContent ?? "").replace(/\s+/g, " ").trim(); if (next !== run.t) onText(index, next); } : undefined}
          onKeyDown={onText ? event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } } : undefined}
          style={{
            left: `${run.x * 100}%`,
            // the run box starts 0.8 em above the baseline; an Arial line box puts its baseline 0.847 em down
            top: `${(run.y - run.s * ratio * 0.047) * 100}%`,
            fontSize: `${(run.s * 100).toFixed(4)}cqw`,
            fontFamily: FONT_STACKS[run.f] ?? FONT_STACKS.sans,
            fontWeight: run.b ? 700 : 400,
            fontStyle: run.i ? "italic" : "normal",
            color: run.c,
            ...(run.rotation ? {transform:`rotate(${run.rotation}deg)`,transformOrigin:"0 0.847em"} : {}),
          }}
        >
          {run.t}
        </span>
      ))}
    </div>
  );
}

function ReplicaField({ field, ratio, pageRef, prefix, value, error, onChange, adjust, readOnly }: {
  field: FormField;
  ratio: number;
  pageRef: RefObject<HTMLDivElement>;
  prefix: string;
  value: FormAnswer | undefined;
  error?: string;
  onChange: (value: FormAnswer) => void;
  adjust?: ReplicaAdjust;
  readOnly?: boolean;
}) {
  const placement = field.placement!;
  const id = `${prefix}-${field.id}`;
  const errorClass = error ? " replica-error" : "";
  const elements: ReactElement[] = [];
  // a cell with the choice printed in it gets a corner tick, a small square a centred one
  const tickClass = (box: FormBox) => `replica-tick${(box.w * ratio) / box.h > 1.6 ? " wide" : ""}`;

  // choice fields: one tick per option box; a dropdown on paper is a row of chips
  if (CHOICE_FIELD_TYPES.includes(field.type)) {
    const multiple = field.type === "checkboxes";
    const chosen = multiple ? (Array.isArray(value) ? value : []) : typeof value === "string" ? value : "";
    const toggle = (option: string) => {
      if (multiple) onChange((chosen as string[]).includes(option) ? (chosen as string[]).filter(item => item !== option) : [...(chosen as string[]), option]);
      else onChange(chosen === option ? "" : option);
    };
    field.options.forEach((option, index) => {
      const box = placement.options[index];
      if (!box) return;
      const on = multiple ? (chosen as string[]).includes(option) : chosen === option;
      elements.push(
        <AdjustableBox key={`${field.id}-${index}`} box={box} pageRef={pageRef} adjust={adjust} onBox={next => adjust?.onBox(field.id, index, next)}>
          <button
            type="button"
            className={`${tickClass(box)}${on ? " on" : ""}${errorClass}`}
            role={multiple ? "checkbox" : "radio"}
            data-field-id={field.id}
            aria-checked={on}
            aria-label={`${field.label}: ${option}`}
            data-app-tooltip={`${field.label}: ${option}`}
            onClick={() => toggle(option)}
          />
        </AdjustableBox>
      );
    });
    // choices without their own tick box are offered as chips inside the field box
    const loose = field.options.filter((_, index) => !placement.options[index]);
    if (placement.box && loose.length) {
      elements.push(
        <AdjustableBox key={`${field.id}-box`} box={placement.box} pageRef={pageRef} adjust={adjust} onBox={next => adjust?.onBox(field.id, -1, next)}>
          <div className={`replica-chips${errorClass}`} role="group" aria-label={field.label}>
            {loose.map(option => {
              const on = multiple ? (chosen as string[]).includes(option) : chosen === option;
              return <button key={option} type="button" className={`paper-tick${on ? " on" : ""}`} aria-pressed={on} onClick={() => toggle(option)}>{option}</button>;
            })}
          </div>
        </AdjustableBox>
      );
    }
    return <>{elements}</>;
  }

  if (!placement.box) return null;
  const box = placement.box;
  const text = typeof value === "string" ? value : "";
  let control: ReactElement;
  if (field.type === "checkbox") {
    const on = value === true;
    control = <button type="button" className={`${tickClass(box)}${on ? " on" : ""}${errorClass}`} role="checkbox" aria-checked={on} aria-label={field.label} data-app-tooltip={field.label} onClick={() => onChange(!on)} />;
  } else if (field.type === "date") {
    control = <input
      id={id}
      className={`replica-input${errorClass}`}
      type="text"
      value={text}
      maxLength={10}
      placeholder="YYYY-MM-DD"
      autoComplete="off"
      aria-label={field.label}
      aria-invalid={!!error}
      data-app-tooltip={error || field.helpText || field.label}
      onChange={event => onChange(event.target.value.replace(/[^0-9-]/g, ""))}
    />;
  } else if (placement.comb && placement.comb >= 2) {
    control = <ReplicaCombInput field={field} id={id} value={text} count={placement.comb} error={error} onChange={onChange} />;
  } else if (field.type === "textarea") {
    control = <textarea id={id} className={`replica-input replica-textarea${errorClass}`} value={text} maxLength={field.maxLength ?? 10000} aria-label={field.label} data-app-tooltip={field.helpText || field.label} onChange={event => onChange(event.target.value)} />;
  } else {
    control = (
      <input
        id={id}
        className={`replica-input${field.type === "signature" ? " paper-signature" : ""}${errorClass}`}
        type={field.type === "signature" ? "text" : field.type}
        readOnly={readOnly}
        value={text}
        step={field.type === "number" ? "any" : undefined}
        maxLength={field.maxLength || (field.type === "number" ? undefined : 2000)}
        autoComplete="off"
        aria-label={field.label}
        data-app-tooltip={error || field.helpText || field.label}
        onChange={event => onChange(event.target.value)}
      />
    );
  }
  return (
    <AdjustableBox box={box} pageRef={pageRef} adjust={adjust} onBox={next => adjust?.onBox(field.id, -1, next)}>
      {control}
    </AdjustableBox>
  );
}

function ReplicaDateFields({ group, ratio, pageRef, prefix, answers, errors, onChange, adjust }: {
  group: ReplicaDateGroup;
  ratio: number;
  pageRef: RefObject<HTMLDivElement>;
  prefix: string;
  answers: FormAnswers;
  errors: Record<string, string>;
  onChange: (fieldId: string, value: FormAnswer) => void;
  adjust?: ReplicaAdjust;
}) {
  const parts = [group.year, group.month, group.day];
  const printed = group.yearPrefix;
  const fontHeight = printed ? printed.s * ratio : 0;
  const textTop = printed ? printed.y - fontHeight * 0.047 : 0;
  return <>
    {parts.map((field, index) => {
      const box = field.placement!.box!;
      const part = index === 0 ? "year" : index === 1 ? "month" : "day";
      const prefixText = index === 0 ? group.yearPrefix?.t : undefined;
      const value = typeof answers[field.id] === "string" ? answers[field.id] as string : "";
      const inset = index === 0 && group.yearPrefix ? Math.max(0, Math.min(0.8, (group.yearPrefix.x + group.yearPrefix.w - box.x) / box.w)) : 0;
      const inputStyle: CSSProperties = {
        marginLeft: `${inset * 100}%`,
        width: `${(1 - inset) * 100}%`,
        ...(printed ? {
          position: "absolute",
          top: `${Math.max(0, textTop - box.y) / box.h * 100}%`,
          height: `${Math.min(fontHeight, box.h) / box.h * 100}%`,
          fontSize: `${printed.s * 100}cqw`,
          fontFamily: FONT_STACKS[printed.f] ?? FONT_STACKS.sans,
          fontWeight: printed.b ? 700 : 400,
          fontStyle: printed.i ? "italic" : "normal",
          textAlign: index === 0 ? "left" : "center",
        } : {}),
      };
      const displayed = prefixText && value.length > 2 && value.startsWith(prefixText) ? value.slice(2) : value;
      const limit = index === 0 && !prefixText ? 4 : 2;
      const update = (text: string) => {
        const digits = text.replace(/\D/g, "").slice(0, limit);
        onChange(field.id, prefixText && digits && field.maxLength !== 2 ? prefixText + digits : digits);
      };
      return <AdjustableBox key={field.id} box={box} pageRef={pageRef} adjust={adjust} onBox={next => adjust?.onBox(field.id, -1, next)}>
        <input
          id={`${prefix}-${field.id}`}
          className={`replica-input replica-date-part${errors[field.id] ? " replica-error" : ""}`}
          data-date-part={part}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={displayed}
          maxLength={limit}
          autoComplete="off"
          aria-label={field.label}
          aria-invalid={!!errors[field.id]}
          data-app-tooltip={errors[field.id] || field.helpText || field.label}
          style={inputStyle}
          onChange={event => update(event.target.value)}
          onBlur={event => {
            const digits = event.target.value;
            if (index > 0 && /^\d$/.test(digits) && Number(digits) > 0) update(digits.padStart(2, "0"));
          }}
          onPaste={event => {
            const digits = event.clipboardData.getData("text").replace(/\D/g, "");
            if (prefixText && digits.length === 4 && digits.startsWith(prefixText)) {
              event.preventDefault();
              update(digits.slice(2));
            }
          }}
        />
      </AdjustableBox>;
    })}
  </>;
}

function ReplicaCombInput({ field, id, value, count, error, onChange }: {
  field: FormField;
  id: string;
  value: string;
  count: number;
  error?: string;
  onChange: (value: string) => void;
}) {
  const characters = [...value].slice(0, count);
  const limit = Math.min(count, field.maxLength ?? count);
  const [selection, setSelection] = useState({ start: characters.length, end: characters.length });
  const dragAnchor = useRef<number | null>(null);
  const recordSelection = (input: HTMLInputElement) => setSelection({
    start: Math.min(limit, [...input.value.slice(0, input.selectionStart ?? 0)].length),
    end: Math.min(limit, [...input.value.slice(0, input.selectionEnd ?? 0)].length),
  });
  const cellAt = (event: ReactPointerEvent<HTMLInputElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    return Math.min(characters.length, Math.max(0, Math.floor((event.clientX - bounds.left) / bounds.width * count)));
  };
  const selectCells = (input: HTMLInputElement, anchor: number, cursor: number) => {
    const start = Math.min(anchor, cursor);
    const end = Math.max(anchor, cursor);
    input.setSelectionRange(characters.slice(0, start).join("").length, characters.slice(0, end).join("").length, cursor < anchor ? "backward" : "forward");
    setSelection({ start, end });
  };
  const startSelection = (event: ReactPointerEvent<HTMLInputElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const input = event.currentTarget;
    const cursor = cellAt(event);
    const anchor = event.shiftKey ? (input.selectionDirection === "backward" ? selection.end : selection.start) : cursor;
    dragAnchor.current = anchor;
    input.focus();
    selectCells(input, anchor, cursor);
    try { input.setPointerCapture(event.pointerId); } catch { }
  };
  const endSelection = () => { dragAnchor.current = null; };
  return (
    <div className={`replica-comb${error ? " replica-error" : ""}`} style={{ "--n": count } as CSSProperties}>
      <div className="replica-comb-cells" aria-hidden="true">
        {Array.from({ length: count }, (_, index) => {
          const selected = index >= selection.start && index < selection.end;
          const caret = selection.start === selection.end && index === Math.min(selection.end, count - 1);
          return <span key={index} className={`replica-comb-cell${selected ? " selected" : ""}${caret ? " caret" : ""}${caret && selection.end === count ? " caret-end" : ""}`}>{characters[index] ?? ""}</span>;
        })}
      </div>
      <input
        id={id}
        className="replica-input replica-comb-input"
        type="text"
        inputMode={field.type === "number" || field.type === "tel" ? "numeric" : undefined}
        value={value}
        maxLength={limit}
        autoComplete="off"
        aria-label={field.label}
        aria-invalid={!!error}
        data-app-tooltip={error || field.helpText || field.label}
        onFocus={event => recordSelection(event.currentTarget)}
        onSelect={event => recordSelection(event.currentTarget)}
        onPointerDown={startSelection}
        onPointerMove={event => { if (dragAnchor.current !== null) selectCells(event.currentTarget, dragAnchor.current, cellAt(event)); }}
        onPointerUp={endSelection}
        onPointerCancel={endSelection}
        onLostPointerCapture={endSelection}
        onChange={event => {
          recordSelection(event.currentTarget);
          onChange([...event.currentTarget.value].slice(0, limit).join(""));
        }}
      />
    </div>
  );
}

/** Positions its child on the page; in adjust mode the box can be dragged
 *  by its body and resized by the corner handle. */
function AdjustableBox({ box, pageRef, adjust, onBox, children }: {
  box: FormBox;
  pageRef: RefObject<HTMLDivElement>;
  adjust?: ReplicaAdjust;
  onBox: (box: FormBox) => void;
  children: ReactNode;
}) {
  const gesture = useRef<{ kind: "move" | "resize"; start: { x: number; y: number }; box: FormBox } | null>(null);
  const begin = (kind: "move" | "resize") => (event: ReactPointerEvent<HTMLElement>) => {
    if (!adjust || !pageRef.current || adjust.armed) return;
    event.preventDefault();
    event.stopPropagation();
    gesture.current = { kind, start: pageFraction(pageRef.current, event.clientX, event.clientY), box };
    try { event.currentTarget.setPointerCapture(event.pointerId); } catch { /* pointer already gone */ }
  };
  const move = (event: ReactPointerEvent<HTMLElement>) => {
    const current = gesture.current;
    if (!current || !pageRef.current) return;
    const point = pageFraction(pageRef.current, event.clientX, event.clientY);
    const dx = point.x - current.start.x;
    const dy = point.y - current.start.y;
    onBox(clampBox(current.kind === "move"
      ? { ...current.box, x: current.box.x + dx, y: current.box.y + dy }
      : { ...current.box, w: current.box.w + dx, h: current.box.h + dy }));
  };
  const end = () => { gesture.current = null; };
  return (
    <div
      className="replica-field"
      style={boxStyle(box)}
      onPointerDown={adjust ? begin("move") : undefined}
      onPointerMove={adjust ? move : undefined}
      onPointerUp={adjust ? end : undefined}
      onPointerCancel={adjust ? end : undefined}
    >
      {children}
      {adjust && <span className="replica-handle" aria-hidden="true" onPointerDown={begin("resize")} />}
    </div>
  );
}
