import { CalendarDays, MessageSquare, PlayCircle } from "lucide-react";
import { Logo } from "@/components/logo";
import { getBranding } from "@/lib/branding";
import { pageMeta } from "@/lib/page-meta";
import { isLostSignIn } from "@/lib/sign-in";
import { ClearError } from "./clear-error";
import { LoginForm } from "./login-form";

const FEATURES = [
  { icon: CalendarDays, title: "Content calendars", text: "Every client's posts, deadlines and publish dates in one view." },
  { icon: PlayCircle, title: "Frame-accurate reviews", text: "Pin feedback to a spot on an image or a single video frame." },
  { icon: MessageSquare, title: "Client approvals", text: "Clients approve posts or ask for changes from their own portal." },
];

export async function generateMetadata() {
  return pageMeta("Sign in", "Sign in");
}

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const [{ error, next }, branding] = await Promise.all([searchParams, getBranding()]);
  let message = typeof error === "string" ? error : null;
  // The callback never sends Supabase's technical wording any more, so this is an old
  // tab or bookmark from a past attempt. Start fresh instead of repeating it.
  if (message && isLostSignIn(message)) message = null;
  if (message && /invited|Database error/i.test(message)) {
    message = `This email hasn't been invited to ${branding.name} yet. Ask your Hattrick admin for an invite.`;
  }
  if (message === "no_profile") message = "Your account isn't set up yet. Ask your Hattrick admin for an invite.";
  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_minmax(0,560px)]">
      <section className="relative hidden overflow-hidden bg-zinc-950 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -left-32 -top-32 h-[480px] w-[480px] rounded-full bg-brand-600/40 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 right-0 h-[420px] w-[420px] rounded-full bg-fuchsia-500/20 blur-3xl" />
        {/* A logo-only image sits on a light tile, so dark wordmarks stay readable on the dark panel. */}
        <div className={`relative [&_span]:!text-white ${branding.logoUrl && !branding.showName ? "self-start rounded-xl bg-white px-3 py-2" : ""}`}>
          <Logo branding={branding} />
        </div>
        <div className="relative mt-auto max-w-md">
          <h1 className="text-4xl font-semibold leading-tight tracking-tight">Where Hattrick&apos;s content gets made, reviewed and approved.</h1>
          <ul className="mt-10 space-y-6">
            {FEATURES.map((f) => (
              <li key={f.title} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 ring-1 ring-white/15">
                  <f.icon className="h-5 w-5 text-brand-200" />
                </span>
                <span>
                  <span className="block font-semibold">{f.title}</span>
                  <span className="block text-sm text-zinc-400">{f.text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>
      <section className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-sm">
          <div className="mb-8 lg:hidden">
            <Logo branding={branding} />
          </div>
          <h2 className="text-2xl font-semibold tracking-tight">Sign in</h2>
          <p className="mb-8 mt-1.5 text-sm text-zinc-500">Tasks, content calendars and creative reviews.</p>
          <ClearError />
          {message && <div className="mb-5 rounded-lg bg-rose-50 p-3 text-sm text-rose-700 ring-1 ring-rose-600/15 ring-inset">{message}</div>}
          <LoginForm next={typeof next === "string" ? next : undefined} />
        </div>
      </section>
    </main>
  );
}
