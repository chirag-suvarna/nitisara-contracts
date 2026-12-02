"use client";

import { AuthDialog } from "./auth-dialog";

export function LoginForm({
  purpose = "account",
  intent = null,
}: {
  purpose?: "draft" | "account";
  intent?: string | null;
}) {
  return (
    <AuthDialog
      embedded
      open
      purpose={purpose}
      intent={intent}
      onClose={() => {}}
      onViewer={() => {}}
    />
  );
}
