import "server-only";

/**
 * Sends an email through Resend if RESEND_API_KEY is set; otherwise does nothing.
 * Never throws: a failed email must not undo the comment or task it belongs to.
 * Failures are logged (visible in Vercel's runtime logs) instead of being dropped.
 */
export async function sendEmail(to: string[], subject: string, html: string) {
  const key = process.env.RESEND_API_KEY;
  if (to.length === 0) return;
  if (!key) {
    console.warn("Email not sent: RESEND_API_KEY is not set");
    return;
  }
  if (!process.env.EMAIL_FROM) console.warn("EMAIL_FROM is not set; Resend will refuse the example.com sender");
  try {
    const res = await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Hattrick HQ <hq@example.com>",
        to,
        subject,
        html,
      }),
    });
    if (!res.ok) {
      // Resend answers 4xx (e.g. unverified sender domain, bad key) without throwing.
      console.error(`Email to ${to.length} recipient(s) failed: Resend ${res.status} ${await res.text().catch(() => "")}`);
    }
  } catch (e) {
    console.error("Email send failed", e);
  }
}

export function siteUrl(path = "") {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "") + path;
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
