"use client";

import { useEffect, useState } from "react";

import styles from "./workspace-story.module.css";

const STEP_DURATION = 3800;

const steps = [
  {
    title: "Tell us who the deal is between",
    description: "Choose whether you provide or receive the service, then enter the two business names.",
  },
  {
    title: "Describe the deal in one paragraph",
    description: "Fill the work, exclusions, place, fees, payment, term, and notice. Any order is fine.",
  },
  {
    title: "Check the terms and the risk review",
    description: "Confirm what you stated, then read the highest ranked other-side risks. The result is preliminary.",
  },
  {
    title: "Generate & download the draft",
    description: "Your draft is built from your own words — download it as a clean file, ready to share, review and sign.",
  },
] as const;

export function WorkspaceHowItWorks() {
  const [activeStep, setActiveStep] = useState(0);
  const [pointerInside, setPointerInside] = useState(false);
  const [focusInside, setFocusInside] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [documentVisible, setDocumentVisible] = useState(true);
  const isPaused = pointerInside || focusInside || !documentVisible;

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    const update = () => setDocumentVisible(!document.hidden);
    update();
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (isPaused || reducedMotion) return;
    const timer = window.setTimeout(() => {
      setActiveStep((current) => (current + 1) % steps.length);
    }, STEP_DURATION);
    return () => window.clearTimeout(timer);
  }, [activeStep, isPaused, reducedMotion]);

  return (
    <section className={styles.how} id="how" aria-labelledby="how-heading">
      <div className={styles.wrap}>
        <header className={styles.heading}>
          <h2 id="how-heading">How it <em>works</em></h2>
          <p>Four short steps take you from a blank page to a clean draft, ready to review and sign — every clause built from your own words.</p>
        </header>
        <div
          className={styles.steps}
          aria-label="Agreement workflow"
          onPointerEnter={() => setPointerInside(true)}
          onPointerLeave={() => setPointerInside(false)}
          onFocus={() => setFocusInside(true)}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setFocusInside(false);
          }}
        >
          {steps.map((step, index) => {
            const active = activeStep === index;
            return (
              <div className={`${styles.step}${active ? ` ${styles.active}` : ""}`} key={step.title}>
                <span className={styles.track} aria-hidden="true" />
                <span
                  className={styles.progress}
                  data-active={active ? "true" : undefined}
                  data-running={active && !isPaused && !reducedMotion ? "true" : undefined}
                  data-reduced={reducedMotion ? "true" : undefined}
                  aria-hidden="true"
                />
                <button
                  className={styles.number}
                  type="button"
                  aria-label={`Step ${index + 1} — ${step.title}`}
                  aria-current={active ? "step" : undefined}
                  onClick={() => setActiveStep(index)}
                >
                  {index + 1}
                </button>
                <div className={styles.stepText}>
                  <div className={styles.stepTextInner}>
                    <h3>{step.title}</h3>
                    <p>{step.description}</p>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
