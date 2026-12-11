import { and, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getTenant } from "@/lib/tenant";
import { emailReady } from "@/lib/email";
import { PageHeader } from "@/components/ui";
import { SubmitButton } from "@/components/forms";
import { TestReportButton } from "@/components/test-report";
import { setWeeklyReport } from "../../actions";

export const dynamic = "force-dynamic";

export default async function NotificationsPage() {
  const ctx = await getTenant();
  const pref = await db.query.emailPreferences.findFirst({
    where: and(
      eq(schema.emailPreferences.workspaceId, ctx.workspace.id),
      eq(schema.emailPreferences.clerkUserId, ctx.userId),
    ),
  });
  const on = pref?.weeklyReport ?? ctx.isAdmin;
  const ready = emailReady();

  return (
    <>
      <PageHeader title="Email" sub="Your email settings for this workspace." />
      {!ready && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">
          Email isn&apos;t set up yet. Add <code>RESEND_API_KEY</code> and <code>MAIL_FROM</code> to the environment.
        </p>
      )}
      <section className="card max-w-2xl p-5">
        <h2 className="h2">Weekly portfolio report</h2>
        <p className="muted mt-1">
          Every Monday morning: the AI briefing, each business&apos;s numbers with this week&apos;s changes, and anything
          overdue or due in the next two weeks. Admins get it by default; members can turn it on.
        </p>
        <form action={setWeeklyReport} className="mt-4 flex items-center gap-3">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="weeklyReport" defaultChecked={on} className="h-4 w-4" />
            Send me the weekly report
          </label>
          <SubmitButton variant="default" pending="Saving…">Save</SubmitButton>
        </form>
        <div className="mt-5 border-t border-line pt-4">
          <TestReportButton />
        </div>
      </section>
    </>
  );
}
