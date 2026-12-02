import { LoginForm } from "@/components/product/login-form";
import { publicSocialLinks } from "@/lib/seo/social-links";
import { HeroCarousel } from "./nitisara-hero-carousel";
import { PolicyModal } from "./nitisara-policy-modal";
import { NitisaraSectionSkeleton } from "./nitisara-section-skeleton";

type NitisaraMarkupProps = {
  brand: string;
  purpose: "draft" | "account";
  intent: string | null;
  authFailed: boolean;
  pricingAvailable: boolean;
  showSignoffNotice: boolean;
  monthlyAmount: string;
  annualAmount: string;
  annualMonthlyAmount: string;
};

export function NitisaraMarkup({ brand, purpose, intent, authFailed, pricingAvailable, showSignoffNotice, monthlyAmount, annualAmount, annualMonthlyAmount }: NitisaraMarkupProps) {
  const socials = publicSocialLinks();
  return (
    <>

    <div id="progress">
</div>


    <header id="siteHeader">
      <div className="nav-shell">
        <a className="brand" href="#top" aria-label={`${brand} home`}>
          <span className="name" aria-hidden="true">{Array.from(brand).map((letter, index) => <span key={index}>{letter}</span>)}</span>
        </a>
        <div className="menu-pill" id="menuPill">
          <nav className="menu-links" id="menuLinks" aria-label="Page sections">
            <a href="#contracts" data-menu-link>Contracts</a>
            <a href="#pricing" data-menu-link>Pricing</a>
            <a href="#faq" data-menu-link>FAQ</a>
            <span className="menu-ink" id="menuInk" aria-hidden={"true"}>
</span>
          </nav>
          <button className="signup-btn" type="button" data-login>Sign up</button>
          <button className="menu-toggle" id="menuToggle" type="button" aria-expanded={"false"} aria-controls="menuLinks" aria-label="Open menu" data-tip="Menu" data-tip-pos="below">
<span className="bars" aria-hidden={"true"}>
<i>
</i>
<i>
</i>
<i>
</i>
</span>
</button>
        </div>
      </div>
    </header>

    <main id="top">

      <section className="hero" id="hero">
        <div className="glow glow-a">
</div>
        <div className="glow glow-b">
</div>
        <div className="glow glow-pointer" id="glowPointer">
</div>
        <div className="wrap hero-grid">

          <div className="stage-col" data-reveal>
            <HeroCarousel />
          </div>


          <div className="auth" data-reveal style={{ transitionDelay: "120ms" }}>
            <div className="boot-loader boot-loader-auth" role="status" aria-live="polite" aria-atomic="true">
              <span className="boot-loader-label">Loading sign-in options</span>
              <span className="boot-loader-skeleton" aria-hidden="true"><i /><i /></span>
            </div>
            <div id="authMain">
              <h1>{purpose === "draft" ? "Log in to your account" : "Create your account"}</h1>{authFailed ? <p className="auth-failure" role="alert">Sign-in did not finish. Try again.</p> : null}{showSignoffNotice ? <p className="sla-signoff-notice" role="status">The production intake is paused while the supplied risk pack awaits legal sign-off. The agreement remains available to preview.</p> : null}
              <p className="sub">{purpose === "draft" ? "Log in to draft this agreement." : "Sign up to get started"}</p>
              <p className="sub2">{purpose === "draft" ? "Nothing is generated until your account is open." : "Continue with a provider, a mobile number, or email."}</p>
              <div className="plan-note" id="planNote">
</div>
              <div className="auth-stack">
<LoginForm purpose={purpose} intent={intent} />
</div>
            </div>

          </div>
        </div>
      </section>


      <section className="contracts" id="contracts" data-scroll-section="contracts">
        <NitisaraSectionSkeleton kind="contracts" />
        <span className="plx-orb orb-contracts" data-plx="0.55" aria-hidden={"true"}>
</span>
        <div className="wrap">
          <div className="sec-head">
            <h2 data-reveal>From template to PDF, in one flow.</h2>
            <p className="lede" data-reveal style={{ transitionDelay: "100ms" }}>The real product flow, played end to end — open the template, answer, generate the PDF, check the risks, download.</p>
          </div>

          <div className="demo-shell" id="demoShell">
            <div className="demo-window at-start" id="demoWindow">

              <div className="demo-stage" id="demoStage">

              <div className="demo-view on" data-view="0">
                <div className="tpl-mock">
                  <div className="tpl-mock-top">
<div className="mini-doc">
<b>BUSINESS</b>
<h4>Service Level Agreement</h4>
<i style={{ width: "88%" }}>
</i>
<i style={{ width: "72%" }}>
</i>
<i style={{ width: "80%" }}>
</i>
<em>Signature  ⊙</em>
</div>
</div>
                  <div className="tpl-mock-body">
<div className="pillrow">
<span>NEW</span>
<span>BUSINESS</span>
</div>
<h4>Service Level Agreement</h4>
<p>Define the services, service levels, fees, support, and notice terms between a provider and a customer.</p>
<div className="tpl-meta">
<span>◷ ~6 min to fill</span>
<span>👥 1 generated</span>
</div>
<button className="fill-btn" id="demoFillBtn" type="button">Fill in details</button>
</div>
                </div>
              </div>


              <div className="demo-view" data-view="1">
                <div className="intake">
                  <div className="intake-head">
<div>
<h4>Service Level Agreement</h4>
<p>Chirag Suvarna ↔ Rohan · Business · Answer a few questions</p>
</div>
<button className="xbtn" type="button" aria-label="Close">✕</button>
</div>
                  <div className="q" data-q="0">
<label>Party A — Provider <b>✓ Filled</b>
</label>
<div className="fake-input">
<input data-type="a" type="text" placeholder="Provider name" aria-label="Party A — provider name" autoComplete="off" />
</div>
</div>
                  <div className="q" data-q="1">
<label>Party B — Customer <b>✓ Filled</b>
</label>
<div className="fake-input">
<input data-type="b" type="text" placeholder="Customer name" aria-label="Party B — customer name" autoComplete="off" />
</div>
</div>
                  <div className="q" data-q="2">
<label>Services &amp; term <b>✓ Filled</b>
</label>
<div className="chips">
<span>IT support services</span>
<span className="sel" data-chip="term">12 months</span>
<span>Rs. 2,123 / month</span>
</div>
</div>
                  <div className="intake-foot">
<div className="gen-progress">
<i id="intakeProgress">
</i>
</div>
<span id="intakeCount" style={{ fontSize: "13px", fontWeight: "700", color: "#68766c" }}>0 / 3 answered</span>
<button className="gen-btn" id="demoGenBtn" type="button">Generate PDF →</button>
</div>
                </div>
              </div>


              <div className="demo-view" data-view="2">
                <div className="generating">
<div className="gen-doc">
<i style={{ width: "55%" }}>
</i>
<i>
</i>
<i style={{ width: "82%" }}>
</i>
<i style={{ width: "64%" }}>
</i>
<i>
</i>
</div>
<h4>Generating your PDF…</h4>
<p>Filling the supplied SLA wording with your answers.</p>
<div className="gen-steps">
<div data-gen="0">
<span className="tick">✓</span> Filling clauses &amp; parties</div>
<div data-gen="1">
<span className="tick">✓</span> Applying service levels — Part B</div>
<div data-gen="2">
<span className="tick">✓</span> Running rule-based risk review</div>
<div data-gen="3">
<span className="tick">✓</span> Rendering PDF document</div>
</div>
<div className="gen-bar">
<i id="genBarFill">
</i>
</div>
</div>
              </div>


              <div className="demo-view" data-view="3">
                <div className="result-dl-row">
<div className="dl-wrap">
<button className="dl-btn" id="demoDlBtn" type="button">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
<path d="M12 3v12m0 0l-4.5-4.5M12 15l4.5-4.5M4 20h16" />
</svg>Download<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M6 9l6 6 6-6" />
</svg>
</button>
<div className="dl-menu" id="demoDlMenu">
<button type="button" data-dl="PDF agreement">
<span className="dl-ic pdf">PDF</span>
<span className="dl-tx">
<b>PDF document</b>
<small>Best for printing &amp; sharing</small>
</span>
<span className="dl-arrow">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
<path d="M12 4v11m0 0l-4-4m4 4l4-4M4 20h16" />
</svg>
</span>
</button>
<button type="button" data-dl="Word document">
<span className="dl-ic doc">DOC</span>
<span className="dl-tx">
<b>Word document</b>
<small>Editable in Word &amp; Docs</small>
</span>
<span className="dl-arrow">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
<path d="M12 4v11m0 0l-4-4m4 4l4-4M4 20h16" />
</svg>
</span>
</button>
<button type="button" data-dl="Risk report">
<span className="dl-ic risk">RISK</span>
<span className="dl-tx">
<b>Risk report</b>
<small>Every risk, explained</small>
</span>
<span className="dl-arrow">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
<path d="M12 4v11m0 0l-4-4m4 4l4-4M4 20h16" />
</svg>
</span>
</button>
</div>
</div>
</div>
                <div className="result-grid">
<div className="paper-doc curvy-doc" aria-label="Agreement preview with wavy filler lines instead of contract wording">
                    <div className="pd-top">
<span className="pd-k">BUSINESS · AGREEMENT</span>
<span className="chip" aria-hidden={"true"}>
<svg width="20" height="20" viewBox="0 0 24 24" fill="none">
<path d="M6 2.5h8L19 7.5v14H6v-19Z" fill="#fff" opacity=".95" />
<path d="M13.5 2.5v5.5H19" fill="#a9cbb6" />
<path d="M9 12h6M9 15.5h6" stroke="#2f5d4a" strokeWidth="1.7" strokeLinecap="round" />
</svg>
</span>
</div>
                    <hr />
                    <h4>Service Level Agreement</h4>
                    <div className="pd-rule">
</div>
                    <div className="curvy-lead">
                      <svg className="wavy" style={{ width: "100%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "94%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 11, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "70%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                    </div>
                    <div className="filled-fields">
                      <div className="filled-row">
<span className="fl">Party A</span>
<span className="fv-wrap">
<span className="fv" data-bind="a">Chirag Suvarna</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 5 Q 40 1, 80 5 T 160 5 T 240 5 T 298 5" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Party B</span>
<span className="fv-wrap">
<span className="fv" data-bind="b">Rohan</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 4 Q 40 7, 80 4 T 160 4 T 240 4 T 298 4" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Services</span>
<span className="fv-wrap">
<span className="fv">IT support services</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 5 Q 40 1, 80 5 T 160 5 T 240 5 T 298 5" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Term</span>
<span className="fv-wrap">
<span className="fv">12 months</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 4 Q 40 7, 80 4 T 160 4 T 240 4 T 298 4" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Fees</span>
<span className="fv-wrap">
<span className="fv">Rs. 2,123 / month</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 5 Q 40 1, 80 5 T 160 5 T 240 5 T 298 5" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Start date</span>
<span className="fv-wrap">
<span className="fv">22 November 2026</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 4 Q 40 7, 80 4 T 160 4 T 240 4 T 298 4" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Service levels</span>
<span className="fv-wrap">
<span className="fv">Met every month — Part B</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 5 Q 40 1, 80 5 T 160 5 T 240 5 T 298 5" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                      <div className="filled-row">
<span className="fl">Notice &amp; exit</span>
<span className="fv-wrap">
<span className="fv">Written notice, either side</span>
<svg viewBox="0 0 300 8" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 4 Q 40 7, 80 4 T 160 4 T 240 4 T 298 4" fill="none" stroke="#a9cbb6" strokeWidth="2" strokeLinecap="round" />
</svg>
</span>
</div>
                    </div>
                    <div className="clause">
<span className="n">01</span>
<div className="clause-waves">
                      <svg className="wavy" style={{ width: "100%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 11, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "96%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "64%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 11, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                    </div>
</div>
                    <div className="clause">
<span className="n">02</span>
<div className="clause-waves">
                      <svg className="wavy" style={{ width: "100%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "82%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 11, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                    </div>
</div>
                    <div className="clause">
<span className="n">03</span>
<div className="clause-waves">
                      <svg className="wavy" style={{ width: "97%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 11, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "100%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "58%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                    </div>
</div>
                    <div className="clause">
<span className="n">04</span>
<div className="clause-waves">
                      <svg className="wavy" style={{ width: "100%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 1, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                      <svg className="wavy" style={{ width: "76%" }} viewBox="0 0 600 12" preserveAspectRatio="none" aria-hidden={"true"}>
<path d="M2 6 Q 30 11, 60 6 T 118 6 T 176 6 T 234 6 T 292 6 T 350 6 T 408 6 T 466 6 T 524 6 T 582 6 T 598 6" fill="none" stroke="#ccd1de" strokeWidth="2.4" strokeLinecap="round" />
</svg>
                    </div>
</div>
                    <div className="curvy-sig">
                      <svg width="118" height="32" viewBox="0 0 120 34" fill="none" stroke="#2a3350" strokeWidth="2.2" strokeLinecap="round" aria-hidden={"true"}>
<path d="M6 24 C 10 6, 20 4, 19 18 C 18 28, 27 27, 30 13 C 32 5, 40 6, 43 16 C 46 25, 54 24, 62 19 C 74 12, 88 14, 112 20" />
</svg>
                      <span className="sig-rule">
</span>
                      <small>Signature</small>
                    </div>
                    <hr />
                    <div className="pd-foot">
<span>Preview of the filled document</span>
<span>Service level agreement</span>
</div>
                  </div>
                  <div className="risk-card">
<div className="risk-card-head">
<h5>Risks &amp; things to check before signing</h5>
<p>Every risk we spotted in this draft — tap a risk to read what it means.</p>
<div className="risk-overall">
<span>Overall risk</span>
<span className="risk-segs">
<i className="on">
</i>
<i className="on">
</i>
<i>
</i>
</span>
<b>Medium</b>
</div>
</div>
                    <details className="risk-item" id="risk1">
<summary>
<span className="sev2">MEDIUM</span>
<span className="risk-t">Generic wording</span>
<span className="risk-chev">
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M6 9l6 6 6-6" />
</svg>
</span>
</summary>
<p>This custom draft uses general clauses — terms specific to your industry or state may be missing. Check that Part A describes your exact services before signing.</p>
</details>
                    <details className="risk-item">
<summary>
<span className="sev2 low">LOW</span>
<span className="risk-t">Amendments need signatures</span>
<span className="risk-chev">
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M6 9l6 6 6-6" />
</svg>
</span>
</summary>
<p>Verbal changes do not count; any side understanding must be written and signed to be enforceable.</p>
</details>
                    <details className="risk-item">
<summary>
<span className="sev2 low">LOW</span>
<span className="risk-t">Get it reviewed for high-value matters</span>
<span className="risk-chev">
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M6 9l6 6 6-6" />
</svg>
</span>
</summary>
<p>For high-value deals, have an advocate review the draft first.</p>
</details>
                  </div>
                </div>
              </div>
              </div>

              <div className="demo-cursor" id="demoCursor" aria-hidden={"true"}>
<span className="cursor-ring">
</span>
<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden={"true"}>
<path d="M5.5 3.2 L19 11.4 L12.6 12.6 L15.4 19.2 L12.9 20.4 L10.2 13.9 L6.9 17.6 Z" fill="#fff" stroke="#122a23" strokeWidth="1.6" strokeLinejoin="round" />
</svg>
</div>
              <button type="button" id="demoBack" className="demo-back" aria-label="Back to the previous step" data-tip="Back one step">
<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
<path d="M15 5l-7 7 7 7" />
</svg>
</button>
              <span className="demo-hint" id="demoHint">Paused — try the boxes &amp; buttons yourself</span>
              <div className="demo-toast" id="demoToast">✓ PDF downloaded</div>
              <div className="demo-toasts" id="demoToasts" aria-hidden={"true"}>
</div>
              <div className="demo-progress demo-progress-in">
<i id="demoProgress">
</i>
</div>
              <button type="button" id="demoPause" className="demo-circle-btn" aria-pressed={"false"} aria-label="Pause the demo" data-tip="Pause / play">
<span className="pp-ic" id="demoPauseIcon">
<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden={"true"}>
<rect x="5" y="4" width="5" height="16" rx="1.6" />
<rect x="14" y="4" width="5" height="16" rx="1.6" />
</svg>
</span>
</button>
            </div>
          </div>

        </div>
      </section>


      <section className="pricing" id="pricing" data-scroll-section="pricing">
        <NitisaraSectionSkeleton kind="pricing" pricingAvailable={pricingAvailable} />
        <div className="wrap">
          <div className="pricing-head" data-reveal>
            <h2>Subscribe to {brand} <em>pro</em>
</h2>
            <p className="pricing-sub">The drafting system for your agreements</p>
          </div>
          <div className="plans-panel" data-reveal style={{ transitionDelay: "110ms" }} hidden={!pricingAvailable}>
            <div className="plans">
              <article className="plan" data-plan="Free">
                <span className="sel-chip">Selected</span>
                <p className="plan-brand">
<strong>{brand}</strong> <em>free</em>
</p>
                <p className="plan-tagline">Free to try. One agreement. No card needed.</p>
                <ul className="feats">
                  <li>
<span className="ck">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9aa79d" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
<path d="M4 12.5l5.2 5.2L20 6.5" />
</svg>
</span>1 contract generation in total</li>
                  <li>
<span className="ck">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9aa79d" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
<path d="M4 12.5l5.2 5.2L20 6.5" />
</svg>
</span>Create a document from your uploaded template</li>
                  <li>
<span className="ck">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9aa79d" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
<path d="M4 12.5l5.2 5.2L20 6.5" />
</svg>
</span>PDF &amp; Word download</li>
                  <li>
<span className="ck">
<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#9aa79d" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
<path d="M4 12.5l5.2 5.2L20 6.5" />
</svg>
</span>Risk labels beside the document</li>
                </ul>
                <p className="plan-note-small">And the full agreement wording is open to read before you sign in — drafting starts only when you are ready.</p>
                <button className="plan-btn ghost" type="button" data-select-plan="Free">Start free — log in to draft</button>
              </article>

              <article className="plan plan-dark" data-plan="Pro · Monthly">
                <span className="sel-chip">Selected</span>
                <p className="plan-brand">
<strong>{brand}</strong> <em>pro</em>
</p>
                <span className="usage-pill">
<b>Unlimited</b>
<span>drafting</span>
</span>
                <div className="price">
<span className="cur">₹</span>
<span className="amt">{monthlyAmount}</span>
<span className="per">/ month</span>
</div>
                <hr className="plan-rule" />
                <p className="p-desc">Practically speaking? Draft as many agreements as the month brings — from the built-in SLA or your own templates — with the <b>full risk breakdown</b>, a <b>dedicated legal advisor</b> for review and guidance, and <b>priority support</b>.</p>
                <button className="plan-btn light" type="button" data-select-plan="Pro · Monthly">Upgrade to pro</button>
              </article>

              <article className="plan" data-plan="Pro · Yearly">
                <span className="sel-chip">Selected</span>
                <p className="plan-brand">
<strong>{brand}</strong> <em>pro</em>
<sup>yr</sup>
</p>
                <span className="usage-pill">
<b>2 months</b>
<span>free</span>
</span>
                <div className="price">
<span className="cur">₹</span>
<span className="amt">{annualAmount}</span>
<span className="per">/ year</span>
</div>
                <hr className="plan-rule" />
                <p className="p-desc">At full power, everything in Pro for a whole year — unlimited generations, advisor review and priority support — for <b>₹{annualMonthlyAmount} a month</b> effective, in one yearly deduction of ₹{annualAmount}.</p>
                <button className="plan-btn light" type="button" data-select-plan="Pro · Yearly">Upgrade to pro — yearly</button>
              </article>
            </div>
          </div>
          {!pricingAvailable ? <p className="pricing-unavailable" role="status">Plan pricing is temporarily unavailable while the product catalogue is unavailable.</p> : null}
          <p className="pricing-foot" data-reveal>
<b>PDF &amp; Word download is included on every plan.</b> Upgrading to Pro increases how much you can draft, and adds the advisor.</p>
        </div>
      </section>


      <section className="faq" id="faq" data-scroll-section="faq">
        <NitisaraSectionSkeleton kind="faq" />
        <span className="plx-orb orb-faq" data-plx="0.8" aria-hidden={"true"}>
</span>
        <div className="wrap">
          <div className="faq-split">
            <div className="faq-side" data-reveal>
              <div className="faq-eyebrow">FAQs</div>
              <h2>Common<br />
<em>Questions</em>
</h2>
              <p className="faq-side-sub">Short answers on the agreement, the intake, risk review and downloads.</p>
              <div className="faq-index" aria-hidden={"true"}>
                <div className="faq-idx-row">
<span>01</span>Reading the agreement</div>
                <div className="faq-idx-row">
<span>02</span>The intake</div>
                <div className="faq-idx-row">
<span>03</span>Risk review</div>
                <div className="faq-idx-row">
<span>04</span>Downloads &amp; changes</div>
              </div>
              <div className="faq-contact-block">
                <p>Have any other questions?</p>
                <button className="faq-contact-link" type="button" id="faqContact">Contact Us<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden={"true"}>
<path d="M5 12h14M13 6l6 6-6 6" />
</svg>
</button>
              </div>
              <p className="faq-disclaimer">Risk results are preliminary and rule-based — a starting point for review, not legal advice.</p>
            </div>
            <div className="faq-panel" data-reveal style={{ transitionDelay: "120ms" }}>
              <div className="faq-list">
              <div className="faq-item open">
                <button className="faq-q" type="button" aria-expanded={"true"}>
                  <span className="faq-num">01</span>
                  <span className="qt">Can I read the full agreement before signing in?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>Yes. The full Service Level Agreement wording is open in the preview above, clause by clause — <b>no account needed</b>. Sign in only when you want a version filled with your own parties and terms.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">02</span>
                  <span className="qt">What information does the SLA intake ask for?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>Three things: <b>the parties</b> to the deal, <b>one paragraph</b> describing the work — scope, fees, place, term and notice period — and a quick confirmation of the terms before the risk review runs.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">03</span>
                  <span className="qt">What if I am not sure about a term?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>
<b>Leave it open rather than guessing.</b> Anything unstated is flagged in the risk review as a risk to confirm, and you can fill it in and re-run the review at any time.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">04</span>
                  <span className="qt">Where do the risk explanations come from?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>Fixed rules compare the template wording with the terms you entered and flag gaps and one-sided clauses from the other side’s point of view, each with a short, plain-English explanation.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">05</span>
                  <span className="qt">How do I read the risk meter and the severity labels?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>The meter is the overall picture; the labels show where to look first. <b>High</b> needs settling before you sign, <b>Medium</b> is worth tightening, and <b>Low</b> is good practice but rarely blocks a deal.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">06</span>
                  <span className="qt">Can an advisor review my saved agreement?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>Yes — on <b>Pro</b>. A dedicated legal advisor can review your saved agreements and help settle the wording. On Free, you still get drafting plus the risk labels beside the document.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">07</span>
                  <span className="qt">What do I get at the end — PDF, Word, or both?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>
<b>Both, on every plan.</b> Take the PDF for printing and signing, the Word file when the wording still needs edits, and the risk report to share every flagged risk in one place.</p>
</div>
</div>
</div>
              </div>
              <div className="faq-item">
                <button className="faq-q" type="button" aria-expanded={"false"}>
                  <span className="faq-num">08</span>
                  <span className="qt">Can I change the agreement after downloading it?</span>
                  <span className="faq-toggle" aria-hidden={"true"}>
<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
<path d="M12 5v14M5 12h14" />
</svg>
</span>
                </button>
                <div className="faq-a">
<div>
<div className="faq-a-inner">
<p>Yes. Edit the Word file like any document and keep the PDF as the clean copy. If you change a key term — fees, term or notice — re-run the risk review so the flags match the new wording.</p>
</div>
</div>
</div>
              </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>


    <footer data-scroll-section="footer">
      <NitisaraSectionSkeleton kind="footer" showSocials={socials.length > 0} />
      <span className="foot-glow" data-plx="0.3" aria-hidden={"true"}>
</span>
      <div className="wrap">
        <div className="foot-panel" data-reveal>
          <div className={`foot-grid${socials.length === 0 ? " foot-grid-no-socials" : ""}`}>
            <div className="foot-intro">
              <a className="brand" href="#top" aria-label={`${brand} home`}>
                <span className="name" aria-hidden="true">{Array.from(brand).map((letter, index) => <span key={index}>{letter}</span>)}</span>
              </a>
              <p className="foot-tag">A clearer service agreement, built from your deal.</p>
              <p className="foot-sub">Draft a Service Level Agreement from the built-in template, see the risks in plain words, and download a clean PDF or Word file.</p>
              <button className="foot-start" type="button" data-login>Start drafting<span className="arr-c" aria-hidden={"true"}>
<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
<path d="M6 18L18 6M9 6h9v9" />
</svg>
</span>
</button>
            </div>
            <nav className="foot-col" aria-label="Explore">
              <h4>Explore</h4>
              <ul>
                <li>
<a href="#contracts">Agreement</a>
</li>
                <li>
<a href="#pricing">Plans</a>
</li>
                <li>
<a href="#faq">Questions</a>
</li>
                <li>
<a href="#top" data-login>Log in</a>
</li>
              </ul>
            </nav>
            {socials.length > 0 ? <div className="foot-col">
              <h4>Follow {brand}</h4>
              <div className="social-list">
                {socials.map(({ platform, href }) => <a className="social-pill" key={platform} href={href} target="_blank" rel="noopener noreferrer">{platform}<span aria-hidden="true">↗</span></a>)}
              </div>
            </div> : null}
            <div className="foot-col">
              <h4>Terms &amp; policies</h4>
              <ul>
                <li>
<button type="button" data-policy="terms">Terms of Service</button>
</li>
                <li>
<button type="button" data-policy="privacy">Privacy Policy</button>
</li>
                <li>
<button type="button" data-policy="cookies">Cookie Policy</button>
</li>
                <li>
<button type="button" data-policy="refunds">Refunds &amp; Cancellation</button>
</li>
                <li>
<button type="button" data-policy="disclaimer">Disclaimer</button>
</li>
              </ul>
            </div>
          </div>
          <div className="foot-giant" aria-hidden={"true"}>
            <div className="giant-inner" id="giantInner">{Array.from(brand.toUpperCase()).map((letter, index) => <span key={index}>{letter}</span>)}</div>
          </div>
          <div className="foot-bot">
            <p className="copy">{brand} © 2026<span aria-hidden={"true"}>·</span>
<button type="button" data-policy="privacy">Privacy Policy</button>
<span aria-hidden={"true"}>·</span>
<button type="button" data-policy="terms">Terms of Service</button>
</p>
            <p className="disc">Starting draft only — not legal advice. Have an advocate review before signing.</p>
          </div>
        </div>
      </div>
    </footer>


    <PolicyModal brand={brand} monthlyPrice={`₹${monthlyAmount}`} annualPrice={`₹${annualAmount}`} />

    <div id="toast" role="status" aria-live="polite">
</div>



    </>
  );
}
