import "server-only";

/** Sends an email through Resend if RESEND_API_KEY is set; otherwise does nothing. */
export async function sendEmail(to: string[], subject: string, html: string) {
  const key = process.env.RESEND_API_KEY;
  if (!key || to.length === 0) return;
  try {
    await fetch(process.env.RESEND_API_URL || "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM || "Hattrick HQ <hq@example.com>",
        to,
        subject,
        html,
      }),
    });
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
