import { auth } from "@clerk/nextjs/server";
import { redirect } from "next/navigation";
import { TaskChooseOrganization } from "@clerk/nextjs";

export default async function Onboarding() {
  const { userId, orgId } = await auth({ treatPendingAsSignedOut: false });
  if (!userId) redirect("/sign-in");
  if (orgId) redirect("/app");

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col items-center justify-center gap-8 p-6">
      <div className="text-center">
        <h1 className="h1">Set up your workspace</h1>
        <p className="muted mt-2 max-w-lg">
          A workspace holds your whole portfolio, like your holding company or family office. Choose one you belong
          to, or create a new one. You&apos;ll add each business inside it next.
        </p>
      </div>
      <TaskChooseOrganization redirectUrlComplete="/app" />
    </main>
  );
}
