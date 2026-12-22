import "server-only";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const DEFAULT_WORKSPACE_NAME = "Hattrick HQ";
export const DEFAULT_TAGLINE = "Agency workspace";

export type Branding = {
  name: string;
  tagline: string;
  showName: boolean;
  /** Uploaded logo, or null for the built-in mark. */
  logoUrl: string | null;
  /** Uploaded tab icon, or the built-in /favicon.ico. */
  faviconUrl: string;
  faviconCustom: boolean;
  /** Changes with every new tab icon or logo; null while both are the built-in ones. */
  appIconVersion: string | null;
  /** False until supabase/migrations/0015_workspace_branding.sql has been run. */
  editable: boolean;
};

export const DEFAULT_BRANDING: Branding = {
  name: DEFAULT_WORKSPACE_NAME,
  tagline: DEFAULT_TAGLINE,
  showName: true,
  logoUrl: null,
  faviconUrl: "/favicon.ico",
  faviconCustom: false,
  appIconVersion: null,
  editable: false,
};

// A new upload has a new file name, so a new address, so browsers never show the old one.
const version = (key: string) => encodeURIComponent(key.split("/").pop()!.replace(/^(logo|favicon)-/, "").slice(0, 8));

/** The home-screen icon at this size, made from the uploaded tab icon or logo, or the built-in one. */
export function appIconUrl(b: Pick<Branding, "appIconVersion">, size: 180 | 192 | 512, maskable = false) {
  if (b.appIconVersion) return `/api/branding/app-icon?size=${size}${maskable ? "&maskable=1" : ""}&v=${b.appIconVersion}`;
  return size === 180 ? "/apple-touch-icon.png" : `/icon-${size}.png`;
}

/** The workspace name, logo and favicon as admins set them, with the built-in ones for anything left empty. */
export const getBranding = cache(async (): Promise<Branding> => {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("workspace_branding")
      .select("name,tagline,show_name,logo_key,favicon_key")
      .maybeSingle();
    if (error || !data) return DEFAULT_BRANDING;
    return {
      name: data.name?.trim() || DEFAULT_WORKSPACE_NAME,
      // An empty tagline is a choice (no second line), unlike an empty name.
      tagline: data.tagline ?? DEFAULT_TAGLINE,
      // Logo-only only makes sense when there is a logo.
      showName: data.show_name !== false || !data.logo_key,
      logoUrl: data.logo_key ? `/api/branding/logo?v=${version(data.logo_key)}` : null,
      faviconUrl: data.favicon_key ? `/api/branding/favicon?v=${version(data.favicon_key)}` : "/favicon.ico",
      faviconCustom: !!data.favicon_key,
      appIconVersion: [data.favicon_key, data.logo_key].filter(Boolean).map(version).join("-") || null,
      editable: true,
    };
  } catch {
    return DEFAULT_BRANDING;
  }
});
