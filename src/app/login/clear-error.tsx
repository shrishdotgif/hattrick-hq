"use client";

import { useEffect } from "react";

/**
 * Takes the error out of the address once it has been shown. Phones reload old tabs
 * from their address, so a failed sign-in would otherwise keep showing days later.
 */
export function ClearError() {
  useEffect(() => {
    const url = new URL(window.location.href);
    if (!url.searchParams.has("error")) return;
    url.searchParams.delete("error");
    window.history.replaceState(null, "", url.pathname + url.search);
  }, []);
  return null;
}
