import { parseArgs } from "node:util";

import { siteOrigin } from "../src/lib/config/env";
import { projectSlug, projectSlugLabel } from "../src/lib/config/slug";
import { deliverEmail } from "../src/lib/email/deliver";
import { buildEmailPayload, EmailMessageError } from "../src/lib/email/message";

const { values } = parseArgs({
  options: {
    to: { type: "string" },
    subject: { type: "string" },
    eyebrow: { type: "string" },
    title: { type: "string" },
    message: { type: "string" },
  },
});

async function main(): Promise<void> {
  const missingFlags = (["to", "subject", "eyebrow", "title", "message"] as const).filter((name) => !values[name]);
  const missingEnv = ["RESEND_FROM", "RESEND_API_KEY", "RESEND_TEMPLATE_ID", "NEXT_PUBLIC_SITE_URL"]
    .filter((name) => !process.env[name]);

  if (missingFlags.length > 0 || missingEnv.length > 0) {
    if (missingFlags.length > 0) console.error(`Missing flags: ${missingFlags.map((name) => `--${name}`).join(", ")}`);
    if (missingEnv.length > 0) console.error(`Missing env: ${missingEnv.join(", ")}`);
    process.exit(1);
  }

  const from = process.env.RESEND_FROM ?? "";
  const token = process.env.RESEND_API_KEY ?? "";
  const templateId = process.env.RESEND_TEMPLATE_ID ?? "";
  const origin = siteOrigin(process.env);
  const slug = projectSlug(process.env.PROJECT_SLUG);
  if (!origin || !slug) {
    console.error("email_unavailable");
    process.exit(1);
  }

  let message;
  try {
    message = buildEmailPayload({
      to: values.to,
      from,
      templateId,
      subject: values.subject,
      eyebrow: values.eyebrow,
      title: values.title,
      message: values.message,
      appName: projectSlugLabel(slug),
      appUrl: origin,
    });
  } catch (error) {
    if (error instanceof EmailMessageError) {
      console.error("invalid_message");
      process.exit(1);
    }
    throw error;
  }

  const result = await deliverEmail(message, { fetchImpl: fetch, token });
  if (!result.ok) {
    console.error(result.error);
    process.exit(result.retryable ? 75 : 1);
  }

  console.log("queued");
}

main().catch(() => {
  console.error("email_unavailable");
  process.exit(1);
});
