"use client";

import { useEffect, useRef, useState } from "react";

/** A4 at 96dpi: the size the printable report documents are laid out for. */
const PAGE_WIDTH = 794;
const PAGE_HEIGHT = 1123;

/** A printable report document, scaled down to fit the page it is shown on. */
export function ReportCardPreview({ title, html }: { title: string; html: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useEffect(() => {
    const node = frame.current;
    if (!node) return;
    const fit = () => setScale(node.clientWidth / PAGE_WIDTH);
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={frame}
      className="relative w-full overflow-hidden border border-[var(--border)] bg-white"
      style={{ aspectRatio: `${PAGE_WIDTH} / ${PAGE_HEIGHT}` }}
    >
      {scale > 0 && (
        <iframe
          title={title}
          srcDoc={html}
          // Same origin so its pictures load; scripts stay blocked.
          sandbox="allow-same-origin"
          tabIndex={-1}
          scrolling="no"
          className="absolute left-0 top-0 border-0"
          style={{ width: PAGE_WIDTH, height: PAGE_HEIGHT, transform: `scale(${scale})`, transformOrigin: "top left" }}
        />
      )}
    </div>
  );
}
