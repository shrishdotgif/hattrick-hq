import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { WorkflowProvider } from "@/components/workflow-provider";
import { getWorkflow } from "@/lib/workflow-data";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Hattrick HQ",
  description: "Tasks, content calendars and creative reviews for Hattrick",
  // Added to an iPhone Home Screen it opens like an app, which iPhone needs for push alerts.
  appleWebApp: { capable: true, title: "Hattrick HQ", statusBarStyle: "default" },
  icons: { apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  themeColor: "#f7f7f8",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Statuses, priorities and field names admins edit in Task fields, for every page.
  const workflow = await getWorkflow();
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <WorkflowProvider workflow={workflow}>{children}</WorkflowProvider>
      </body>
    </html>
  );
}
