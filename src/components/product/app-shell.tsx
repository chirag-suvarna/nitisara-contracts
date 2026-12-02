"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import dynamic from "next/dynamic";

import { useRouter } from "next/navigation";

import { supabasePublicProps } from "@/lib/config/public-props";
import { restoreWorkspaceIntent } from "@/lib/auth/sign-in-intent";

import { uploadedTemplate } from "@/lib/contracts/assemble";

import { customTemplate } from "@/lib/contracts/catalog";

import type { CheckoutCycle } from "@/lib/contracts/checkout";

import { displayName, initialsOf } from "@/lib/contracts/overview";

import { canGenerate, isPaidPlan, planAllowance, planByKey, usageRing } from "@/lib/contracts/plans";


import type { PublicContract, PublicTemplate, ShellData, Viewer } from "@/lib/contracts/records";

import type { ContractTemplate, Plan } from "@/lib/contracts/types";

import { createClient } from "@/lib/supabase/client";

import { AdminPanel } from "./admin-views";

import { AuthDialog } from "./auth-dialog";

import { BillingReturn } from "./billing-dialog";

import { apiJson, errorText, readSessionJson, SIGN_IN_INTENT, writeSessionJson } from "./client-api";

import { GeneratorDialog } from "./generator-dialog";

import { Icon } from "./icons";

import { SettingsDialog } from "./settings-dialog";
import workspace from "./workspace-pages.module.css";
import {
  DoneLoadingSkeleton,
  ReviewLoadingSkeleton,
  TemplatesLoadingSkeleton,
  WorkspaceFooterLoadingSkeleton,
  WorkspaceHowLoadingSkeleton,
} from "./workspace-skeletons";
import { WorkspaceHero } from "./workspace-hero";

import { SlaIntakeDialog, type SlaIntakeResult, type SlaIntakeSubmission } from "./sla-intake-dialog";

import { closeMenu, ShellEffects } from "./shell-effects";

import { TemplateBuilder } from "./template-builder";

import { useTheme } from "./theme-client";

const DoneView = dynamic(() => import("./library-views").then((module) => module.DoneView), {
  loading: () => <DoneLoadingSkeleton />,
});

const ReviewView = dynamic(() => import("./library-views").then((module) => module.ReviewView), {
  loading: () => <ReviewLoadingSkeleton />,
});

const TemplatesView = dynamic(() => import("./templates-view").then((module) => module.TemplatesView), {
  loading: () => <TemplatesLoadingSkeleton />,
});

const WorkspaceHowItWorks = dynamic(() => import("./workspace-how").then((module) => module.WorkspaceHowItWorks), {
  loading: () => <WorkspaceHowLoadingSkeleton />,
});

const WorkspaceFooter = dynamic(() => import("./workspace-footer").then((module) => module.WorkspaceFooter), {
  loading: () => <WorkspaceFooterLoadingSkeleton />,
});

function DeferredWorkspaceSection({ children, fallback }: { children: ReactNode; fallback: ReactNode }) {
  const sectionRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    if (typeof IntersectionObserver === "undefined") {
      setReady(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setReady(true);
      observer.disconnect();
    }, { rootMargin: "480px 0px" });
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return <div ref={sectionRef}>{ready ? children : fallback}</div>;
}

type View =

  | "templates"

  | "done"

  | "review"

  | "admin-overview"

  | "admin-users"

  | "admin-plans"

  | "admin-contracts"

  | "admin-reviews"

  | "admin-access";

const RING_C = 153.94;

const PLAIN_PREFERENCE = "cg-plain-preview";

function uploadCard(item: PublicTemplate, catalog: readonly ContractTemplate[]): ContractTemplate {

  const added = Date.parse(item.createdAt);

  return {

    ...uploadedTemplate(item, item.id, catalog),

    added: Number.isNaN(added) ? undefined : added,

  };

}

