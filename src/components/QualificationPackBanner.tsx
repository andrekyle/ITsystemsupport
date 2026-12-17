import { useLayoutEffect, useRef, useState } from 'react';

/** Balance the heading into two complete lines and fit it to the banner. */
export function QualificationPackBanner({ title, image, label }: { title: string; image: string; label: string }) {
  const heading = useRef<HTMLElement>(null);
  const [fit, setFit] = useState({ lines: [title], size: 20 });
  useLayoutEffect(() => {
    const element = heading.current;
    if (!element) return;
    const measure = () => {
      const context = document.createElement('canvas').getContext('2d');
      if (!context || !element.clientWidth) return;
      const style = getComputedStyle(element);
      const baseSize = parseFloat(style.getPropertyValue('--qualification-banner-title-size')) || 22;
      context.font = `${style.fontWeight} ${baseSize}px ${style.fontFamily}`;
      const explicit = title.trim().split(/\n/).map(line => line.trim()).filter(Boolean);
      let lines = [title.trim()];
      if (explicit.length === 2) lines = explicit;
      else {
        const words = title.trim().split(/\s+/);
        let best = Infinity;
        for (let split = 1; split < words.length; split++) {
          const candidate = [words.slice(0, split).join(' '), words.slice(split).join(' ')];
          const width = Math.max(...candidate.map(line => context.measureText(line).width));
          if (width < best) { lines = candidate; best = width; }
        }
      }
      const width = Math.max(...lines.map(line => context.measureText(line).width), 1);
      setFit({ lines, size: Math.min(baseSize, baseSize * (element.clientWidth - 1) / width) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    void document.fonts.ready.then(measure);
    return () => observer.disconnect();
  }, [title]);
  return <span className="qualification-pack-banner">
    <img src={image} alt="" loading="lazy" />
    <span className="qualification-pack-banner-copy">
      <span>{label}</span>
      <strong ref={heading} style={{ fontSize: fit.size }} aria-label={title.replace(/\s+/g, ' ')}>
        {fit.lines.map((line, index) => <span key={index}>{line}</span>)}
      </strong>
    </span>
  </span>;
}
