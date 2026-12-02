"use client";

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent, type TouchEvent } from "react";

const clauses = [
  {
    title: "1. Services",
    body: "The Service Provider shall provide the services described in Part A of the Schedule to the Customer, with reasonable skill and care.",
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
    title: "4. Governing law",
    body: "This Agreement, and any dispute arising from it, is governed by the laws that apply at the place of the deal.",
  },
] as const;

const holdMs = 4600;

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function DocumentMark() {
  return (
    <span className="chip" aria-hidden="true">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none">
        <path d="M6 2.5h8L19 7.5v14H6v-19Z" fill="#fff" opacity=".95" />
        <path d="M13.5 2.5v5.5H19" fill="#a9cbb6" />
        <path d="M9 12h6M9 15.5h6" stroke="#2f5d4a" strokeWidth="1.7" strokeLinecap="round" />
      </svg>
    </span>
  );
}

export function HeroCarousel() {
  const stageRef = useRef<HTMLDivElement>(null);
  const stageTiltRef = useRef<HTMLDivElement>(null);
  const touchStart = useRef<number | null>(null);
  const tiltFrame = useRef<number | null>(null);
  const pendingTilt = useRef({ x: 0, y: 0 });
  const [current, setCurrent] = useState(0);
  const [pointerInside, setPointerInside] = useState(false);
  const [focusWithin, setFocusWithin] = useState(false);
  const [compact, setCompact] = useState(false);
  const [finePointer, setFinePointer] = useState(false);
  const [scrambleTurn, setScrambleTurn] = useState(0);
  const [timerRevision, setTimerRevision] = useState(0);
  const reduced = useReducedMotion();
  const paused = pointerInside || focusWithin;

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const update = () => setCompact(stage.clientWidth <= 560);
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const query = window.matchMedia("(pointer: fine)");
    const update = () => setFinePointer(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    let timer: number | null = null;
    const stop = () => {
      if (timer !== null) window.clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (reduced || paused || document.visibilityState !== "visible" || timer !== null) return;
      timer = window.setInterval(() => setCurrent((value) => (value + 1) % clauses.length), holdMs);
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") stop();
      else start();
    };
    start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [paused, reduced, timerRevision]);

  useEffect(() => () => {
    if (tiltFrame.current !== null) window.cancelAnimationFrame(tiltFrame.current);
  }, []);

  useEffect(() => {
    if (!scrambleTurn || reduced) return;
    const heading = stageRef.current?.querySelector<HTMLElement>(".doc-card[aria-pressed='true'] h3");
    if (!heading) return;
    const original = heading.textContent ?? "";
    const glyphs = "ABCDEFGHKMNPRSTUVXYZ#%&@*+=";
    let frame = 0;
    const total = Math.max(10, Math.min(22, original.length));
    const timer = window.setInterval(() => {
      frame += 1;
      const reveal = Math.floor((frame / total) * original.length * 1.4);
      heading.textContent = Array.from(original, (character, index) => {
        if (character === " " || index < reveal) return character;
        return glyphs[Math.floor(Math.random() * glyphs.length)];
      }).join("");
      if (frame >= total) {
        window.clearInterval(timer);
        heading.textContent = original;
      }
    }, 34);
    return () => {
      window.clearInterval(timer);
      heading.textContent = original;
    };
  }, [scrambleTurn, current, reduced]);

  function choose(index: number, scramble = true) {
    setCurrent((index + clauses.length) % clauses.length);
    setTimerRevision((revision) => revision + 1);
    if (scramble) setScrambleTurn((turn) => turn + 1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      choose(current + 1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      choose(current - 1);
    }
  }

  function onTouchStart(event: TouchEvent<HTMLDivElement>) {
    touchStart.current = event.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(event: TouchEvent<HTMLDivElement>) {
    if (touchStart.current === null) return;
    const end = event.changedTouches[0]?.clientX;
    if (end !== undefined && Math.abs(end - touchStart.current) > 42) {
      choose(current + (end < touchStart.current ? 1 : -1));
    }
    touchStart.current = null;
  }

  function applyTilt() {
    tiltFrame.current = null;
    const element = stageTiltRef.current;
    if (!element) return;
    element.style.transform = `rotateY(${pendingTilt.current.x}deg) rotateX(${pendingTilt.current.y}deg)`;
    element.style.transition = "transform .5s cubic-bezier(.22,1,.36,1)";
  }

  function queueTilt(x: number, y: number) {
    pendingTilt.current = { x, y };
    if (tiltFrame.current === null) tiltFrame.current = window.requestAnimationFrame(applyTilt);
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!finePointer || reduced) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - bounds.left) / bounds.width - 0.5) * 10;
    const y = -((event.clientY - bounds.top) / bounds.height - 0.5) * 8;
    queueTilt(x, y);
  }

  function onFocusLeave(event: FocusEvent<HTMLDivElement>) {
    if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) {
      setFocusWithin(false);
    }
  }

  return (
    <div
      className="stage-carousel"
      style={{ display: "contents" }}
      onPointerEnter={() => setPointerInside(true)}
      onPointerLeave={() => {
        setPointerInside(false);
        if (finePointer && !reduced) queueTilt(0, 0);
      }}
      onFocusCapture={() => setFocusWithin(true)}
      onBlurCapture={onFocusLeave}
    >
      <div
        className="stage"
        id="stage"
        ref={stageRef}
        tabIndex={0}
        role="group"
        aria-roledescription="carousel"
        aria-label="Service Level Agreement clauses"
        onKeyDown={onKeyDown}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onPointerMove={onPointerMove}
      >
        <div className="stage-tilt" id="stageTilt" ref={stageTiltRef}>
        {clauses.map((clause, index) => {
          const offset = (index - current + clauses.length) % clauses.length;
          const scale = compact ? 0.35 : 1;
          let transform = "";
          let zIndex = 10;
          let filter = "brightness(.92)";
          if (offset === 0) {
            transform = "translate(0,-50%) perspective(1100px) rotateY(0deg) scale(1)";
            zIndex = 40;
            filter = "brightness(1)";
          } else if (offset === 1) {
            transform = `translate(${52 * scale}px,calc(-50% + ${16 * scale}px)) perspective(1100px) rotateY(-10deg) scale(.955)`;
            zIndex = 30;
            filter = "brightness(.965)";
          } else if (offset === 2) {
            transform = `translate(${100 * scale}px,calc(-50% + ${32 * scale}px)) perspective(1100px) rotateY(-15deg) scale(.91)`;
            zIndex = 20;
          } else {
            transform = `translate(${100 * scale}px,calc(-50% + ${32 * scale}px)) perspective(1100px) rotateY(-15deg) scale(.885)`;
          }
          const active = offset === 0;
          return (
            <article
              className="doc-card"
              key={clause.title}
              style={{ transform, opacity: 1, filter, zIndex, pointerEvents: offset === 3 ? "none" : "auto" }}
              role={active ? "button" : undefined}
              aria-label={active ? `Clause: ${clause.title}. Activate for next clause.` : undefined}
              aria-hidden={offset === 3 ? true : undefined}
              tabIndex={active ? 0 : -1}
              onClick={() => choose(index === current ? current + 1 : index)}
              onKeyDown={(event) => {
                if (active && (event.key === "Enter" || event.key === " ")) {
                  event.preventDefault();
                  choose(current + 1);
                }
              }}
            >
              <DocumentMark />
              <p className="k">Service Level Agreement</p>
              <div className="rule" />
              <h3>{clause.title}</h3>
              <p>{clause.body}</p>
            </article>
          );
        })}
        </div>
        <div className="boot-skel" aria-hidden="true"><div className="sk-card sk-shimmer" /></div>
      </div>
      <div className="stage-ui">
        <div className="track" aria-hidden="true">
          <i id="trackFill" style={{ width: `${((current + 1) / clauses.length) * 100}%` }} />
        </div>
        <div className="dots" id="dots" role="tablist" aria-label="Choose clause">
          {clauses.map((clause, index) => (
            <button
              type="button"
              role="tab"
              key={clause.title}
              aria-label={`Show clause ${clause.title}`}
              aria-selected={index === current}
              className={index === current ? "on" : undefined}
              onClick={() => choose(index)}
            >
              <i />
            </button>
          ))}
        </div>
        <div className="arrows">
          <button type="button" id="prevBtn" aria-label="Previous clause" onClick={() => choose(current - 1)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
          </button>
          <button type="button" id="nextBtn" aria-label="Next clause" onClick={() => choose(current + 1)}>
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
          </button>
        </div>
      </div>
    </div>
  );
}
