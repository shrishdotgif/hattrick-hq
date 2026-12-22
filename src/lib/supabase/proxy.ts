import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { safeNext } from "@/lib/sign-in";

// /api/branding serves the workspace logo and tab icon, which the sign-in page shows too.
const PUBLIC_PATHS = ["/login", "/auth", "/api/branding"];

/**
 * The site's own address (NEXT_PUBLIC_SITE_URL), when it is a custom domain.
 * Sign-in keeps a one-time code in a cookie on the address where it started, so
 * starting on *.vercel.app and coming back on the custom domain (or the other way
 * round) fails with "PKCE code verifier not found". Keeping everyone on one
 * address avoids that.
 */
function canonicalHost() {
  try {
    const host = new URL(process.env.NEXT_PUBLIC_SITE_URL?.trim() ?? "").host;
    return host && !host.endsWith(".vercel.app") ? host : null;
  } catch {
    return null;
  }
}

export async function updateSession(request: NextRequest) {
  // Production *.vercel.app addresses send people to the custom domain. Preview
  // deployments are left alone, and so is a sign-in already coming back (/auth).
  const canonical = canonicalHost();
  const host = request.headers.get("host") ?? "";
  if (
    canonical &&
    process.env.VERCEL_ENV === "production" &&
    host.endsWith(".vercel.app") &&
    !request.nextUrl.pathname.startsWith("/auth") &&
    (request.method === "GET" || request.method === "HEAD")
  ) {
    const url = request.nextUrl.clone();
    url.protocol = "https:";
    url.host = canonical;
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  // If the Supabase redirect allow-list doesn't match this URL exactly, Supabase
  // falls back to the Site URL and the sign-in code lands on the wrong page.
  // Hand it to the callback so the sign-in still completes.
  const code = request.nextUrl.searchParams.get("code");
  if ((code || request.nextUrl.searchParams.get("error_description")) && !request.nextUrl.pathname.startsWith("/auth")) {
    const url = request.nextUrl.clone();
    url.pathname = "/auth/callback";
    return NextResponse.redirect(url);
  }

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // getClaims checks the sign-in token locally (no trip to Supabase on every click),
  // and still refreshes the session cookie when it is about to expire.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims?.sub ?? null;

  const path = request.nextUrl.pathname;
  if (!user && !PUBLIC_PATHS.some((p) => path.startsWith(p))) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // Remember where they were going (e.g. a shared client link) to send them there after sign-in.
    if (path !== "/") url.searchParams.set("next", path + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  // An old sign-in tab opened by someone who is already signed in: take them in.
  // "no_profile" stays, because the app itself sends them here with that message.
  if (user && path === "/login" && request.method === "GET" && request.nextUrl.searchParams.get("error") !== "no_profile") {
    const redirect = NextResponse.redirect(new URL(safeNext(request.nextUrl.searchParams.get("next")), request.url));
    // Keep a session that was refreshed just above.
    response.cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
    return redirect;
  }
  return response;
}
