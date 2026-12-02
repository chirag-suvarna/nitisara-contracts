"use client";

import { useEffect, useRef, useState } from "react";

export type PolicyKey = "terms" | "privacy" | "cookies" | "refunds" | "disclaimer";
export const openPolicyEvent = "nitisara:open-policy";

type Policy = {
  title: string;
  subtitle: string;
  icon: PolicyKey | "shield" | "cookie" | "refund" | "warn";
  read: string;
  highlight: string;
  sections: readonly { title: string; body: string }[];
};

const policies: Record<PolicyKey, Policy> = {
  terms: {
    title: "Terms of Service",
    subtitle: "What you agree to when you draft with Nitisara",
    icon: "terms",
    read: "2 min read",
    highlight: "You stay in control of the draft — check every detail, and have the final document reviewed before you sign.",
    sections: [
      { title: "What Nitisara does", body: "Nitisara turns the built-in Service Level Agreement template and the details you enter into a downloadable draft, with a preliminary, rule-based risk review beside it." },
      { title: "Your responsibilities", body: "Check every name, fee, date and term before you use a draft. You are responsible for the details you enter and for having the final document reviewed before signing." },
      { title: "Plans", body: "Free includes one contract generation. Pro is ₹499 per month or ₹4,990 per year and adds unlimited generations, the full risk breakdown, a dedicated legal advisor and priority support, as listed in Plans above." },
      { title: "Not legal advice", body: "Drafts and risk results are a starting point for review. They do not replace advice from a qualified advocate for your situation." },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    subtitle: "What happens to the details you enter",
    icon: "shield",
    read: "2 min read",
    highlight: "Your agreement details are used only to build your document and its risk review — never sold, never used to advertise to third parties.",
    sections: [
      { title: "What we use", body: "Your sign-in details and the agreement details you type — party names, services, fees and terms — are used to generate your document and its risk review." },
      { title: "What we don't do", body: "Your draft details are not sold, and they are not used to advertise to third parties." },
      { title: "Your choices", body: "You can ask for your saved drafts and account details to be corrected or deleted. Use Contact Us in the Questions section and the team will help." },
      { title: "Keeping it safe", body: "Access to saved documents is tied to your account sign-in — keep your sign-in method secure." },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    subtitle: "The small files this site stores",
    icon: "cookie",
    read: "1 min read",
    highlight: "Only the cookies the site needs to sign you in and remember your place — you can clear or block them any time.",
    sections: [
      { title: "Essential cookies", body: "These keep you signed in and remember where you were in a draft. The site does not work properly without them." },
      { title: "Preference cookies", body: "These remember choices you make on the page, such as the plan you selected, so the page can pick up where you left off." },
      { title: "Your control", body: "You can clear or block cookies in your browser settings at any time. Blocking essential cookies may sign you out and lose an unsaved draft." },
    ],
  },
  refunds: {
    title: "Refunds & Cancellation",
    subtitle: "How Pro plans can be changed or cancelled",
    icon: "refund",
    read: "1 min read",
    highlight: "Cancel Pro any time — it stays active until the end of the period you have already paid for.",
    sections: [
      { title: "Cancelling Pro", body: "You can cancel a Pro plan at any time. The plan stays active until the end of the period you have already paid for, and you keep access to the documents you generated." },
      { title: "Yearly plan", body: "Pro Yearly is one deduction of ₹4,990 for the year. If you cancel, no further yearly deduction is taken." },
      { title: "Refund requests", body: "If something went wrong with a payment — a duplicate charge, for example — use Contact Us in the Questions section with the payment details and the team will review it." },
    ],
  },
  disclaimer: {
    title: "Disclaimer",
    subtitle: "Read this before you sign anything",
    icon: "warn",
    read: "1 min read",
    highlight: "Every draft is a starting point. A qualified advocate should review the final document before signing.",
    sections: [
      { title: "Starting draft only", body: "The Service Level Agreement produced here is a starting draft built from a general template and the terms you enter. Terms specific to your industry, state or deal may be missing." },
      { title: "Preliminary risks", body: "Risk labels and explanations are rule-based and preliminary. A low label is not a promise that a clause is safe for your situation." },
      { title: "Get it reviewed", body: "Have a qualified advocate review the final document before signing, especially for high-value matters." },
    ],
  },
};

function PolicyIcon({ name, size = 24 }: { name: Policy["icon"] | "doc" | "eye"; size?: number }) {
  if (name === "shield") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3l7 2.6v5.2c0 4.6-3 8-7 9.7-4-1.7-7-5.1-7-9.7V5.6L12 3Z" /><path d="M9.2 12l2 2 3.6-3.8" /></svg>;
  }
  if (name === "cookie") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.2A9 9 0 1 1 11.8 3a3.4 3.4 0 0 0 4.4 4.4A3.4 3.4 0 0 0 21 12.2Z" /><circle cx="9" cy="10" r=".6" fill="currentColor" /><circle cx="13.5" cy="15" r=".6" fill="currentColor" /><circle cx="8.5" cy="16.5" r=".6" fill="currentColor" /></svg>;
  }
  if (name === "refund") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3.5 8.5A9 9 0 1 1 3 13.5" /><path d="M3.5 3.8v4.7h4.7" /><path d="M12 7.5v9M15.2 9.6c-.7-1-1.8-1.4-3.2-1.4-1.9 0-3.2 1-3.2 2.3 0 3.1 6.6 1.7 6.6 4.4 0 1.4-1.5 2.4-3.4 2.4-1.5 0-2.7-.6-3.4-1.6" /></svg>;
  }
  if (name === "warn") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 4L22 20H2L12 4Z" /><path d="M12 10v4.4" /><circle cx="12" cy="17.2" r=".6" fill="currentColor" /></svg>;
  }
  if (name === "eye") {
    return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></svg>;
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 2.5h8L19 7.5v14H6v-19Z" /><path d="M13.5 2.5v5.5H19" /><path d="M9 12.5h6M9 16h6" /></svg>;
}

