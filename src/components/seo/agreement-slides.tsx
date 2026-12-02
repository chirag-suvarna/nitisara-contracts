"use client";

import { useEffect, useState, type CSSProperties } from "react";

import styles from "./agreement-slides.module.css";

const slides = [
  {
    title: "1. Services",
    body: "The Service Provider shall provide the services described in Part A of the Schedule to the Customer, with reasonable skill and care and in line with all laws that apply to it.",
  },
  {
    title: "2. Term",
    body: "This Agreement starts on the effective date and continues for the initial term, unless it ends earlier.",
  },
  {
    title: "3. Service levels",
    body: "The Service Provider shall meet the service levels in Part B of the Schedule in every calendar month.",
  },
  {
    title: "4. Fees and payment",
    body: "The Customer shall pay the fees in Part C of the Schedule. The fees do not include goods and services tax.",
  },
  {
    title: "5. Confidentiality",
    body: "Each party keeps the other's non-public business information secret and uses it only for this Agreement.",
  },
  {
    title: "8. Governing law",
    body: "This Agreement is governed by the laws of India.",
  },
] as const;

const HOLD_MS = 5200;

/** A fan of SLA clauses. Hover, click, or focus brings a clause forward; autoplay pauses while the pointer or focus stays inside. */
export function AgreementSlides() {
  const [current, setCurrent] = useState(0);
  const [pointerInside, setPointerInside] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [motion, setMotion] = useState(true);
  const paused = pointerInside || focusWithin;

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setMotion(!reduced.matches);
    apply();
    reduced.addEventListener("change", apply);
    return () => reduced.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!motion || paused) return;
    const timer = window.setTimeout(() => {
      setCurrent((value) => (value + 1) % slides.length);
    }, HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [motion, paused, current]);

  return (
    <div
      className={styles.stage}
      style={{ "--count": slides.length } as CSSProperties}
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => setPointerInside(false)}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={(event) => {
        const next = event.relatedTarget;
        if (!(next instanceof Node) || !event.currentTarget.contains(next)) setFocusWithin(false);
      }}
    >
      {slides.map((slide, index) => (
        <button
          className={styles.card}
          type="button"
          data-active={index === current ? "true" : "false"}
          aria-label={slide.title}
          aria-pressed={index === current}
          key={slide.title}
          style={{ "--spine": index > current ? index - 1 : index } as CSSProperties}
          onPointerEnter={() => setCurrent(index)}
          onFocus={() => {
            setCurrent(index);
          }}
          onClick={() => setCurrent(index)}
        >
          <img src="/mark.svg" alt="" width={28} height={28} />
          <strong>{slide.title}</strong>
          <p>{slide.body}</p>
        </button>
      ))}
      {motion && !paused ? <span className={styles.meter} key={current}><i /></span> : null}
    </div>
  );
}
