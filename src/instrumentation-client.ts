import * as Sentry from "@sentry/nextjs";

import { sentryBrowserOptions } from "@/lib/config/public-props";

const options = sentryBrowserOptions(process.env.NEXT_PUBLIC_SENTRY_DSN, process.env.NODE_ENV);

if (options) {
  Sentry.init({
    ...options,
    replaysSessionSampleRate: 0.1,
    replaysOnErrorSampleRate: 1.0,
    enableLogs: true,
    integrations: [Sentry.replayIntegration()],
  });
}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
