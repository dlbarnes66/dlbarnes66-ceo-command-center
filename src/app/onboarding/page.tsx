import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { OrganizationList, TaskChooseOrganization } from "@clerk/nextjs";

export const dynamic = "force-dynamic";

export default async function Onboarding() {
  const { userId, orgId, sessionStatus } = await auth({ treatPendingAsSignedOut: false });
  if (!userId) redirect("/sign-in");
  if (orgId) redirect("/app");

  // A "pending" session has Clerk's choose-organization task open; Clerk's task
  // component handles it. Otherwise (for example when personal accounts are
  // allowed) that component renders nothing, so show the organization list.
  const pending = sessionStatus === "pending";

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 p-6">
      <div className="text-center">
        <h1 className="h1">Set up your workspace</h1>
        <p className="muted mt-2 max-w-lg">
          A workspace holds your whole portfolio, like your holding company or family office. Choose one you belong
          to, or create a new one. You&apos;ll add each business inside it next.
        </p>
      </div>
      {pending ? (
        <TaskChooseOrganization redirectUrlComplete="/app" />
      ) : (
        <OrganizationList hidePersonal afterSelectOrganizationUrl="/app" afterCreateOrganizationUrl="/app" />
      )}
      <p className="text-xs text-ink-muted">
        Nothing showing? Refresh the page. If it stays empty, check that Organizations are turned on in Clerk.
      </p>
    </main>
  );
}
