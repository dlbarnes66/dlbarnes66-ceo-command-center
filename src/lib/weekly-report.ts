import "server-only";
import { clerkClient } from "@clerk/nextjs/server";
import { and, eq, lte, gte } from "drizzle-orm";
import { db, schema } from "@/db";
import { loadPortfolio, latestBriefing } from "./portfolio";
import { generateBriefing } from "./ai";
import { sendEmail } from "./email";
import { renderWeeklyReport } from "./weekly-report-render";

type Recipient = { userId: string; email: string; name: string };

/** Admins get the weekly report unless they turn it off; members only if they turn it on. */
export async function weeklyRecipients(ws: schema.Workspace): Promise<Recipient[]> {
  const client = await clerkClient();
  const { data: members } = await client.organizations.getOrganizationMembershipList({
    organizationId: ws.clerkOrgId,
    limit: 100,
  });
  const prefs = await db.query.emailPreferences.findMany({ where: eq(schema.emailPreferences.workspaceId, ws.id) });
  const pref = new Map(prefs.map((p) => [p.clerkUserId, p.weeklyReport]));

  return members.flatMap((m) => {
    const u = m.publicUserData;
    if (!u?.userId || !u.identifier?.includes("@")) return [];
    const wants = pref.get(u.userId) ?? m.role === "org:admin";
    return wants ? [{ userId: u.userId, email: u.identifier, name: u.firstName ?? "" }] : [];
  });
}

/** Value of each (entity, key) about a week ago, to show "this week" changes. */
async function weekAgoValues(workspaceId: string) {
  const to = new Date(Date.now() - 6.5 * 86_400_000);
  const from = new Date(Date.now() - 14 * 86_400_000);
  const rows = await db.query.metricSnapshots.findMany({
    where: and(
      eq(schema.metricSnapshots.workspaceId, workspaceId),
      gte(schema.metricSnapshots.capturedAt, from),
      lte(schema.metricSnapshots.capturedAt, to),
    ),
  });
  const latest = new Map<string, { value: number; at: number }>();
  for (const r of rows) {
    const k = `${r.entityId}:${r.key}`;
    const t = r.capturedAt.getTime();
    if (!latest.has(k) || latest.get(k)!.at < t) latest.set(k, { value: Number(r.value), at: t });
  }
  return new Map([...latest].map(([k, v]) => [k, v.value]));
}

/** Builds the report once per workspace and sends it to each recipient (or just `onlyTo`). */
export async function sendWeeklyReport(ws: schema.Workspace, onlyTo?: Recipient) {
  const recipients = onlyTo ? [onlyTo] : await weeklyRecipients(ws);
  if (!recipients.length) return { sent: 0 };

  const portfolio = await loadPortfolio(ws.id);
  let briefing = await latestBriefing(ws.id);
  const stale = !briefing || Date.now() - briefing.createdAt.getTime() > 24 * 3600_000;
  if (stale && process.env.ANTHROPIC_API_KEY && portfolio.entities.length) {
    briefing = await generateBriefing(ws.id, null).catch(() => briefing);
  }
  const report = renderWeeklyReport(ws, portfolio, briefing, await weekAgoValues(ws.id));

  let sent = 0;
  for (const r of recipients) {
    await sendEmail({ to: r.email, ...report });
    sent++;
  }
  await db.insert(schema.auditLog).values({
    workspaceId: ws.id,
    actorUserId: onlyTo?.userId ?? null,
    action: onlyTo ? "report.test_sent" : "report.weekly_sent",
    meta: { recipients: sent },
  });
  return { sent };
}
