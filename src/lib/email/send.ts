import "server-only";

import { resendEmailProps } from "@/lib/config/server-props";
import { siteOrigin } from "@/lib/config/env";
import { projectSlug, projectSlugLabel } from "@/lib/config/slug";
import { deliverEmail, type DeliverResult } from "@/lib/email/deliver";
import { buildEmailPayload, EmailMessageError } from "@/lib/email/message";

export type SendResult = DeliverResult | { ok: false; error: "invalid_message"; retryable: false };

export type OutboundEmail = {
  to: string;
  subject: string;
  eyebrow: string;
  title: string;
  message: string;
};

// REST, not a Workers binding: this process runs on Vercel.
// Nothing is sent until a caller invokes this function.
export async function sendAutomatedEmail(input: OutboundEmail): Promise<SendResult> {
  const resend = resendEmailProps(process.env);
  const origin = siteOrigin(process.env);
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!resend || !origin || !slug) {
    return { ok: false, error: "email_unavailable", retryable: false };
  }

  let message;
  try {
    message = buildEmailPayload({
      ...input,
      from: resend.from,
      templateId: resend.templateId,
      appName: projectSlugLabel(slug),
      appUrl: origin,
    });
  } catch (error) {
    if (error instanceof EmailMessageError) {
      return { ok: false, error: "invalid_message", retryable: false };
    }
    throw error;
  }

  return deliverEmail(message, { fetchImpl: fetch, token: resend.apiKey });
}
