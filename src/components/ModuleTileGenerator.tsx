import { useRef, useState } from "react";
import type { CourseModule } from "../types";
import { supabase } from "../lib/supabase";
import { Icon } from "../icons";
import { TENANT_ID } from "../lib/tenant";

/** One shared visual direction for every unit tile in a module. */
export function ModuleTileGenerator({ module, courseId, caption, disabled, onBusyChange, onImage }: {
  module: CourseModule; courseId: string; caption: string; disabled: boolean;
  onBusyChange: (busy: boolean) => void;
  onImage: (us: string, image: string) => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const completed = useRef(new Set<string>());
  const previousRun = useRef("");
  async function generate() {
    if (busy || disabled || !prompt.trim() || !module.units.length) return;
    const direction = prompt.trim();
    const units = module.units.map(unit => ({ us: unit.us, title: unit.title }));
    const run = JSON.stringify({ direction, caption, units });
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
            body: JSON.stringify({ kind: "unit", title: unit.title, label: `US ${unit.us}`, courseTitle: caption, instructions: direction, fullTile: true, consistentSet: true }),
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
          onImage(unit.us, bucket.getPublicUrl(path).data.publicUrl);
          completed.current.add(unit.us);
        } catch (reason) { failures.push(`US ${unit.us}: ${reason instanceof Error ? reason.message : "Generation failed."}`); }
      }
      setMessage(`${completed.current.size} of ${units.length} tiles ready. Save changes to publish them.`);
      if (failures.length) setError(`${failures.join(" ")} Click Generate all tiles again to retry unfinished tiles.`);
    } catch (reason) { setMessage(""); setError(reason instanceof Error ? reason.message : "Could not generate tiles."); }
    finally { setBusy(false); onBusyChange(false); }
  }
  return <div className="module-tile-generator">
    <label htmlFor="module-tile-direction">AI tiles for all {module.units.length} unit standards</label>
    <div className="unit-banner-ai-bar">
      <input id="module-tile-direction" placeholder="Describe a shared style and colours for every tile…" maxLength={1500} value={prompt} disabled={disabled || busy}
        onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void generate(); } }} />
      <button type="button" disabled={disabled || busy || !prompt.trim() || !module.units.length} onClick={() => void generate()}><Icon name="sparkles" size={14} />{busy ? "Generating tiles…" : "Generate all tiles"}</button>
    </div>
    {message && <span role="status" className="mini-note">{message}</span>}
    {error && <span role="alert" className="auth-error">{error}</span>}
  </div>;
}
