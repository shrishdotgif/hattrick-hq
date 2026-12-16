"use client";

import { useState } from "react";
import { Check, Link2 } from "lucide-react";

/** Copies a link to this app (given as a path, e.g. /tasks/123) and briefly shows "Copied". */
export function CopyLinkButton({
  path,
  label = "Copy link",
  title,
  className = "btn-ghost text-xs",
}: {
  path: string;
  label?: string;
  title?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      title={title ?? label}
      className={className}
      onClick={async () => {
        const url = window.location.origin + path;
        try {
          await navigator.clipboard.writeText(url);
        } catch {
          // Clipboard can be blocked (e.g. no HTTPS); let the person copy it by hand.
          window.prompt("Copy this link:", url);
          return;
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Link2 className="h-3.5 w-3.5" />}
      {copied ? "Copied" : label}
    </button>
  );
}
