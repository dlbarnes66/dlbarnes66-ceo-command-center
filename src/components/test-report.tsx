"use client";

import { ActionForm, SubmitButton } from "./forms";
import { sendTestReport } from "@/app/app/actions";

export function TestReportButton() {
  return (
    <ActionForm action={sendTestReport} className="!space-y-2">
      <SubmitButton variant="default" pending="Sending…">Send me this week&apos;s report now</SubmitButton>
    </ActionForm>
  );
}
