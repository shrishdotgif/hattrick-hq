import type { MetadataRoute } from "next";
import { appIconUrl, getBranding } from "@/lib/branding";

// Lets people add the app to their phone's Home Screen, which iPhone needs for push alerts.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const branding = await getBranding();
  const { name } = branding;
  const icon = (size: 192 | 512, purpose: "any" | "maskable") => ({
    src: appIconUrl(branding, size, purpose === "maskable"),
    sizes: `${size}x${size}`,
    type: "image/png",
    purpose,
  });
  return {
    id: "/",
    name,
    short_name: name,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f7f7f8",
    theme_color: "#f7f7f8",
    icons: [icon(192, "any"), icon(512, "any"), icon(192, "maskable"), icon(512, "maskable")],
  };
}