type OpenPolicyDetail = { key: PolicyKey; trigger?: HTMLElement };

function isPolicyKey(value: unknown): value is PolicyKey {
  return value === "terms" || value === "privacy" || value === "cookies" || value === "refunds" || value === "disclaimer";
}

export function PolicyModal({ brand, monthlyPrice, annualPrice }: { brand: string; monthlyPrice: string; annualPrice: string }) {
  const [selected, setSelected] = useState<PolicyKey>("terms");
  const [visible, setVisible] = useState(false);
  const [open, setOpen] = useState(false);
  const [bodyEntered, setBodyEntered] = useState(false);
  const [progress, setProgress] = useState(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement | null>(null);
  const closeTimer = useRef<number | null>(null);
  const policy = policies[selected];
  const copy = (value: string) => value
    .replaceAll("Nitisara", brand)
    .replaceAll("₹499", monthlyPrice)
    .replaceAll("₹4,990", annualPrice);

  useEffect(() => {
    const receive = (event: Event) => {
      const detail = (event as CustomEvent<OpenPolicyDetail>).detail;
      if (!detail || !isPolicyKey(detail.key)) return;
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
      returnFocus.current = detail.trigger ?? document.activeElement as HTMLElement | null;
      setSelected(detail.key);
      setVisible(true);
      window.requestAnimationFrame(() => setOpen(true));
      window.setTimeout(() => closeRef.current?.focus(), 0);
    };
    window.addEventListener(openPolicyEvent, receive);
    return () => window.removeEventListener(openPolicyEvent, receive);
  }, []);

  useEffect(() => {
    if (!visible) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closePolicy();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [visible]);

  useEffect(() => {
    setBodyEntered(false);
    const firstFrame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setBodyEntered(true));
    });
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
    setProgress(0);
    return () => window.cancelAnimationFrame(firstFrame);
  }, [selected, visible]);

  function closePolicy() {
    setOpen(false);
    if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => {
      closeTimer.current = null;
      setVisible(false);
      returnFocus.current?.focus();
    }, 420);
  }

  function contactTeam() {
    closePolicy();
    window.setTimeout(() => {
      const faq = document.getElementById("faq");
      faq?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      document.getElementById("faqContact")?.focus({ preventScroll: true });
    }, 460);
  }

  function updateProgress() {
    const element = scrollRef.current;
    if (!element) return;
    const max = element.scrollHeight - element.clientHeight;
    setProgress(max > 0 ? (element.scrollTop / max) * 100 : 100);
  }

  return (
    <div
      className={`policy-backdrop${open ? " open" : ""}`}
      id="policyBackdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="policyTitle"
      hidden={!visible}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) closePolicy();
      }}
    >
      <div className="policy-card">
        <div className="policy-progress" aria-hidden="true"><i id="policyProgress" style={{ width: `${progress}%` }} /></div>
        <div className="policy-top">
          <div className="policy-top-row">
            <span className="policy-badge"><i aria-hidden="true" />{brand} · Legal</span>
            <button className="policy-x" type="button" id="policyClose" aria-label="Close policy" data-tip="Close" ref={closeRef} onClick={closePolicy}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19" /></svg>
            </button>
          </div>
          <div className="policy-hero">
            <span className="policy-icon" id="policyIcon" aria-hidden="true"><PolicyIcon name={policy.icon} /></span>
            <div>
              <h3 id="policyTitle">{policy.title}</h3>
              <p className="p-sub" id="policySub">{copy(policy.subtitle)}</p>
            </div>
          </div>
          <div className="policy-meta" id="policyMeta">
            <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="16" rx="2.5" /><path d="M8 2.8V6.5M16 2.8V6.5M3.5 10h17" /></svg>Updated 2026</span>
            <span><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></svg>{policy.read}</span>
            <span><PolicyIcon name="eye" size={14} />{policy.sections.length} short sections</span>
          </div>
          <nav className="policy-tabs" id="policyTabs" aria-label="Policies">
            {(Object.keys(policies) as PolicyKey[]).map((key) => (
              <button
                type="button"
                key={key}
                data-policy-tab={key}
                className={selected === key ? "on" : undefined}
                aria-current={selected === key ? "true" : undefined}
                onClick={() => setSelected(key)}
              >
                {key === "refunds" ? "Refunds" : policies[key].title}
              </button>
            ))}
          </nav>
        </div>
        <div className="policy-scroll" id="policyScroll" ref={scrollRef} onScroll={updateProgress}>
          <div className="policy-highlight" id="policyHighlight">
            <PolicyIcon name="shield" size={19} />
            <p><b>In short</b>{copy(policy.highlight)}</p>
          </div>
          <div className={`policy-body${bodyEntered ? " in" : ""}`} id="policyBody">
            {policy.sections.map((section, index) => (
              <section className="policy-sec" style={{ transitionDelay: `${index * 70}ms` }} key={section.title}>
                <span className="sec-n" aria-hidden="true">{index + 1}</span>
                <div><h4>{section.title}</h4><p>{copy(section.body)}</p></div>
              </section>
            ))}
          </div>
          <p className="policy-note">This is a plain-language summary of how {brand} works. It is a starting point for review — not legal advice.</p>
        </div>
        <div className="policy-foot">
          <span className="pf-note"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5" /></svg>Plain-language summary</span>
          <div className="pf-actions">
            <button className="policy-ghost" type="button" id="policyContact" onClick={contactTeam}>Questions? Contact us</button>
            <button className="policy-done" type="button" id="policyDone" onClick={closePolicy}>Done</button>
          </div>
        </div>
      </div>
    </div>
  );
}
