"use client";

import dynamic from "next/dynamic";

import type { AppShellProps } from "./app-shell";

const AppShell = dynamic(() => import("./app-shell").then((module) => module.AppShell));

export function AppShellLoader(props: AppShellProps) {
  return <AppShell {...props} />;
}
