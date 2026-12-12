"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";

import type { SlaIntakeResult, SlaIntakeSubmission } from "@/components/product/sla-intake-dialog";
import { apiJson, SIGN_IN_INTENT, writeSessionJson } from "@/components/product/client-api";

import { NitisaraMarkup } from "./nitisara-markup";
import { openPolicyEvent, type PolicyKey } from "./nitisara-policy-modal";

const SlaIntakeDialog = dynamic(
  () => import("@/components/product/sla-intake-dialog").then((module) => module.SlaIntakeDialog),
);

type LandingProps = {
  brand: string;
  purpose: "draft" | "account";
  intent: string | null;
  authFailed: boolean;
  draftTemplateId: string | null;
  pricingAvailable: boolean;
  riskReviewAvailable: boolean;
  isProduction: boolean;
  monthlyAmount: string;
  annualAmount: string;
  annualMonthlyAmount: string;
};

type DemoSchedule = {
  after: (callback: () => void, delay: number) => number;
  every: (callback: () => void, delay: number) => number;
  clearInterval: (id: number) => void;
  clearAll: () => void;
};

function installInteractions(root: HTMLDivElement, draftTemplateId: string | null) {
  const controller = new AbortController();
  const observers: IntersectionObserver[] = [];
  const timeouts = new Set<number>();
  const intervals = new Set<number>();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const signal = controller.signal;
  const select = <T extends Element = HTMLElement>(query: string, scope: ParentNode = root) => scope.querySelector<T>(query);
  const selectAll = <T extends Element = HTMLElement>(query: string, scope: ParentNode = root) => Array.from(scope.querySelectorAll<T>(query));
  const after = (callback: () => void, delay: number) => {
    const id = window.setTimeout(() => {
      timeouts.delete(id);
      callback();
    }, delay);
    timeouts.add(id);
    return id;
  };
  const every = (callback: () => void, delay: number) => {
    const id = window.setInterval(callback, delay);
    intervals.add(id);
    return id;
  };

  const scrollSections = selectAll<HTMLElement>("[data-scroll-section]");
  if (scrollSections.length) {
    root.dataset.scrollReady = "true";
    if (typeof IntersectionObserver === "undefined") {
      scrollSections.forEach((section) => {
        section.dataset.scrollState = "ready";
        section.setAttribute("aria-busy", "false");
      });
    } else {
      const scrollObserver = new IntersectionObserver((entries, observer) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const section = entry.target as HTMLElement;
          section.dataset.scrollState = "ready";
          section.setAttribute("aria-busy", "false");
          observer.unobserve(section);
        });
      }, { rootMargin: "120px 0px" });
      scrollSections.forEach((section) => {
        section.dataset.scrollState = "pending";
        section.setAttribute("aria-busy", "true");
        scrollObserver.observe(section);
      });
      observers.push(scrollObserver);
    }
  }

  const toastElement = select<HTMLDivElement>("#toast");
  let toastTimer: number | null = null;
  function toast(label: string, detail = "", duration = 3400) {
    if (!toastElement) return;
    const strong = document.createElement("b");
    strong.textContent = label;
    toastElement.replaceChildren(strong, document.createTextNode(detail));
    toastElement.classList.add("show");
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    toastTimer = after(() => {
      toastTimer = null;
      toastElement.classList.remove("show");
    }, duration);
  }

  const header = select<HTMLElement>("#siteHeader");
  const progress = select<HTMLElement>("#progress");
  const hero = select<HTMLElement>("#hero");
  function onScroll() {
    header?.classList.toggle("scrolled", window.scrollY > 24);
    header?.classList.toggle("past-hero", window.scrollY > (hero?.offsetHeight ? hero.offsetHeight - 160 : 480));
    const height = document.documentElement.scrollHeight - window.innerHeight;
    if (progress) progress.style.width = `${height > 0 ? (window.scrollY / height) * 100 : 0}%`;
  }
  window.addEventListener("scroll", onScroll, { passive: true, signal });
  onScroll();

  const menuPill = select<HTMLElement>("#menuPill");
  const menuToggle = select<HTMLButtonElement>("#menuToggle");
  const menuInk = select<HTMLElement>("#menuInk");
  const menuLinks = selectAll<HTMLAnchorElement>("[data-menu-link]");
  function placeInk() {
    const active = select<HTMLAnchorElement>(".menu-links a.active");
    if (!menuInk || !active) return;
    const width = 18;
    menuInk.style.left = `${active.offsetLeft + (active.offsetWidth - width) / 2}px`;
    menuInk.style.width = `${width}px`;
  }
  function setMenu(open: boolean) {
    if (!menuPill || !menuToggle) return;
    menuPill.classList.toggle("open", open);
    menuToggle.setAttribute("aria-expanded", String(open));
    menuToggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
    if (open) {
      after(placeInk, 60);
      after(placeInk, 650);
    }
  }
  menuToggle?.addEventListener("click", (event) => {
    event.stopPropagation();
    setMenu(!menuPill?.classList.contains("open"));
  }, { signal });
  menuLinks.forEach((link) => link.addEventListener("click", () => setMenu(false), { signal }));
  document.addEventListener("click", (event) => {
    if (menuPill && event.target instanceof Node && !menuPill.contains(event.target)) setMenu(false);
  }, { signal });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setMenu(false);
  }, { signal });
  if (typeof IntersectionObserver !== "undefined") {
    const menuSectionIds = ["hero", "contracts", "pricing", "faq"];
    const sectionObserver = new IntersectionObserver((entries) => {
      const focusLine = window.innerHeight * 0.42;
      const activeEntry = entries
        .filter((entry) => entry.isIntersecting)
        .sort((left, right) => {
          const distanceFromFocus = (entry: IntersectionObserverEntry) => {
            const { top, bottom } = entry.boundingClientRect;
            return focusLine < top ? top - focusLine : focusLine > bottom ? focusLine - bottom : 0;
          };
          return distanceFromFocus(left) - distanceFromFocus(right);
        })[0];
      if (!activeEntry) return;
      const sectionId = (activeEntry.target as HTMLElement).id;
      const activeHref = sectionId === "hero" ? null : `#${sectionId}`;
      menuLinks.forEach((link) => link.classList.toggle("active", link.getAttribute("href") === activeHref));
      placeInk();
    }, { rootMargin: "-38% 0px -55% 0px" });
    menuSectionIds.forEach((id) => {
      const section = select<HTMLElement>(`#${id}`);
      if (section) sectionObserver.observe(section);
    });
    observers.push(sectionObserver);
  }
  window.addEventListener("resize", placeInk, { signal });

  if (typeof IntersectionObserver !== "undefined") {
    const revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("in");
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.05, rootMargin: "0px 0px 45% 0px" });
    selectAll<HTMLElement>("[data-reveal]").forEach((element) => revealObserver.observe(element));
    observers.push(revealObserver);
  }
  function revealSweep() {
    selectAll<HTMLElement>("[data-reveal]:not(.in)").forEach((element) => {
      if (element.getBoundingClientRect().top < window.innerHeight + 320) element.classList.add("in");
    });
  }
  window.addEventListener("scroll", revealSweep, { passive: true, signal });
  after(revealSweep, 400);
  after(revealSweep, 1000);
  after(() => selectAll<HTMLElement>("[data-reveal]").forEach((element) => element.classList.add("in")), 1800);

  hero?.addEventListener("pointermove", (event) => {
    const bounds = hero.getBoundingClientRect();
    hero.style.setProperty("--mx", `${((event.clientX - bounds.left) / bounds.width) * 100}%`);
    hero.style.setProperty("--my", `${((event.clientY - bounds.top) / bounds.height) * 100}%`);
  }, { signal });

  function goLogin(focus: boolean) {
    setMenu(false);
    menuLinks.forEach((link) => link.classList.remove("active"));
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
    if (focus) after(() => select<HTMLInputElement>("#auth-email")?.focus({ preventScroll: true }), 650);
  }
  selectAll<HTMLElement>("[data-login]").forEach((element) => element.addEventListener("click", (event) => {
    if (element instanceof HTMLAnchorElement) event.preventDefault();
    goLogin(true);
  }, { signal }));

  const planNote = select<HTMLElement>("#planNote");
  selectAll<HTMLButtonElement>("[data-select-plan]").forEach((button) => button.addEventListener("click", () => {
    const name = button.getAttribute("data-select-plan");
    if (!name) return;
    selectAll<HTMLElement>(".plan").forEach((plan) => plan.classList.toggle("selected", plan.getAttribute("data-plan") === name));
    if (planNote) {
      const bold = document.createElement("b");
      bold.textContent = name;
      planNote.replaceChildren("Plan selected: ", bold, document.createTextNode(" — finish signing in to continue."));
      planNote.classList.add("show");
    }
    if (name === "Free") writeSessionJson(SIGN_IN_INTENT, draftTemplateId ? `generator:${draftTemplateId}` : null);
    else writeSessionJson(SIGN_IN_INTENT, "settings:plans");
    toast(name, " selected — sign in above to continue.");
    goLogin(false);
  }, { signal }));

  selectAll<HTMLButtonElement | HTMLAnchorElement>("[data-policy]").forEach((trigger) => trigger.addEventListener("click", (event) => {
    event.preventDefault();
    const key = trigger.getAttribute("data-policy");
    if (!key || !isPolicyKey(key)) return;
    window.dispatchEvent(new CustomEvent(openPolicyEvent, { detail: { key, trigger } }));
  }, { signal }));

  select<HTMLButtonElement>("#faqContact")?.addEventListener("click", () => {
    toast("Contact us", " — sign in above and the team can help with your draft.");
  }, { signal });

  selectAll<HTMLElement>(".faq-item").forEach((item) => {
    const question = select<HTMLButtonElement>(".faq-q", item);
    question?.addEventListener("click", () => {
      const wasOpen = item.classList.contains("open");
      selectAll<HTMLElement>(".faq-item").forEach((other) => {
        other.classList.remove("open");
        select<HTMLButtonElement>(".faq-q", other)?.setAttribute("aria-expanded", "false");
      });
      if (!wasOpen) {
        item.classList.add("open");
        question.setAttribute("aria-expanded", "true");
      }
    }, { signal });
  });

  function scramble(element: HTMLElement | null) {
    if (reduced || !element || element.dataset.scrambling === "true") return;
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) {
      if (walker.currentNode.textContent?.trim()) nodes.push(walker.currentNode as Text);
    }
    if (!nodes.length) return;
    element.dataset.scrambling = "true";
    const originals = nodes.map((node) => node.nodeValue ?? "");
    const maxLength = Math.max(...originals.map((value) => value.length));
    const total = Math.max(10, Math.min(22, maxLength));
    let frame = 0;
    const glyphs = "ABCDEFGHKMNPRSTUVXYZ#%&@*+=";
    const id = every(() => {
      frame += 1;
      const progressRatio = frame / total;
      nodes.forEach((node, nodeIndex) => {
        const original = originals[nodeIndex] ?? "";
        const reveal = Math.floor(progressRatio * original.length * 1.4);
        node.nodeValue = Array.from(original, (character, index) => character === " " || index < reveal
          ? character
          : glyphs[Math.floor(Math.random() * glyphs.length)]).join("");
      });
      if (frame >= total) {
        window.clearInterval(id);
        intervals.delete(id);
        nodes.forEach((node, index) => { node.nodeValue = originals[index] ?? ""; });
        delete element.dataset.scrambling;
      }
    }, 34);
  }
  selectAll<HTMLElement>(".sec-head h2, .pricing-head h2, .faq-side h2").forEach((heading) => {
    heading.addEventListener("pointerenter", () => scramble(heading), { signal });
  });

  let parallaxFrame = 0;
  if (!reduced) {
    const parallaxElements = selectAll<HTMLElement>("[data-plx]");
    const giant = select<HTMLElement>("#giantInner");
    function updateParallax() {
      parallaxFrame = 0;
      const viewportHeight = window.innerHeight;
      parallaxElements.forEach((element) => {
        const parent = element.parentElement;
        if (!parent) return;
        const bounds = parent.getBoundingClientRect();
        if (bounds.bottom < -200 || bounds.top > viewportHeight + 200) return;
        const position = (bounds.top + bounds.height / 2 - viewportHeight / 2) / viewportHeight;
        const translateX = element.classList.contains("foot-glow") ? " translateX(-50%)" : "";
        element.style.transform = `translateY(${position * -(Number(element.dataset.plx) || 0) * 120}px)${translateX}`;
      });
      if (giant) {
        const bounds = giant.getBoundingClientRect();
        if (bounds.bottom > -200 && bounds.top < viewportHeight + 200) {
          const position = (bounds.top + bounds.height / 2 - viewportHeight / 2) / viewportHeight;
          giant.style.transform = `translateY(24%) translateX(${position * -34}px)`;
        }
      }
    }
    window.addEventListener("scroll", () => {
      if (!parallaxFrame) parallaxFrame = window.requestAnimationFrame(updateParallax);
    }, { passive: true, signal });
    updateParallax();
  }

  const bootStart = Date.now();
  const endBoot = () => root.removeAttribute("data-booting");
  if (reduced) endBoot();
  else {
    window.addEventListener("load", () => after(endBoot, Math.max(0, 550 - (Date.now() - bootStart))), { once: true, signal });
    after(endBoot, 1500);
  }
  after(() => selectAll<HTMLElement>(".boot-loader").forEach((status) => status.remove()), 3200);

  const demoSchedule: DemoSchedule = createDemoSchedule();
  const cleanupDemo = installDemo(root, reduced, demoSchedule, toast);

  return () => {
    controller.abort();
    observers.forEach((observer) => observer.disconnect());
    timeouts.forEach((id) => window.clearTimeout(id));
    intervals.forEach((id) => window.clearInterval(id));
    if (toastTimer !== null) window.clearTimeout(toastTimer);
    if (parallaxFrame) window.cancelAnimationFrame(parallaxFrame);
    cleanupDemo();
    demoSchedule.clearAll();
  };
}

