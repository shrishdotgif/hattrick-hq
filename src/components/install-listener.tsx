"use client";

import { useEffect } from "react";
import { listenForInstallPrompt } from "@/lib/install";

export function InstallListener() {
  useEffect(() => listenForInstallPrompt(), []);
  return null;
}