export function AppShell(shell: ShellData & {
  checkout: { id: string; cancelled: boolean; subscription?: boolean } | null;
  initialTemplateId?: string | null;
  openPlans?: boolean;
}) {

  const router = useRouter();

  const theme = useTheme();

  const toastTimer = useRef<number | null>(null);

  const [view, setView] = useState<View>("templates");

  const [doneVisited, setDoneVisited] = useState(false);

  const [reviewVisited, setReviewVisited] = useState(false);

  const [adminMode, setAdminMode] = useState(false);


  const [template, setTemplate] = useState<ContractTemplate | null>(null);

  const [generatorOpen, setGeneratorOpen] = useState(false);

  const [slaIntakeOpen, setSlaIntakeOpen] = useState(false);
  const slaIntakeTrigger = useRef<HTMLElement | null>(null);

  const [previewOnly, setPreviewOnly] = useState(false);

  const [reviewSelection, setReviewSelection] = useState<string | null>(null);
  const reviewDirty = useRef(false);
  const trackReviewEdits = useCallback((dirty: boolean) => { reviewDirty.current = dirty; }, []);
  const canLeaveReview = () => !reviewDirty.current || window.confirm("Discard unsaved review edits?");

  const [settingsTab, setSettingsTab] = useState<"account" | "usage" | "plans">("account");

  const finishedAuth = useRef(false);

  const publicTemplateHandled = useRef(false);

  const publicPlansHandled = useRef(false);

  const [authOpen, setAuthOpen] = useState(false);
  const [authPurpose, setAuthPurpose] = useState<"draft" | "account">("account");

  const [billing, setBilling] = useState<CheckoutCycle | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);

  const [toast, setToast] = useState("");

  const [plain, setPlain] = useState(false);

  const sessionUserId = shell.viewer?.id;

  const [contracts, setRemoteContracts] = useState<PublicContract[]>([]);

  const [remoteTemplates, setRemoteTemplates] = useState<PublicTemplate[]>([]);

  const [contractsLoadedFor, setContractsLoadedFor] = useState<string | null>(null);

  const [templatesLoadedFor, setTemplatesLoadedFor] = useState<string | null>(null);

  const [planOverride, setPlanOverride] = useState<Plan[] | null>(null);

  const [localViewer, setLocalViewer] = useState<Viewer | null>(null);

  const [contractsReady, setContractsReady] = useState(false);

  const [templatesReady, setTemplatesReady] = useState(false);

  const [listError, setListError] = useState("");

  const [templateError, setTemplateError] = useState("");

  const [contractsTruncated, setContractsTruncated] = useState(false);

  const [templatesTruncated, setTemplatesTruncated] = useState(false);

  const [contractsRevision, setContractsRevision] = useState(0);

  const [advisorPendingCount, setAdvisorPendingCount] = useState<number | null>(null);

  const [templatesRevision, setTemplatesRevision] = useState(0);

  const contractsOwner = useRef<{ id: string; store: ShellData["store"] } | null>(null);

  const templatesOwner = useRef<{ id: string; store: ShellData["store"] } | null>(null);

  const showToast = useCallback((message: string) => {

    setToast(message);

    if (toastTimer.current) window.clearTimeout(toastTimer.current);

    toastTimer.current = window.setTimeout(() => setToast(""), 4000);

  }, []);

  const onPlans = useCallback((plans: Plan[]) => {

    setPlanOverride(plans);

  }, []);

  const onAdvisorPendingChange = useCallback((pending: number) => {
    setAdvisorPendingCount(pending);
  }, []);

  useEffect(() => {

    return () => {

      if (toastTimer.current) window.clearTimeout(toastTimer.current);

    };

  }, []);

  useEffect(() => {

    setLocalViewer(null);

  }, [shell.viewer]);

  useEffect(() => {

    setPlanOverride(null);

  }, [shell.plans]);

  useEffect(() => {

    if (!shell.isAdmin) setAdminMode(false);

  }, [shell.isAdmin]);

  useEffect(() => {

    setPlain(readSessionJson<unknown>(PLAIN_PREFERENCE) === true);

  }, []);

  useEffect(() => {
    if (!sessionUserId || shell.store !== "ready") {
      contractsOwner.current = null;
      setContractsLoadedFor(null);
      setRemoteContracts([]);
      setContractsTruncated(false);
      setListError("");
      setContractsReady(true);
      return;
    }
    let cancel = false;
    if (contractsOwner.current?.id !== sessionUserId || contractsOwner.current.store !== shell.store) {
      setContractsReady(false);
      setListError("");
      setContractsTruncated(false);
      contractsOwner.current = { id: sessionUserId, store: shell.store };
    }
    void apiJson<{ contracts: PublicContract[]; truncated: boolean }>("/api/v1/contracts").then((result) => {
      if (cancel) return;
      setContractsLoadedFor(sessionUserId);
      if (result.ok && Array.isArray(result.data.contracts)) {
        setRemoteContracts(result.data.contracts);
        setContractsTruncated(Boolean(result.data.truncated));
        setListError("");
      } else {
        setRemoteContracts([]);
        setListError(result.ok ? "Saved contracts could not be listed." : errorText(result.data, "Saved contracts could not be listed."));
      }
      setContractsReady(true);
    });
    return () => { cancel = true; };
  }, [sessionUserId, shell.store, contractsRevision]);

  useEffect(() => {
    if (!sessionUserId || shell.store !== "ready" || !shell.isAdvisor) {
      setAdvisorPendingCount(null);
      return;
    }
    const controller = new AbortController();
    void apiJson<{ contracts: PublicContract[] }>("/api/v1/contracts/review", { signal: controller.signal, cache: "no-store" }).then((result) => {
      if (controller.signal.aborted) return;
      if (result.ok) setAdvisorPendingCount(result.data.contracts.filter((item) => item.review.status === "pending").length);
    });
    return () => controller.abort();
  }, [sessionUserId, shell.store, shell.isAdvisor, contractsRevision]);

  useEffect(() => {
    if (!sessionUserId || shell.store !== "ready") {
      templatesOwner.current = null;
      setTemplatesLoadedFor(null);
      setRemoteTemplates([]);
      setTemplatesTruncated(false);
      setTemplateError("");
      setTemplatesReady(true);
      return;
    }
    let cancel = false;
    if (templatesOwner.current?.id !== sessionUserId || templatesOwner.current.store !== shell.store) {
      setTemplatesReady(false);
      setTemplateError("");
      setTemplatesTruncated(false);
      templatesOwner.current = { id: sessionUserId, store: shell.store };
    }
    void apiJson<{ templates: PublicTemplate[]; truncated: boolean }>("/api/v1/templates").then((result) => {
      if (cancel) return;
      setTemplatesLoadedFor(sessionUserId);
      if (result.ok && Array.isArray(result.data.templates)) {
        setRemoteTemplates(result.data.templates);
        setTemplatesTruncated(Boolean(result.data.truncated));
        setTemplateError("");
      } else {
        setRemoteTemplates([]);
        setTemplateError(result.ok ? "Uploaded templates could not be listed." : errorText(result.data, "Uploaded templates could not be listed."));
      }
      setTemplatesReady(true);
    });
    return () => { cancel = true; };
  }, [sessionUserId, shell.store, templatesRevision]);

  const viewer = localViewer ?? shell.viewer;

  const plans = planOverride ?? shell.plans;

  const visibleContracts = contractsLoadedFor === sessionUserId ? contracts : [];

  const visibleRemoteTemplates = templatesLoadedFor === sessionUserId ? remoteTemplates : [];

  const contractsReadyForViewer = contractsReady && contractsLoadedFor === sessionUserId;

  const templatesReadyForViewer = templatesReady && templatesLoadedFor === sessionUserId;

  const templatesLoading = Boolean(sessionUserId) && shell.store === "ready" && !templatesReadyForViewer;


  const templates = useMemo(

    () => [...shell.catalog, ...visibleRemoteTemplates.map((item) => uploadCard(item, shell.catalog))],

    [shell.catalog, visibleRemoteTemplates],

  );

  const signIn = useCallback((intent: string) => {
    writeSessionJson(SIGN_IN_INTENT, intent);

    finishedAuth.current = false;

    setAuthPurpose(intent.startsWith("generator:") ? "draft" : "account");

    setAuthOpen(true);

  }, []);

  const usageKnown = shell.store !== "unavailable" && contractsLoadedFor === sessionUserId && !listError;

  const used = !usageKnown ? 0 : viewer?.contracts ?? 0;

  const plan = planByKey(plans, viewer?.plan ?? "free");

  const paid = usageKnown && isPaidPlan(plan);

  const openSettings = useCallback((tab: typeof settingsTab) => {
    closeMenu("profile-menu");
    if (!viewer) {
      signIn(tab === "account" ? "settings" : `settings:${tab}`);
      return;
    }
    setSettingsTab(tab);
    setSettingsOpen(true);
  }, [viewer, signIn]);

  const openGenerator = useCallback((item: ContractTemplate, preview = false) => {

    // Drafting stays closed until the person is signed in. The SLA intake is
    // generation, so it uses the same login dialog as every other agreement.
    if (!preview && !viewer) {

      setGeneratorOpen(false);

      signIn(`generator:${item.id}`);

      setSlaIntakeOpen(false);

      return;

    }

    if (!preview && usageKnown && !canGenerate(plan, used)) {

      setGeneratorOpen(false);

      setSlaIntakeOpen(false);

      showToast(plan?.key === "free" ? "The free contract is already used." : `${plan?.name ?? "This plan"} has no contracts left.`);

      openSettings("usage");

      return;

    }

    if (!preview && item.id === "service-level-agreement") {

      if (!shell.riskReviewAvailable) {

        showToast("The SLA risk review is awaiting legal sign-off.");

        return;

      }

      if (!viewer?.profileComplete || viewer.acct !== "active") {

        setGeneratorOpen(false);

        if (!viewer?.profileComplete) openSettings("account");

        else showToast("This account cannot generate contracts.");

        return;

      }

      setTemplate(item);

      setPreviewOnly(false);

      setGeneratorOpen(false);

      setSlaIntakeOpen(true);

      return;

    }

    if (!preview && (!viewer?.profileComplete || viewer.acct !== "active" || shell.store !== "ready")) {

      setGeneratorOpen(false);

      if (shell.store !== "ready") showToast("The document store is unavailable.");

      else if (!viewer?.profileComplete) openSettings("account");

      else showToast("This account cannot generate contracts.");

      return;

    }

    setTemplate(item);

    setPreviewOnly(preview);

    setGeneratorOpen(true);

  }, [viewer, shell.store, shell.riskReviewAvailable, usageKnown, plan, used, showToast, signIn, openSettings]);

  const openTemplate = useCallback((item: ContractTemplate, preview = false) => {
    if (item.id === "service-level-agreement") {
      slaIntakeTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      openGenerator(item, false);
      return;
    }
    openGenerator(item, preview);
  }, [openGenerator]);

  useEffect(() => {
    if (!shell.initialTemplateId || shell.openPlans || publicTemplateHandled.current) return;
    publicTemplateHandled.current = true;
    const selected = shell.catalog.find((item) => item.id === shell.initialTemplateId);
    if (selected) openTemplate(selected);
  }, [shell.initialTemplateId, shell.openPlans, shell.catalog, openTemplate]);

  useEffect(() => {
    if (!shell.openPlans || publicPlansHandled.current) return;
    publicPlansHandled.current = true;
    openSettings("plans");
  }, [shell.openPlans, openSettings]);

  useEffect(() => {
    if (!shell.viewer?.profileComplete) return;
    const intent = readSessionJson<unknown>(SIGN_IN_INTENT);
    if (typeof intent !== "string") return;
    if (intent === "done" || intent === "review") {
      writeSessionJson(SIGN_IN_INTENT, null);
      const restored = restoreWorkspaceIntent(intent, { isAdvisor: shell.isAdvisor, isAdmin: shell.isAdmin });
      if (restored === "done") setDoneVisited(true);
      if (restored === "review") setReviewVisited(true);
      if (restored) setView(restored);
      return;
    }
    if (intent === "settings" || intent.startsWith("settings:")) {
      const requested = intent.slice("settings:".length);
      setSettingsTab(requested === "plans" || requested === "usage" ? requested : "account");
      writeSessionJson(SIGN_IN_INTENT, null);
      setSettingsOpen(true);
      return;
    }
    const isGeneratorIntent = intent.startsWith("generator:");
    const intentId = isGeneratorIntent ? intent.slice("generator:".length) : intent;
    const selected = [customTemplate(), ...shell.catalog, ...visibleRemoteTemplates.map((item) => uploadCard(item, shell.catalog))]
      .find((item) => item.id === intentId);
    if (selected) {
      writeSessionJson(SIGN_IN_INTENT, null);
      (isGeneratorIntent ? openGenerator : openTemplate)(selected);
    } else if (templatesReadyForViewer) writeSessionJson(SIGN_IN_INTENT, null);
  }, [shell.viewer?.id, shell.viewer?.profileComplete, shell.isAdvisor, shell.isAdmin, shell.catalog, visibleRemoteTemplates, templatesReadyForViewer, openTemplate, openGenerator]);

  const allowance = planAllowance(plan);

  const ratio = !usageKnown ? 0 : !Number.isFinite(allowance) || allowance <= 0 ? 1 : Math.min(1, used / allowance);

  const ringLabel = usageKnown ? usageRing(plan, used) : "Usage is unavailable.";

  const label = displayName(viewer?.first ?? "", viewer?.last ?? "", Boolean(viewer));

  const profileInitials = viewer ? initialsOf(label) : "GU";

  const accountKnown = shell.store === "ready" && contractsLoadedFor === sessionUserId && !listError;

  const doneCount = visibleContracts.length;

  const reviewCount = shell.isAdvisor
    ? advisorPendingCount ?? visibleContracts.filter((item) => item.review.status === "pending").length
    : visibleContracts.filter((item) => item.review.status === "pending").length;

  function openUser(next: "templates" | "done" | "review") {

    if (next === "review" && (!shell.isAdvisor || shell.isAdmin)) return;

    if (next !== view && !canLeaveReview()) return;

    if (next !== "templates" && !viewer) return signIn(next);

    setAdminMode(false);

    setView(next);

    if (next === "done") setDoneVisited(true);
    if (next === "review") setReviewVisited(true);

    window.requestAnimationFrame(() => {
      const target = document.getElementById("workspace");
      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      target?.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
    });

  }

  function openAdmin(next: "admin-overview" | "admin-users" | "admin-plans" | "admin-contracts" | "admin-reviews" | "admin-access") {
    if (!canLeaveReview()) return;

    if (!viewer || !shell.isAdmin) return;

    setAdminMode(true);

    setView(next);

    window.scrollTo(0, 0);

  }

  const onSaved = (contract: PublicContract) => {

    setContractsRevision((version) => version + 1);

    setRemoteContracts((prev) => [contract, ...prev.filter((item) => item.id !== contract.id)]);

    setLocalViewer((current) => {

      const base = current ?? shell.viewer;

      return base && { ...base, contracts: base.contracts + 1 };

    });

    showToast("Contract generated — Saved under “Done”. Check the risks beside the document before signing.");

  };

  async function requestReview(contract: PublicContract) {

    const result = await apiJson<{ contract: PublicContract }>("/api/v1/contracts/review", {

      method: "POST",

      body: JSON.stringify({ action: "request", contractId: contract.id }),

    });

    if (!result.ok) {

      showToast(errorText(result.data, "The review request was refused."));

      return;

    }

    setContractsRevision((version) => version + 1);

    setRemoteContracts((prev) => prev.map((item) => item.id === contract.id ? result.data.contract : item));

    showToast("Sent for review.");

  }

  async function logout() {
    if (!canLeaveReview()) return;

    const props = supabasePublicProps(

      process.env.NEXT_PUBLIC_SUPABASE_URL,

      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,

    );

    if (!props) {

      showToast("Sign-in is unavailable right now.");

      return;

    }

    try {

      const { error } = await createClient().auth.signOut();

      if (error) {

        showToast("You could not be logged out. Try again.");

        return;

      }

    } catch {

      showToast("Sign-in is unavailable right now.");

      return;

    }

    closeMenu("profile-menu");

    setView("templates");

    setAdminMode(false);

    setSettingsOpen(false);

    setBilling(null);

    setLocalViewer(null);

    setRemoteContracts([]);

    setRemoteTemplates([]);

    setContractsTruncated(false);

    setTemplatesTruncated(false);

    router.refresh();

  }

  function chooseTheme(choice: "light" | "dark" | "system") {

    theme.choose(choice);

    closeMenu("profile-menu");

  }

  function openLogin() {

    closeMenu("profile-menu");

    setAuthOpen(true);

  }

  return (

    <>

      <ShellEffects />

      <a className="skip" href="#main-content">

        Skip to main content

      </a>

      <div className={workspace.page} data-admin={adminMode ? "true" : "false"}>
      {!adminMode ? <a className={workspace.brand} href="/" aria-label={`${shell.name} home`}>{shell.name}</a> : null}
      {!adminMode ? <WorkspaceHero templates={templates} loading={templatesLoading} /> : null}
      <div className={workspace.layout} data-admin={adminMode ? "true" : "false"} id={adminMode ? undefined : "workspace"}>
      <nav className={adminMode ? "rail rail-admin" : `rail ${workspace.navigation}`} aria-label={adminMode ? "Admin" : "Contracts"}>

        {adminMode ? (

          <>

            <span className="rail-tag" aria-hidden="true">Admin</span>

            <RailButton icon="overview" label="Overview" current={view === "admin-overview"} onClick={() => openAdmin("admin-overview")} />

            <RailButton icon="users" label="Users" current={view === "admin-users"} onClick={() => openAdmin("admin-users")} />

            <RailButton icon="plans" label="Plans" current={view === "admin-plans"} onClick={() => openAdmin("admin-plans")} />

            <RailButton icon="upload" label="Templates" current={view === "admin-contracts"} onClick={() => openAdmin("admin-contracts")} />

            <RailButton icon="review" label="Reviews" current={view === "admin-reviews"} count={reviewCount} onClick={() => openAdmin("admin-reviews")} />

            <RailButton icon="users" label="Access" current={view === "admin-access"} onClick={() => openAdmin("admin-access")} />

            <RailButton icon="back" label="User view" current={false} onClick={() => openUser("templates")} />

          </>

        ) : (

          <>

            {shell.isAdmin ? (

              <RailButton icon="admin" label="Admin" current={false} onClick={() => openAdmin("admin-users")} />

            ) : null}

            <RailButton icon="grid" label="Templates" current={view === "templates"} count={templates.length} workspaceCount onClick={() => openUser("templates")} />

            <RailButton icon="done" label="Done" current={view === "done"} count={doneCount} workspaceCount onClick={() => openUser("done")} />

            {shell.isAdvisor && !shell.isAdmin && <RailButton icon="review" label="Reviews" current={view === "review"} count={reviewCount} workspaceCount onClick={() => openUser("review")} />}

          </>

        )}

      </nav>

      <div className={`dock ${adminMode ? "" : workspace.dock}`}>

        <button

          className={adminMode ? "avatar" : `avatar ${workspace.profile}`}

          type="button"

          popoverTarget={viewer ? "profile-menu" : undefined}

          data-menu-button={viewer ? "" : undefined}

          aria-label={viewer ? `${profileInitials}. ${label}. ${ringLabel}` : "Log in from profile avatar"}

          onClick={viewer ? undefined : openLogin}

        >

          <svg className="ring" viewBox="0 0 54 54" aria-hidden="true">

            <circle className="ring-track" cx="27" cy="27" r="24.5" />

            <circle

              className={paid ? "ring-prog pro" : "ring-prog"}

              cx="27"

              cy="27"

              r="24.5"

              strokeDasharray={RING_C}

              strokeDashoffset={RING_C * (1 - ratio)}

              transform="rotate(-90 27 27)"

            />

          </svg>

          <span className={viewer ? "face signed-in" : "face"}>{viewer ? profileInitials : <Icon name="user" />}</span>

          {!adminMode ? <span className={workspace.profileMeta}>{viewer ? <><strong>{label}</strong><small>{viewer.email}</small></> : <strong>Sign in</strong>}</span> : null}

          {!adminMode ? <svg className={workspace.profileChevron} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg> : null}

        </button>

        {viewer && <div id="profile-menu" className="menu" popover="auto" role="group" aria-label="Account">

          <div className="profile-head">

            <span className="face signed-in" aria-hidden="true">{profileInitials}</span>

            <div>

              <strong>{label}</strong>

              <p className="note">{ringLabel}</p>

            </div>

          </div>

          <div className="appearance" role="group" aria-labelledby="appearance-label">

            <p className="note" id="appearance-label"><Icon name="sun" />Appearance</p>

            <div>

              {(["Light", "Dark", "System"] as const).map((name) => {

                const choice = name === "Light" ? "light" : name === "Dark" ? "dark" : "system";

                return (

                  <button type="button" key={choice} aria-pressed={theme.choice === choice} onClick={() => chooseTheme(choice)}>

                    <Icon name={choice === "light" ? "sun" : choice === "dark" ? "moon" : "monitor"} />

                    {name}

                  </button>

                );

              })}

            </div>

          </div>

          <button className="profile-action" type="button" onClick={() => openSettings("account")}><Icon name="settings" />Settings</button>

          <button className="profile-action" type="button" onClick={() => void logout()}>

            <Icon name="logout" />

            Log out

          </button>

        </div>}

      </div>

      <main id="main-content" className={`shell ${adminMode ? "" : workspace.main}`} tabIndex={-1}>

        {shell.checkout && <BillingReturn key={shell.checkout.id} {...shell.checkout} />}

        {shell.authError ? (

          <p className="banner" data-tone="bad">

            Sign-in did not finish. Try again.

          </p>

        ) : null}

        {shell.store === "unavailable" ? (

          <p className="banner" data-tone="bad">

            {shell.catalog.length

              ? "The live database refused this computer, so this is the built-in catalogue. Saving to an account stays off until that database accepts the connection."

              : "The contract catalogue is unavailable. Try again shortly."}

          </p>

        ) : null}

        {viewer && shell.store === "off" ? (

          <p className="banner">The document store is not configured. Nothing on this page is saved to an account.</p>

        ) : null}

        {viewer && shell.store === "unavailable" ? (

          <p className="banner" data-tone="bad">

            The document store is unavailable.

          </p>

        ) : null}

        {viewer && !viewer.profileComplete ? (

          <p className="banner">Save your name and date of birth in Settings before a contract can be stored on the account.</p>

        ) : null}

        {templateError ? (

          <p className="banner" data-tone="bad">

            {templateError}

          </p>

        ) : null}

        {view === "done" && contractsReadyForViewer && contractsTruncated ? <p className="note">Showing the 200 most recent saved contracts.</p> : null}

        {view === "admin-contracts" && templatesReadyForViewer && templatesTruncated ? <p className="note">Showing the 200 most recent uploaded templates.</p> : null}

        <div hidden={adminMode || view !== "templates"}>
          <TemplatesView
            templates={templates}
            onOpen={(item) => openTemplate(item)}
            onPreview={(item) => openTemplate(item, true)}
            riskReviewAvailable={shell.riskReviewAvailable}
            signedIn={Boolean(viewer)}
            loading={templatesLoading}
            active={!adminMode && view === "templates"}
          />
        </div>

        {viewer && doneVisited && <div hidden={adminMode || view !== "done"}>
          {storeReady(shell, contractsReadyForViewer) ? (
            <DoneView contracts={visibleContracts} catalog={shell.catalog} plain={plain} accountKnown={accountKnown}
              onBrowse={() => openUser("templates")}
              canOpenReview={shell.isAdvisor && !shell.isAdmin}
              onOpenReview={(id) => { setReviewSelection(id); openUser("review"); }}
              onRequestReview={(item) => requestReview(item)} />
          ) : <DoneLoadingSkeleton />}
        </div>}

        {viewer && shell.isAdvisor && !shell.isAdmin && reviewVisited && <div hidden={adminMode || view !== "review"}>
          {contractsReadyForViewer || shell.store !== "ready" ? (
            <ReviewView
              key={`${viewer.id}:${shell.isAdvisor}`}
              initialSelection={reviewSelection}
              onDone={() => openUser("done")}
              onDirtyChange={trackReviewEdits}
              onPendingChange={onAdvisorPendingChange}
              catalog={shell.catalog}
              onUpdated={(next) => {
                setContractsRevision((version) => version + 1);
                setRemoteContracts((prev) => prev.map((item) => (item.id === next.id ? { ...item, ...next } : item)));
              }}
              onToast={showToast}
            />
          ) : <ReviewLoadingSkeleton />}
        </div>}

        {viewer && shell.isAdmin && adminMode && (

          <AdminPanel view={view} store={shell.store} plans={plans} onPlans={onPlans} onToast={showToast}

            onNavigate={openAdmin} onBrowse={() => openUser("templates")}>

            {view === "admin-reviews" ? <ReviewView
              key={`${viewer.id}:admin-review`}
              initialSelection={reviewSelection}
              onDone={() => openUser("done")}
              onDirtyChange={trackReviewEdits}
              onPendingChange={onAdvisorPendingChange}
              catalog={shell.catalog}
              onUpdated={(next) => {
                setContractsRevision((version) => version + 1);
                setRemoteContracts((prev) => prev.map((item) => (item.id === next.id ? { ...item, ...next } : item)));
              }}
              onToast={showToast}
            /> : <TemplateBuilder store={shell.store} templates={visibleRemoteTemplates}

              onUploaded={(item) => {
                setTemplatesRevision((version) => version + 1);
                setRemoteTemplates((prev) => [item, ...prev.filter((row) => row.id !== item.id)]);
              }}

              onRemoved={(id) => {
                setTemplatesRevision((version) => version + 1);
                setRemoteTemplates((prev) => prev.filter((row) => row.id !== id));
              }}

              onGenerate={(item) => openTemplate(uploadCard(item, shell.catalog))} onToast={showToast} />}

          </AdminPanel>

        )}

      </main>
      </div>
      {!adminMode ? (
        <DeferredWorkspaceSection fallback={<WorkspaceHowLoadingSkeleton />}>
          <WorkspaceHowItWorks />
        </DeferredWorkspaceSection>
      ) : null}
      </div>
      {!adminMode ? (
        <DeferredWorkspaceSection fallback={<WorkspaceFooterLoadingSkeleton />}>
          <WorkspaceFooter
            brand={shell.name}
            monthlyPrice={`₹${(planByKey(plans, "pro")?.price ?? 499).toLocaleString("en-IN")}`}
            annualPrice={`₹${(planByKey(plans, "yearly")?.price ?? 4990).toLocaleString("en-IN")}`}
            onStartDrafting={() => openUser("templates")}
          />
        </DeferredWorkspaceSection>
      ) : null}

      {viewer ? <SlaIntakeDialog open={slaIntakeOpen} onClose={() => {
        setSlaIntakeOpen(false);
        window.setTimeout(() => {
          if (slaIntakeTrigger.current?.isConnected) slaIntakeTrigger.current.focus();
        }, 0);
      }} onSubmit={async (submission: SlaIntakeSubmission) => {
        const response = await apiJson<SlaIntakeResult>("/api/v1/sla-intake", { method: "POST", body: JSON.stringify({
          preChat: submission.preChat,
          answers: submission.answers,
          category: submission.category,
          quickTaps: submission.quickTaps,
          standardTerms: {
            billing: submission.standardTerms.billing.value,
            courtCity: submission.standardTerms.courtCity.value,
            support: submission.standardTerms.support.value,
          },
          draftTerms: submission.draftTerms,
          milestonesPerYear: submission.milestonesPerYear,
          customerType: submission.customerType,
          confirmedScope: submission.confirmedScope,
          acceptedStandards: submission.acceptedStandards,
        }) });
        if (!response.ok) throw new Error(response.data.error ?? "sla_intake_unavailable");
        return response.data;
      }} /> : null}

      <GeneratorDialog template={template} open={generatorOpen && (previewOnly || Boolean(viewer))} plain={plain} previewOnly={previewOnly}

        onClose={() => setGeneratorOpen(false)} onUse={() => template && openTemplate(template)}

        onDone={() => { setGeneratorOpen(false); openUser("done"); }} onSaved={onSaved} onToast={showToast} />

      <AuthDialog open={authOpen} purpose={authPurpose} onClose={() => {

        setAuthOpen(false);

        if (!finishedAuth.current) writeSessionJson(SIGN_IN_INTENT, null);

      }} onViewer={(next) => { finishedAuth.current = true; setLocalViewer(next); }} />

      <SettingsDialog open={Boolean(viewer) && (settingsOpen || billing !== null)} viewer={viewer} plans={plans}

        cycle={billing} initialTab={settingsTab} onLogout={logout}

        onClose={() => { setSettingsOpen(false); setBilling(null); }} onViewer={setLocalViewer}

        onCycle={setBilling} onToast={showToast} />

      {toast ? (

        <p className="toast" role="status">

          {toast}

        </p>

      ) : null}

    </>

  );

}

