import "server-only";

/** Email goes out through Resend (same setup as FundOS). Without a key, nothing is sent. */
export const emailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.MAIL_FROM);

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export async function sendEmail(opts: { to: string; subject: string; html: string; text: string }) {
  if (!emailReady()) throw new Error("Email isn't set up yet. Add RESEND_API_KEY and MAIL_FROM.");
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: process.env.MAIL_FROM, to: [opts.to], subject: opts.subject, html: opts.html, text: opts.text }),
    cache: "no-store",
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Resend rejected the email (${res.status}). ${detail.slice(0, 200)}`);
  }
}
