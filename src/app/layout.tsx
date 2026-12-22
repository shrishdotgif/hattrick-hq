import type { Metadata, Viewport } from "next";
import { Inter, Geist_Mono } from "next/font/google";
import "./globals.css";
import { WorkflowProvider } from "@/components/workflow-provider";
import { InstallListener } from "@/components/install-listener";
import { getWorkflow } from "@/lib/workflow-data";
import { appIconUrl, getBranding } from "@/lib/branding";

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
    icons: { icon: b.faviconUrl, shortcut: b.faviconUrl, apple: appIconUrl(b, 180) },
  };
}

export const viewport: Viewport = {
  themeColor: "#f7f7f8",
  // Lets the page reach the screen edges, so the safe-area spacing below the tab bar takes effect.
  viewportFit: "cover",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Statuses, priorities and field names admins edit in Task fields, for every page.
  const workflow = await getWorkflow();
  return (
    <html lang="en" className={`${inter.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <InstallListener />
        <WorkflowProvider workflow={workflow}>{children}</WorkflowProvider>
      </body>
    </html>
  );
}
