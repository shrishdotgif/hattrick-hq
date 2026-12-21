import type { MetadataRoute } from "next";
import { getBranding } from "@/lib/branding";

// Lets people add the app to their phone's Home Screen, which iPhone needs for push alerts.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const { name } = await getBranding();
  return {
    name,
    short_name: name,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#18181b",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
