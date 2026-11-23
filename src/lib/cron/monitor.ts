import { cronMonitorSlug } from "../config/slug";

export function cronMonitor(slug: string) {
  return {
    slug: cronMonitorSlug(slug),
    schedule: { type: "crontab" as const, value: "0 0 * * *" },
    checkinMargin: 5,
    maxRuntime: 1,
    timezone: "UTC" as const,
  };
}
