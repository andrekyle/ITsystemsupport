import { useRef, useState } from "react";
import type { CourseModule } from "../types";
import { supabase } from "../lib/supabase";
import { Icon } from "../icons";
import { TENANT_ID } from "../lib/tenant";
import { fileToImageDataUrl } from "./Avatar";
import "./module-tile-reference.css";

/** One shared visual direction for every unit tile in a module. */
export function ModuleTileGenerator({ module, courseId, caption, disabled, onBusyChange, onImage }: {
  module: CourseModule; courseId: string; caption: string; disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onImage: (us: string, image: string) => Promise<void>;
}) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [reference, setReference] = useState<{ image: string; name: string } | null>(null);
  const [preparing, setPreparing] = useState(false);
  const sampleInput = useRef<HTMLInputElement>(null);
  const locked = disabled || busy || preparing;
  async function chooseSample(file?: File) {
    if (!file || locked) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError("Choose a JPG, PNG or WebP sample up to 10 MB."); return;
    }
    setPreparing(true);
    try {
      const image = await fileToImageDataUrl(file, 1024);
      if (image.length > 2500000) throw new Error("This sample is too large. Choose a smaller image.");
      setReference({ image, name: file.name }); setMessage("");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The sample could not be opened."); }
    finally { setPreparing(false); }
  }
  const completed = useRef(new Set<string>());
  const previousRun = useRef("");
  async function generate() {
    if (locked || (!prompt.trim() && !reference) || !module.units.length) return;
    const direction = prompt.trim() || "Use the sample image as the shared visual style for every tile.";
    const units = module.units.map(unit => ({ us: unit.us, title: unit.title }));
    const run = JSON.stringify({ direction, caption, units, reference: reference?.image });
    if (run !== previousRun.current) { completed.current.clear(); previousRun.current = run; }
    setBusy(true); onBusyChange(true); setError("");
    try {
      const client = supabase;
      const { data } = client ? await client.auth.getSession() : { data: { session: null } };
      if (!client || !data.session?.access_token) throw new Error("Sign in as an administrator to generate tiles.");
      const failures: string[] = [];
      for (const unit of units) {
        if (completed.current.has(unit.us)) continue;
        setMessage(`Generating US ${unit.us} · ${completed.current.size} of ${units.length} ready…`);
        try {
          const response = await fetch("/api/cover-image", {
            method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
            body: JSON.stringify({ kind: "unit", title: unit.title, label: `US ${unit.us}`, courseTitle: caption, instructions: direction, fullTile: true, consistentSet: true, referenceImage: reference?.image }),
            signal: AbortSignal.timeout(210000),
          });
          const raw = await response.text();
          let result: { image?: string; error?: string };
          try { result = JSON.parse(raw); } catch { throw new Error("The image service returned an invalid response."); }
          if (!response.ok || result.error) throw new Error(result.error || "Image generation failed.");
          if (typeof result.image !== "string" || !result.image.startsWith("data:image/jpeg;base64,")) throw new Error("No valid tile image was returned.");
          const blob = await (await fetch(result.image)).blob();
          const bucket = client.storage.from("course-covers");
          const path = `${TENANT_ID}/${encodeURIComponent(courseId)}/${crypto.randomUUID()}.jpg`;
          const { error: uploadError } = await bucket.upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
          if (uploadError) throw new Error(`Could not store tile: ${uploadError.message}`);
          await onImage(unit.us, bucket.getPublicUrl(path).data.publicUrl);
          completed.current.add(unit.us);
        } catch (reason) { failures.push(`US ${unit.us}: ${reason instanceof Error ? reason.message : "Generation failed."}`); }
      }
      setMessage(`${completed.current.size} of ${units.length} tiles saved.`);
      if (failures.length) setError(`${failures.join(" ")} Click Generate all tiles again to retry unfinished tiles.`);
    } catch (reason) { setMessage(""); setError(reason instanceof Error ? reason.message : "Could not generate tiles."); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <div className="module-tile-generator" onPaste={event => {
    const image = Array.from(event.clipboardData.items).find(item => item.kind === "file" && item.type.startsWith("image/"))?.getAsFile();
    if (!image) return;
    event.preventDefault();
    void chooseSample(image);
  }}>
    <label htmlFor="module-tile-direction">AI tiles for all {module.units.length} unit standards</label>
    <div className="unit-banner-ai-bar">
      <input id="module-tile-direction" placeholder={reference ? "Add instructions for your sample (optional)…" : "Describe a shared style and colours for every tile…"} maxLength={1500} value={prompt} disabled={locked}
        onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void generate(); } }} />
      <button type="button" disabled={locked || (!prompt.trim() && !reference) || !module.units.length} onClick={() => void generate()}><Icon name="sparkles" size={14} />{busy ? "Generating tiles…" : "Generate all tiles"}</button>
    </div>
    <input ref={sampleInput} type="file" hidden accept="image/jpeg,image/png,image/webp" disabled={locked} aria-label="Sample image for tile style" onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void chooseSample(file); }} />
    <div className="module-tile-reference" tabIndex={locked ? -1 : 0} role="group" aria-label="Sample image. Click here and press Control V to paste an image.">
      {reference && <img src={reference.image} alt="Selected tile style sample" width="72" height="48" />}
      <div className="module-tile-reference-copy">{reference && <span title={reference.name}>{reference.name}</span>}<small>{preparing ? "Preparing sample…" : reference ? "Style reference · Paste to replace" : "Paste a sample image with Ctrl+V"}</small></div>
      <button type="button" className="module-tile-sample-add" aria-label={reference ? "Replace sample image" : "Add sample image"} title={reference ? "Replace sample image" : "Add sample image"} disabled={locked} onClick={() => sampleInput.current?.click()}><Icon name="plus" size={16} /></button>
      {reference && <button type="button" className="btn ghost sm" disabled={locked} onClick={() => { setReference(null); setMessage(""); }}>Remove</button>}
    </div>
    {message && <span role="status" className="mini-note">{message}</span>}
    {error && <span role="alert" className="auth-error">{error}</span>}
  </div>;
}