function storeReady(shell: ShellData, listsReady: boolean): boolean {

  return shell.store !== "ready" || listsReady;

}

const RAIL_HINTS: Record<string,string> = {

  Templates: "Browse contract templates", Done: "My generated contracts", Review: "Lawyer advisor — contracts for review",

  Admin: "Admin panel", Overview: "Admin overview", Users: "All users", Plans: "Plans & pricing split",

  Reviews: "Lawyer review queue", Access: "Manage admin and lawyer emails",
  "User view": "Back to the user main screen",

};

function RailButton({

  icon,

  label,

  current,

  count,

  workspaceCount,

  onClick,

}: {

  icon: "grid" | "done" | "review" | "admin" | "overview" | "users" | "plans" | "upload" | "back";

  label: string;

  current: boolean;

  count?: number;

  workspaceCount?: boolean;

  onClick: () => void;

}) {

  return (

    <button type="button" data-hint={RAIL_HINTS[label]} aria-label={label} aria-current={current ? "page" : undefined} onClick={onClick}>

      <Icon name={icon} />

      <span className={workspaceCount ? workspace.railLabel : undefined}>{label}</span>

      {count !== undefined ? <span className={workspaceCount ? workspace.railCount : "badge"}>{count > 99 ? "99+" : count}</span> : null}

    </button>

  );

}

