import { LoginForm } from "./login-form";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error, next } = await searchParams;
  let message = typeof error === "string" ? error : null;
  if (message && /invited|Database error/i.test(message)) {
    message = "This email hasn't been invited to Hattrick HQ yet. Ask your Hattrick admin for an invite.";
  }
  if (message === "no_profile") message = "Your account isn't set up yet. Ask your Hattrick admin for an invite.";
  return (
    <main className="min-h-screen grid place-items-center bg-zinc-50 p-6">
      <div className="w-full max-w-sm rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm">
        <div className="mb-6">
          <div className="text-2xl font-bold tracking-tight">Hattrick HQ</div>
          <p className="text-sm text-zinc-500 mt-1">Tasks, content calendars and reviews.</p>
        </div>
        {message && <div className="mb-4 rounded-lg bg-red-50 p-3 text-sm text-red-700">{message}</div>}
        <LoginForm next={typeof next === "string" ? next : undefined} />
      </div>
    </main>
  );
}
