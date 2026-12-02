import * as Sentry from "@sentry/nextjs";

import { sentryNodeOptions } from "@/lib/config/server-props";

const options = sentryNodeOptions(process.env);

if (options) {
  Sentry.init({
    ...options,
    includeLocalVariables: false,
    enableLogs: true,
  });
}
