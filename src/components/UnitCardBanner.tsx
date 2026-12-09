import { useEffect, useState } from "react";
import { Icon } from "../icons";
import { fileToImageDataUrl } from "./Avatar";
import { ImageDownload } from "./ImageDownload";
import { supabase } from "../lib/supabase";

export function UnitCardBanner({ src, alt, referenceHeader, code, title, caption, editable, disabled, onUpload, onBusyChange }: {
  src?: string; alt: string; referenceHeader?: boolean; code: string; title: string; caption: string;
  editable: boolean; disabled: boolean; onUpload: (image: string, includesText?: boolean) => void; onBusyChange: (busy: boolean) => void;
}) {
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState("");
  const [prompt, setPrompt] = useState("");
  const [generating, setGenerating] = useState(false);
  const [message, setMessage] = useState("");
  async function generate() {
    if (disabled || generating || !prompt.trim()) return;
    setError(""); setMessage(""); setGenerating(true); onBusyChange(true);
    try {
      const { data } = supabase ? await supabase.auth.getSession() : { data: { session: null } };
      if (!data.session?.access_token) throw new Error("Sign in as an administrator to generate an image.");
      const response = await fetch("/api/cover-image", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${data.session.access_token}` },
        body: JSON.stringify({ kind: "unit", title, label: code, courseTitle: caption, instructions: prompt.trim(), fullTile: true }),
        signal: AbortSignal.timeout(210000),
      });
      const raw = await response.text();
      let result: { image?: string; error?: string };
      try { result = JSON.parse(raw); } catch { throw new Error("The image service is unavailable. Please try again."); }
      if (!response.ok || result.error) throw new Error(result.error || "Image generation failed. Please try again.");
      if (typeof result.image !== "string" || !result.image.startsWith("data:image/jpeg;base64,")) throw new Error("No valid image was returned. Please try again.");
      onUpload(result.image, true);
      setMessage("Tile design ready. Save changes to publish it.");
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not generate image."); }
    finally { setGenerating(false); onBusyChange(false); }
  }
  useEffect(() => { setFailed(false); }, [src]);
  const hasImage = !!src && !failed;
  return <span className={`module-unit-banner unit-card-banner${hasImage ? "" : " unit-card-banner-empty"}`}>
    {hasImage ? <img className="module-unit-photo" src={src} alt={alt} loading="lazy" decoding="async" onError={() => setFailed(true)} />
      : <span className="unit-banner-placeholder" aria-label="Unit image placeholder"><Icon name="image" size={36} /></span>}
    {(!hasImage || !referenceHeader) && <span className="module-unit-banner-copy" aria-hidden="true">
      <span className="module-unit-banner-code">{code}</span><strong>{title}</strong><span className="module-unit-banner-caption">{caption}</span>
    </span>}
    {editable && hasImage && <ImageDownload src={src!} name={`${code}-${title}`} />}
    {editable && <label className="unit-banner-upload" onClick={event => event.stopPropagation()}>
      <Icon name="upload" size={15} />{hasImage ? "Replace image" : "Upload image"}
      <input type="file" accept="image/png,image/jpeg,image/webp" aria-label={`Upload banner for ${code}`} disabled={disabled}
        onChange={async event => {
          const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
          if (!file) return;
          setError(""); onBusyChange(true);
          try {
            if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG or WebP image.");
            onUpload(await fileToImageDataUrl(file));
          } catch (error) { setError(error instanceof Error ? error.message : "Could not read image."); }
          finally { onBusyChange(false); }
        }} />
    </label>}
    {editable && <span className="unit-banner-ai" onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>
      <span className="unit-banner-ai-bar">
        <input aria-label={`Describe tile design and colours for ${code}`} placeholder="Describe tile design and colours…" value={prompt} maxLength={1500} disabled={disabled || generating}
          onChange={event => setPrompt(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void generate(); } }} />
        <button type="button" disabled={disabled || generating || !prompt.trim()} onClick={() => void generate()}><Icon name="sparkles" size={14} />{generating ? "Generating…" : "AI tile"}</button>
      </span>
      {(generating || message) && <span className="unit-banner-ai-status" role="status">{generating ? "Creating image… This may take a few minutes." : message}</span>}
    </span>}
    {error && <span className="unit-banner-error" role="alert">{error}</span>}
  </span>;
}
