import { NextResponse } from "next/server";
import { db } from "@/db";
import { syncWorkspace } from "@/lib/sync";
import { generateBriefing } from "@/lib/ai";
import { hasAccess } from "@/lib/plans";
import { emailReady } from "@/lib/email";
import { sendWeeklyReport } from "@/lib/weekly-report";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Runs daily (vercel.json): sync every active workspace and write its morning
 * briefing. On Mondays it also emails the weekly report. Add ?weekly=1 to force
 * the weekly email on another day.
 */
export async function GET(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const weekly = new Date().getUTCDay() === 1 || new URL(req.url).searchParams.get("weekly") === "1";

  const workspaces = (await db.query.workspaces.findMany()).filter(hasAccess);
  const report = [];

  for (const ws of workspaces) {
    const results = await syncWorkspace(ws.id);
    let briefing = false;
    if (process.env.ANTHROPIC_API_KEY) {
      try {
        await generateBriefing(ws.id, null);
        briefing = true;
      } catch {
        /* no businesses yet, or model error: skip */
      }
    }
    let emailed = 0;
    let emailError: string | undefined;
    if (weekly && emailReady()) {
      try {
        emailed = (await sendWeeklyReport(ws)).sent;
      } catch (e) {
        emailError = e instanceof Error ? e.message : "send failed";
      }
    }
    report.push({
      workspaceId: ws.id,
      synced: results.filter((r) => r.ok).length,
      failed: results.filter((r) => !r.ok).length,
      briefing,
      emailed,
      emailError,
    });
  }

  return NextResponse.json({ workspaces: report.length, weekly, report });
}
