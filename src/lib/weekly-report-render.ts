import type { Briefing, Workspace } from "@/db/schema";
import type { Portfolio } from "./portfolio";
import { daysUntil, formatDate, formatValue } from "./format";

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const SEVERITY_COLOR = { urgent: "#b42318", attention: "#b54708", info: "#175cd3" } as const;
const HEALTH_LABEL = { healthy: "Healthy", attention: "Needs attention", urgent: "Urgent", no_data: "No data yet" } as const;
const HEALTH_COLOR = { healthy: "#067647", attention: "#b54708", urgent: "#b42318", no_data: "#667085" } as const;

function change(current: number, before: number | undefined, unit: string) {
  if (before === undefined || before === current) return "";
  const diff = current - before;
  const sign = diff > 0 ? "+" : "−";
  const abs = unit === "usd" ? formatValue(Math.abs(diff), "usd") : formatValue(Math.abs(diff), unit);
  return `${sign}${abs} this week`;
}

export function renderWeeklyReport(
  ws: Workspace,
  p: Portfolio,
  briefing: Briefing | undefined,
  weekAgo: Map<string, number>,
) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const today = new Date().toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" });
  const overdue = p.upcoming.filter((o) => daysUntil(o.dueDate) < 0);
  const next14 = p.upcoming.filter((o) => {
    const d = daysUntil(o.dueDate);
    return d >= 0 && d <= 14;
  });

  const text: string[] = [`${ws.name}: weekly portfolio report, ${today}`, ""];
  const h: string[] = [];
  const cell = "padding:6px 0;border-bottom:1px solid #eaecf0;font-size:14px;vertical-align:top";

  h.push(`<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:640px;margin:0 auto;color:#1f1f1d">`);
  h.push(`<p style="margin:0;color:#667085;font-size:13px">${esc(ws.name)} · ${esc(today)}</p>`);
  h.push(`<h1 style="margin:4px 0 20px;font-size:22px;font-weight:600">Your week across ${p.entities.length} ${p.entities.length === 1 ? "business" : "businesses"}</h1>`);

  // Summary tiles
  const tiles: [string, string][] = [
    ["MRR", formatValue(p.totals.mrr, "usd")],
    ["Due in 30 days", String(p.totals.due30)],
    ["Overdue", String(p.totals.overdue)],
    ["Need attention", String(p.totals.needsAttention)],
  ];
  h.push(`<table role="presentation" width="100%" style="border-collapse:collapse;margin-bottom:24px"><tr>`);
  for (const [label, value] of tiles) {
    h.push(`<td style="background:#f5f5f3;border-radius:8px;padding:12px;width:25%"><div style="font-size:12px;color:#667085">${label}</div><div style="font-size:20px;font-weight:600">${value}</div></td><td style="width:8px"></td>`);
  }
  h.push(`</tr></table>`);
  text.push(tiles.map(([l, v]) => `${l}: ${v}`).join(" · "), "");

  // Briefing
  if (briefing) {
    h.push(`<h2 style="font-size:16px;margin:0 0 8px">What needs you</h2>`);
    h.push(`<p style="margin:0 0 12px;font-size:14px;font-weight:500">${esc(briefing.summary)}</p>`);
    text.push("WHAT NEEDS YOU", briefing.summary);
    for (const item of briefing.items) {
      h.push(
        `<p style="margin:0 0 10px;font-size:14px;padding-left:10px;border-left:3px solid ${SEVERITY_COLOR[item.severity]}"><strong>${esc(item.heading)}</strong>${item.entityName ? ` <span style="color:#667085">· ${esc(item.entityName)}</span>` : ""}<br>${esc(item.body)}<br><span style="font-size:12px;color:#667085">Source: ${esc(item.sources.join(", "))}</span></p>`,
      );
      text.push(`- ${item.heading}: ${item.body} (Source: ${item.sources.join(", ")})`);
    }
    text.push("");
  }

  // Businesses
  h.push(`<h2 style="font-size:16px;margin:24px 0 8px">Businesses</h2>`);
  text.push("BUSINESSES");
  for (const v of p.entities) {
    h.push(`<div style="border:1px solid #eaecf0;border-radius:10px;padding:12px 14px;margin-bottom:10px">`);
    h.push(`<div style="font-weight:600;font-size:15px">${esc(v.entity.name)} <span style="font-weight:500;font-size:12px;color:${HEALTH_COLOR[v.health]}">· ${HEALTH_LABEL[v.health]}</span></div>`);
    text.push(`${v.entity.name} (${HEALTH_LABEL[v.health]})`);
    if (v.metrics.length) {
      h.push(`<table role="presentation" width="100%" style="border-collapse:collapse;margin-top:6px">`);
      for (const m of v.metrics.slice(0, 6)) {
        const c = change(m.value, weekAgo.get(`${v.entity.id}:${m.key}`), m.unit);
        h.push(`<tr><td style="${cell};color:#475467">${esc(m.label)}</td><td style="${cell};text-align:right;font-weight:600">${formatValue(m.value, m.unit)}${c ? `<br><span style="font-weight:400;font-size:12px;color:#667085">${c}</span>` : ""}</td></tr>`);
        text.push(`  ${m.label}: ${formatValue(m.value, m.unit)}${c ? ` (${c})` : ""}`);
      }
      h.push(`</table>`);
    } else {
      h.push(`<p style="margin:6px 0 0;font-size:13px;color:#667085">No numbers synced yet.</p>`);
    }
    if (v.flags.length) h.push(`<p style="margin:8px 0 0;font-size:13px;color:#b54708">${esc(v.flags.join(" · "))}</p>`);
    h.push(`</div>`);
  }
  text.push("");

  // Deadlines
  const deadlineRows = [...overdue, ...next14];
  h.push(`<h2 style="font-size:16px;margin:24px 0 8px">Deadlines: overdue and next 14 days</h2>`);
  text.push("DEADLINES");
  if (deadlineRows.length) {
    h.push(`<table role="presentation" width="100%" style="border-collapse:collapse">`);
    for (const o of deadlineRows) {
      const d = daysUntil(o.dueDate);
      const when = d < 0 ? `${-d}d overdue` : d === 0 ? "Today" : formatDate(o.dueDate);
      h.push(`<tr><td style="${cell}"><strong>${esc(o.title)}</strong><br><span style="font-size:12px;color:#667085">${esc(o.entityName)}${o.ownerName ? ` · ${esc(o.ownerName)}` : ""}</span></td><td style="${cell};text-align:right;white-space:nowrap;color:${d < 0 ? "#b42318" : "#1f1f1d"}">${when}</td></tr>`);
      text.push(`- ${o.title} (${o.entityName}): ${when}`);
    }
    h.push(`</table>`);
  } else {
    h.push(`<p style="font-size:14px;color:#667085">Nothing overdue and nothing due in the next two weeks.</p>`);
    text.push("Nothing overdue or due in the next two weeks.");
  }

  h.push(`<p style="margin:28px 0"><a href="${esc(appUrl)}/app" style="display:inline-block;background:#1f1f1d;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:14px">Open the dashboard</a></p>`);
  h.push(`<p style="font-size:12px;color:#667085">Numbers come from your connected sources as of their last sync. Change this email in <a href="${esc(appUrl)}/app/settings/notifications" style="color:#667085">notification settings</a>.</p>`);
  h.push(`</div>`);
  text.push("", `Open the dashboard: ${appUrl}/app`, `Notification settings: ${appUrl}/app/settings/notifications`);

  return {
    subject: `Weekly portfolio report · ${ws.name}${overdue.length ? ` · ${overdue.length} overdue` : ""}`,
    html: h.join("\n"),
    text: text.join("\n"),
  };
}

