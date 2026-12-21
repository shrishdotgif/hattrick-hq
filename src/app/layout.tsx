import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { WorkflowProvider } from "@/components/workflow-provider";
import { getWorkflow } from "@/lib/workflow-data";
import { getBranding } from "@/lib/branding";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const DESCRIPTION = "Tasks, content calendars and creative reviews for Hattrick";

// Every page sets its own title ("Calendar", a task's title, a client's name…); the template
// adds the workspace name. The tab icon is the one uploaded on Team & clients > Workspace.
export async function generateMetadata(): Promise<Metadata> {
  const b = await getBranding();
  return {
    title: { template: `%s · ${b.name}`, default: b.name },
    description: DESCRIPTION,
    applicationName: b.name,
    openGraph: { title: b.name, siteName: b.name, description: DESCRIPTION, type: "website" },
    twitter: { card: "summary", title: b.name },
    // Added to an iPhone Home Screen it opens like an app, which iPhone needs for push alerts.
    appleWebApp: { capable: true, title: b.name, statusBarStyle: "default" },
    icons: { icon: b.faviconUrl, shortcut: b.faviconUrl, apple: "/apple-touch-icon.png" },
  };
}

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
