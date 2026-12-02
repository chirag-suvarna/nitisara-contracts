"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent } from "react";

import { publicSocialLinks } from "@/lib/seo/social-links";

import { openPolicyEvent, PolicyModal, type PolicyKey } from "../seo/nitisara-policy-modal";
import styles from "./workspace-story.module.css";

const policyLinks: readonly { key: PolicyKey; label: string }[] = [
  { key: "terms", label: "Terms of Service" },
  { key: "privacy", label: "Privacy Policy" },
  { key: "cookies", label: "Cookie Policy" },
  { key: "refunds", label: "Refunds & Cancellation" },
  { key: "disclaimer", label: "Disclaimer" },
];

export function WorkspaceFooter({
  brand,
  monthlyPrice,
  annualPrice,
  onStartDrafting,
}: {
  brand: string;
  monthlyPrice: string;
  annualPrice: string;
  onStartDrafting: () => void;
}) {
  const socials = publicSocialLinks();
  const currentYear = new Date().getFullYear();
  const panelRef = useRef<HTMLDivElement>(null);
  const [revealed, setRevealed] = useState(false);

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    if (typeof IntersectionObserver === "undefined") {
      setRevealed(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setRevealed(true);
      observer.disconnect();
    }, { rootMargin: "0px 0px -8% 0px" });
    observer.observe(panel);
    const fallback = window.setTimeout(() => setRevealed(true), 3000);
    return () => {
      observer.disconnect();
      window.clearTimeout(fallback);
    };
  }, []);

  function openPolicy(key: PolicyKey, event: MouseEvent<HTMLButtonElement>) {
    window.dispatchEvent(new CustomEvent(openPolicyEvent, { detail: { key, trigger: event.currentTarget } }));
  }

  return (
    <>
      <footer className={styles.footer} aria-label={`${brand} footer`}>
        <span className={styles.footerGlow} aria-hidden="true" />
        <div className={styles.footerWrap}>
          <div className={styles.panel} data-revealed={revealed ? "true" : "false"} ref={panelRef}>
            <div className={`${styles.footerGrid}${socials.length === 0 ? ` ${styles.noSocials}` : ""}`}>
              <div className={styles.intro}>
                <a className={styles.wordmark} href="#workspace" aria-label={`${brand} — back to templates`}>
                  <span aria-hidden="true">{Array.from(brand.toUpperCase()).map((letter, index) => <span key={`${letter}-${index}`}>{letter}</span>)}</span>
                </a>
                <p className={styles.tagline}>A clearer agreement, built from your deal.</p>
                <p className={styles.summary}>Pick a template, describe the deal in your own words, see the risks in plain words, and download a clean draft.</p>
                <button className={styles.start} type="button" onClick={onStartDrafting}>
                  Start drafting
                  <span className={styles.arrow} aria-hidden="true">
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M6 18 18 6M9 6h9v9" /></svg>
                  </span>
                </button>
              </div>

              <nav className={styles.column} aria-label="Explore">
                <h3>Explore</h3>
                <ul>
                  <li><a href="#workspace">Templates</a></li>
                  <li><a href="#how">How it works</a></li>
                </ul>
              </nav>

              {socials.length > 0 ? (
                <nav className={styles.column} aria-label={`Follow ${brand}`}>
                  <h3>Follow {brand}</h3>
                  <ul className={styles.socialList}>
                    {socials.map(({ platform, href }) => (
                      <li key={platform}>
                        <a className={styles.socialLink} href={href} target="_blank" rel="noopener noreferrer">
                          <span className={styles.socialIcon} aria-hidden="true">{platform === "X" ? "𝕏" : platform.slice(0, 1)}</span>
                          {platform}
                        </a>
                      </li>
                    ))}
                  </ul>
                </nav>
              ) : null}

              <div className={styles.column}>
                <h3>Terms &amp; policies</h3>
                <ul>
                  {policyLinks.map(({ key, label }) => (
                    <li key={key}><button type="button" onClick={(event) => openPolicy(key, event)}>{label}</button></li>
                  ))}
                </ul>
              </div>
            </div>

            <div className={styles.giantWordmark} aria-hidden="true">
              <div className={styles.giantInner} style={{ "--giant-size": `min(15vw, ${118 / Math.max(brand.length, 1)}vw, 198px)` } as CSSProperties}>
                {Array.from(brand.toUpperCase()).map((letter, index) => <span key={`${letter}-${index}`}>{letter}</span>)}
              </div>
            </div>

            <div className={styles.bottom}>
              <p className={styles.copyright}>
                {brand} © {currentYear}<span aria-hidden="true">·</span>
                <button type="button" onClick={(event) => openPolicy("privacy", event)}>Privacy Policy</button>
                <span aria-hidden="true">·</span>
                <button type="button" onClick={(event) => openPolicy("terms", event)}>Terms of Service</button>
              </p>
              <p className={styles.disclaimer}>Starting draft only — not legal advice. Have an advocate review before signing.</p>
            </div>
          </div>
        </div>
      </footer>
      <div className={`nitisaraLanding ${styles.policyScope}`}>
        <PolicyModal brand={brand} monthlyPrice={monthlyPrice} annualPrice={annualPrice} />
      </div>
    </>
  );
}
