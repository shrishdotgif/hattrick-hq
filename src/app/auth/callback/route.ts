import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";

/** Only a path on this site, so the cookie can't send anyone elsewhere. */
function safeNext(raw: string | undefined) {
  if (!raw) return "/";
  let next: string;
  try {
    next = decodeURIComponent(raw);
  } catch {
    return "/";
  }
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/";
}

/** Sign-in started somewhere this browser can't see (another address, app or browser). */
function friendlyError(message: string) {
  if (/code verifier|PKCE|flow state|auth code/i.test(message)) {
    return "Sign-in didn't finish in this browser. Tap Team sign in with Google again and stay in this browser until it's done. If you opened HQ from another app, open it in Safari or Chrome first.";
  }
  return message;
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const errorDescription = searchParams.get("error_description");
  if (errorDescription) {
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(errorDescription)}`);
  }
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    // The same sign-in link can be opened twice (a phone preloading it, a double tap,
    // the back button). The first one signs in and uses up the one-time code, so if
    // the person is already signed in, carry on instead of showing an error.
    const signedIn = !error || (await supabase.auth.getClaims()).data?.claims?.sub;
    if (signedIn) {
      const jar = await cookies();
      const next = safeNext(jar.get("hq_next")?.value);
      jar.delete("hq_next");
      return NextResponse.redirect(`${origin}${next}`);
    }
    return NextResponse.redirect(`${origin}/login?error=${encodeURIComponent(friendlyError(error.message))}`);
  }
  return NextResponse.redirect(`${origin}/login`);
}