function isPolicyKey(value: string): value is PolicyKey {
  return value === "terms" || value === "privacy" || value === "cookies" || value === "refunds" || value === "disclaimer";
}

function createDemoSchedule(): DemoSchedule {
  const timeouts = new Set<number>();
  const intervals = new Set<number>();
  return {
    after(callback, delay) {
      const id = window.setTimeout(() => {
        timeouts.delete(id);
        callback();
      }, delay);
      timeouts.add(id);
      return id;
    },
    every(callback, delay) {
      const id = window.setInterval(callback, delay);
      intervals.add(id);
      return id;
    },
    clearInterval(id) {
      window.clearInterval(id);
      intervals.delete(id);
    },
    clearAll() {
      timeouts.forEach((id) => window.clearTimeout(id));
      intervals.forEach((id) => window.clearInterval(id));
      timeouts.clear();
      intervals.clear();
    },
  };
}

function installDemo(root: HTMLElement, reduced: boolean, schedule: DemoSchedule, toast: (label: string, detail?: string, duration?: number) => void): () => void {
  const find = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = root) => scope.querySelector<T>(selector);
  const all = <T extends Element = HTMLElement>(selector: string, scope: ParentNode = root) => Array.from(scope.querySelectorAll<T>(selector));
  const foundWindowElement = find<HTMLElement>("#demoWindow");
  if (!foundWindowElement) return () => {};
  const windowElement: HTMLElement = foundWindowElement;
  const views = all<HTMLElement>(".demo-view", windowElement);
  const fillButton = find<HTMLButtonElement>("#demoFillBtn");
  const generateButton = find<HTMLButtonElement>("#demoGenBtn");
  const downloadButton = find<HTMLButtonElement>("#demoDlBtn");
  const downloadMenu = find<HTMLElement>("#demoDlMenu");
  const downloadToast = find<HTMLElement>("#demoToast");
  const progress = find<HTMLElement>("#demoProgress");
  const pauseButton = find<HTMLButtonElement>("#demoPause");
  const backButton = find<HTMLButtonElement>("#demoBack");
  const toastStack = find<HTMLElement>("#demoToasts");
  const stage = find<HTMLElement>("#demoStage");
  const cursor = find<HTMLElement>("#demoCursor");
  let paused = false;
  let generation = 0;
  let started = false;
  let progressTimer: number | null = null;
  let elapsed = 0;
  let currentView = 0;
  let touched = false;
  let hotElement: HTMLElement | null = null;
  let observer: IntersectionObserver | null = null;
  const totalDuration = 15000;
  const notices = ["Open the template", "Answer the questions", "Generate the PDF", "Risks & download"];

  function clearAll() {
    schedule.clearAll();
    if (progressTimer !== null) {
      window.clearInterval(progressTimer);
      progressTimer = null;
    }
  }

  function later(callback: () => void, delay: number) {
    let remaining = delay;
    let previous = Date.now();
    const timer = schedule.every(() => {
      const now = Date.now();
      if (!paused) remaining -= now - previous;
      previous = now;
      if (remaining <= 0) {
        schedule.clearInterval(timer);
        callback();
      }
    }, 50);
    return timer;
  }

  function pushNotice(index: number) {
    if (!toastStack || toastStack.querySelector(`[data-toast="${index}"]`)) return;
    all<HTMLElement>(".step-toast", toastStack).forEach((item) => {
      item.classList.remove("current");
      item.classList.add("done");
      const number = find<HTMLElement>(".st-n", item);
      if (number) number.textContent = "✓";
    });
    const notice = document.createElement("div");
    notice.className = "step-toast current";
    notice.dataset.toast = String(index);
    const number = document.createElement("span");
    number.className = "st-n";
    number.textContent = String(index + 1);
    const label = document.createElement("span");
    label.className = "st-tx";
    const bold = document.createElement("b");
    bold.textContent = notices[index] ?? "";
    label.append(bold);
    notice.append(number, label);
    toastStack.append(notice);
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => notice.classList.add("pop")));
  }

  function cameraReset() {
    if (stage) stage.style.transform = "";
  }

  function showView(index: number) {
    currentView = index;
    windowElement.classList.toggle("at-start", index === 0);
    views.forEach((view, viewIndex) => view.classList.toggle("on", viewIndex === index));
    cameraReset();
    pushNotice(index);
  }

  function cameraFor(element: HTMLElement, zoom = 1.45) {
    let scale = zoom;
    if (windowElement.clientWidth < 720) scale = 1 + (scale - 1) * 0.65;
    let x = 0;
    let y = 0;
    let node: HTMLElement | null = element;
    while (node && node !== stage) {
      x += node.offsetLeft;
      y += node.offsetTop;
      node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
    }
    const centerX = x + element.offsetWidth / 2;
    const centerY = y + element.offsetHeight / 2;
    return {
      scale,
      centerX,
      centerY,
      x: (stage?.clientWidth ?? windowElement.clientWidth) / 2 - scale * centerX,
      y: (stage?.clientHeight ?? windowElement.clientHeight) / 2 - scale * centerY,
    };
  }

  function cameraTo(element: HTMLElement | null, zoom?: number) {
    if (!stage || !element || reduced) return;
    const camera = cameraFor(element, zoom);
    stage.style.transform = `translate(${camera.x}px,${camera.y}px) scale(${camera.scale})`;
  }

  function moveCursor(element: HTMLElement | null, zoom?: number, options?: { hot?: boolean }) {
    if (!cursor || !element) return;
    let x: number;
    let y: number;
    if (stage && !reduced) {
      const camera = cameraFor(element, zoom);
      let stageX = 0;
      let stageY = 0;
      let node: HTMLElement | null = stage;
      while (node && node !== windowElement) {
        stageX += node.offsetLeft;
        stageY += node.offsetTop;
        node = node.offsetParent instanceof HTMLElement ? node.offsetParent : null;
      }
      x = stageX + camera.x + camera.scale * camera.centerX;
      y = stageY + camera.y + camera.scale * camera.centerY;
    } else {
      const windowBounds = windowElement.getBoundingClientRect();
      const bounds = element.getBoundingClientRect();
      x = bounds.left - windowBounds.left + bounds.width / 2;
      y = bounds.top - windowBounds.top + bounds.height / 2;
    }
    cursor.style.transform = `translate(${x - 6}px,${y - 3.5}px)`;
    cursor.classList.add("show");
    if (hotElement && hotElement !== element) hotElement.classList.remove("cursor-hot");
    if (options?.hot === false) {
      if (hotElement === element) hotElement = null;
    } else {
      hotElement = element;
      element.classList.add("cursor-hot");
    }
    cameraTo(element, zoom);
  }

  function hoverOn(element: HTMLElement | null) {
    element?.classList.add("hovered");
  }

  function press(element: HTMLElement | null) {
    if (!element) return;
    element.classList.add("hovered");
    if (cursor) {
      cursor.classList.remove("click");
      void cursor.offsetWidth;
      cursor.classList.add("click");
    }
    element.classList.remove("zoom-pulse");
    void element.offsetWidth;
    element.classList.add("zoom-pulse");
    schedule.after(() => {
      element.classList.remove("hovered", "zoom-pulse");
      if (hotElement === element) {
        element.classList.remove("cursor-hot");
        hotElement = null;
      }
    }, 560);
  }

  function typeInto(selector: string, value: string, speed: number, done: () => void) {
    const input = find<HTMLInputElement>(selector, windowElement);
    if (!input) {
      done();
      return;
    }
    input.value = "";
    let index = 0;
    const interval = schedule.every(() => {
      if (paused) return;
      index += 1;
      input.value = value.slice(0, index);
      if (index >= value.length) {
        schedule.clearInterval(interval);
        done();
      }
    }, speed);
  }

  function startProgress() {
    elapsed = 0;
    if (progress) progress.style.width = "0%";
    progressTimer = window.setInterval(() => {
      if (paused) return;
      elapsed += 100;
      if (progress) progress.style.width = `${Math.min(100, (elapsed / totalDuration) * 100)}%`;
    }, 100);
  }

  function resetDemo() {
    all<HTMLElement>(".q", windowElement).forEach((question) => question.classList.remove("done", "active"));
    all<HTMLInputElement>("[data-type]", windowElement).forEach((input) => { input.value = ""; });
    const intakeProgress = find<HTMLElement>("#intakeProgress", windowElement);
    if (intakeProgress) intakeProgress.style.width = "0%";
    const intakeCount = find<HTMLElement>("#intakeCount", windowElement);
    if (intakeCount) intakeCount.textContent = "0 / 3 answered";
    all<HTMLElement>("[data-gen]", windowElement).forEach((step) => step.classList.remove("done"));
    const bar = find<HTMLElement>("#genBarFill", windowElement);
    if (bar) {
      bar.style.transition = "none";
      bar.style.width = "0%";
    }
    downloadMenu?.classList.remove("open");
    downloadToast?.classList.remove("show");
    find<HTMLDetailsElement>("#risk1", windowElement)?.removeAttribute("open");
    if (toastStack) toastStack.replaceChildren();
    cameraReset();
    cursor?.classList.remove("show");
    hotElement?.classList.remove("cursor-hot");
    hotElement = null;
  }

  function syncSketch() {
    const provider = find<HTMLInputElement>('[data-type="a"]', windowElement);
    const customer = find<HTMLInputElement>('[data-type="b"]', windowElement);
    const providerValue = find<HTMLElement>('[data-bind="a"]', windowElement);
    const customerValue = find<HTMLElement>('[data-bind="b"]', windowElement);
    if (providerValue && provider?.value.trim()) providerValue.textContent = provider.value.trim();
    if (customerValue && customer?.value.trim()) customerValue.textContent = customer.value.trim();
  }

  function fillGeneratingBar(duration: number, pauseAware: boolean) {
    const bar = find<HTMLElement>("#genBarFill", windowElement);
    if (!bar) return;
    bar.style.transition = "none";
    bar.style.width = "0%";
    void bar.offsetWidth;
    if (pauseAware) {
      let elapsed = 0;
      let previous = Date.now();
      const timer = schedule.every(() => {
        const now = Date.now();
        if (!paused) elapsed += now - previous;
        previous = now;
        bar.style.width = `${Math.min(100, (elapsed / duration) * 100)}%`;
        if (elapsed >= duration) schedule.clearInterval(timer);
      }, 50);
      return;
    }
    bar.style.transition = `width ${duration}ms linear`;
    bar.style.width = "100%";
  }

  function generate(done: () => void, pauseAware = false) {
    showView(2);
    all<HTMLElement>("[data-gen]", windowElement).forEach((step) => step.classList.remove("done"));
    fillGeneratingBar(2400, pauseAware);
    const after = pauseAware ? later : schedule.after;
    all<HTMLElement>("[data-gen]", windowElement).forEach((step, index) => {
      after(() => step.classList.add("done"), 250 + index * 520);
    });
    after(done, 2650);
  }

  function userGenerate() {
    generate(() => {
      syncSketch();
      showView(3);
    });
  }

  function run() {
    clearAll();
    resetDemo();
    generation += 1;
    const thisRun = generation;
    touched = false;
    startProgress();
    showView(0);
    later(() => { moveCursor(fillButton ?? null, 1.5); hoverOn(fillButton ?? null); }, 650);
    later(() => press(fillButton ?? null), 1300);
    later(() => {
      if (thisRun !== generation) return;
      showView(1);
      later(() => {
        const firstQuestion = find<HTMLElement>('[data-q="0"]', windowElement);
        firstQuestion?.classList.add("active");
        moveCursor(find<HTMLElement>('[data-type="a"]', windowElement), 1.35, { hot: false });
        typeInto('[data-type="a"]', "Chirag Suvarna", 55, () => {
          firstQuestion?.classList.remove("active");
          firstQuestion?.classList.add("done");
          const intakeProgress = find<HTMLElement>("#intakeProgress", windowElement);
          const intakeCount = find<HTMLElement>("#intakeCount", windowElement);
          if (intakeProgress) intakeProgress.style.width = "33%";
          if (intakeCount) intakeCount.textContent = "1 / 3 answered";
          const secondQuestion = find<HTMLElement>('[data-q="1"]', windowElement);
          secondQuestion?.classList.add("active");
          moveCursor(find<HTMLElement>('[data-type="b"]', windowElement), 1.35, { hot: false });
          typeInto('[data-type="b"]', "Rohan", 70, () => {
            secondQuestion?.classList.remove("active");
            secondQuestion?.classList.add("done");
            if (intakeProgress) intakeProgress.style.width = "66%";
            if (intakeCount) intakeCount.textContent = "2 / 3 answered";
            const thirdQuestion = find<HTMLElement>('[data-q="2"]', windowElement);
            thirdQuestion?.classList.add("done");
            if (intakeProgress) intakeProgress.style.width = "100%";
            if (intakeCount) intakeCount.textContent = "3 / 3 answered";
            moveCursor(find<HTMLElement>('[data-chip="term"]', windowElement) ?? thirdQuestion ?? null, 1.4);
            later(() => { moveCursor(generateButton ?? null, 1.5); hoverOn(generateButton ?? null); }, 450);
            later(() => press(generateButton ?? null), 1050);
          });
        });
      }, 350);
    }, 1700);
    later(() => {
      if (thisRun !== generation) return;
      generate(() => {
        if (thisRun !== generation) return;
        syncSketch();
        showView(3);
        later(() => {
          const summary = find<HTMLElement>("#risk1 summary", windowElement);
          if (summary) {
            moveCursor(summary, 1.3, { hot: false });
            hoverOn(summary);
          }
        }, 600);
        later(() => {
          const summary = find<HTMLElement>("#risk1 summary", windowElement);
          if (summary) {
            press(summary);
            find<HTMLDetailsElement>("#risk1", windowElement)?.setAttribute("open", "");
          }
        }, 1250);
        later(() => { moveCursor(downloadButton ?? null, 1.5); hoverOn(downloadButton ?? null); }, 2000);
        later(() => press(downloadButton ?? null), 2600);
        later(() => downloadMenu?.classList.add("open"), 2900);
        later(() => {
          const firstDownload = find<HTMLElement>("#demoDlMenu button", windowElement);
          if (firstDownload) {
            moveCursor(firstDownload, 1.5);
            hoverOn(firstDownload);
          }
        }, 3400);
        later(() => press(find<HTMLElement>("#demoDlMenu button", windowElement)), 4000);
        later(() => {
          downloadMenu?.classList.remove("open");
          if (downloadToast) {
            downloadToast.textContent = "✓ PDF downloaded";
            downloadToast.classList.add("show");
          }
        }, 4350);
      }, true);
    }, 4900);
    later(() => { if (thisRun === generation) run(); }, totalDuration);
  }

  function refreshIntake() {
    const complete = all<HTMLElement>(".q.done", windowElement).length;
    const intakeProgress = find<HTMLElement>("#intakeProgress", windowElement);
    const intakeCount = find<HTMLElement>("#intakeCount", windowElement);
    if (intakeProgress) intakeProgress.style.width = `${(complete / 3) * 100}%`;
    if (intakeCount) intakeCount.textContent = `${complete} / 3 answered`;
  }

  function setPauseIcon(playing: boolean) {
    const holder = find<HTMLElement>("#demoPauseIcon", windowElement);
    if (!holder) return;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "15");
    svg.setAttribute("height", "15");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    if (playing) {
      const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
      path.setAttribute("d", "M8 5.14v13.72c0 .8.87 1.3 1.56.88l10.5-6.86a1.02 1.02 0 0 0 0-1.76L9.56 4.26A1.02 1.02 0 0 0 8 5.14Z");
      svg.append(path);
    } else {
      [5, 14].forEach((x) => {
        const rect = document.createElementNS("http://www.w3.org/2000/svg", "rect");
        rect.setAttribute("x", String(x));
        rect.setAttribute("y", "4");
        rect.setAttribute("width", "5");
        rect.setAttribute("height", "16");
        rect.setAttribute("rx", "1.6");
        svg.append(rect);
      });
    }
    holder.replaceChildren(svg);
  }

  function setPauseUi() {
    if (!pauseButton) return;
    pauseButton.classList.toggle("is-paused", paused);
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.setAttribute("aria-label", paused ? "Play the demo" : "Pause the demo");
    const label = find<HTMLElement>("#demoPauseLabel", windowElement);
    if (label) label.textContent = paused ? "Play" : "Pause";
    setPauseIcon(paused);
  }

  pauseButton?.addEventListener("click", () => {
    paused = !paused;
    setPauseUi();
    windowElement.classList.toggle("interactive", paused);
    if (paused) {
      cameraReset();
      toast("Demo paused", " — now you can try it: fill the boxes, tap Generate, open the risks.");
    } else if (touched) run();
    else toast("Demo playing");
  });
  find<HTMLButtonElement>("#demoReplay", windowElement)?.addEventListener("click", () => {
    paused = false;
    setPauseUi();
    windowElement.classList.remove("interactive");
    run();
  });
  fillButton?.addEventListener("click", () => {
    if (!paused) return;
    touched = true;
    showView(1);
    find<HTMLInputElement>('[data-type="a"]', windowElement)?.focus();
  });
  generateButton?.addEventListener("click", () => {
    if (!paused) return;
    touched = true;
    userGenerate();
  });
  backButton?.addEventListener("click", () => {
    if (!paused) return;
    touched = true;
    generation += 1;
    clearAll();
    downloadMenu?.classList.remove("open");
    showView(({ 1: 0, 2: 1, 3: 1 } as Record<number, number>)[currentView] ?? 0);
  });
  find<HTMLButtonElement>(".xbtn", windowElement)?.addEventListener("click", () => {
    if (!paused) return;
    touched = true;
    generation += 1;
    clearAll();
    showView(0);
  });
  all<HTMLElement>(".chips span", windowElement).forEach((chip) => chip.addEventListener("click", () => {
    if (!paused) return;
    touched = true;
    chip.classList.toggle("sel");
    find<HTMLElement>('[data-q="2"]', windowElement)?.classList.toggle("done", Boolean(find(".chips span.sel", windowElement)));
    refreshIntake();
  }));
  all<HTMLInputElement>("[data-type]", windowElement).forEach((input) => input.addEventListener("input", () => {
    if (!paused) return;
    touched = true;
    input.closest<HTMLElement>(".q")?.classList.toggle("done", Boolean(input.value.trim()));
    refreshIntake();
  }));
  all<HTMLElement>(".risk-item summary", windowElement).forEach((summary) => summary.addEventListener("click", () => { touched = true; }));
  downloadButton?.addEventListener("click", () => {
    touched = true;
    downloadMenu?.classList.toggle("open");
  });
  all<HTMLButtonElement>("#demoDlMenu button", windowElement).forEach((button) => button.addEventListener("click", () => {
    touched = true;
    downloadMenu?.classList.remove("open");
    if (downloadToast) {
      downloadToast.textContent = `✓ ${button.getAttribute("data-dl") ?? "File"} downloaded`;
      downloadToast.classList.add("show");
      schedule.after(() => downloadToast.classList.remove("show"), 2600);
    }
  }));

  if (typeof IntersectionObserver !== "undefined") {
    observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting || started) return;
        started = true;
        if (reduced) {
          paused = true;
          setPauseUi();
          windowElement.classList.add("interactive");
          pushNotice(0);
          pushNotice(1);
          pushNotice(2);
          showView(3);
          find<HTMLDetailsElement>("#risk1", windowElement)?.setAttribute("open", "");
          downloadMenu?.classList.add("open");
          if (progress) progress.style.width = "100%";
        } else run();
        observer?.disconnect();
      });
    }, { threshold: 0.25 });
    observer.observe(windowElement);
  }

  return () => {
    generation += 1;
    clearAll();
    observer?.disconnect();
    hotElement?.classList.remove("cursor-hot");
    cursor?.classList.remove("show", "click");
  };
}

export function NitisaraLanding(props: LandingProps) {
  const root = useRef<HTMLDivElement>(null);
  const showIntake = props.purpose === "draft" && props.riskReviewAvailable;
  const [intakeOpen, setIntakeOpen] = useState(showIntake);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    return installInteractions(element, props.draftTemplateId);
  }, [props.brand, props.draftTemplateId]);

  return (
    <div className="nitisaraLanding" ref={root} data-booting="true">
      <NitisaraMarkup
        brand={props.brand}
        purpose={props.purpose}
        intent={props.intent}
        authFailed={props.authFailed}
        pricingAvailable={props.pricingAvailable}
        showSignoffNotice={props.purpose === "draft" && props.isProduction && !props.riskReviewAvailable}
        monthlyAmount={props.monthlyAmount}
        annualAmount={props.annualAmount}
        annualMonthlyAmount={props.annualMonthlyAmount}
      />
      {showIntake ? <SlaIntakeDialog open={intakeOpen} onClose={() => setIntakeOpen(false)} onSubmit={async (submission: SlaIntakeSubmission) => {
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
    </div>
  );
}
