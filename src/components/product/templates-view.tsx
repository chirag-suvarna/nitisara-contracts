"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { CATEGORIES, type CatalogSort, filterTemplates, formatUses, tagLabel } from "@/lib/contracts/catalog";
import type { ContractTemplate } from "@/lib/contracts/types";

import { Icon } from "./icons";
import { ContractThumbnail } from "./contract-thumbnail";
import styles from "./templates-view.module.css";
import skeletons from "./workspace-skeletons.module.css";

const FIRST_BATCH = 6;
const NEXT_BATCH = 3;

const SORTS: { value: CatalogSort; label: string }[] = [
  { value: "recommended", label: "Recommended" },
  { value: "newest", label: "Newest first" },
  { value: "quick", label: "Quickest to fill" },
  { value: "popular", label: "Most generated" },
  { value: "az", label: "Name · A to Z" },
  { value: "za", label: "Name · Z to A" },
];

export function TemplatesView({
  templates,
  onOpen,
  onPreview,
  riskReviewAvailable,
  signedIn,
  loading = false,
  hasNextPage = false,
  loadingRemoteMore = false,
  onLoadMore,
  active = true,
}: {
  templates: readonly ContractTemplate[];
  onOpen: (template: ContractTemplate) => void;
  onPreview: (template: ContractTemplate) => void;
  riskReviewAvailable: boolean;
  signedIn: boolean;
  loading?: boolean;
  hasNextPage?: boolean;
  loadingRemoteMore?: boolean;
  onLoadMore?: () => void;
  active?: boolean;
}) {
  const [query, setQuery] = useState("");
  const [settledQuery, setSettledQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [sort, setSort] = useState<CatalogSort>("recommended");
  const [firstBatchLoading, setFirstBatchLoading] = useState(true);
  const [visibleCount, setVisibleCount] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const sentinel = useRef<HTMLDivElement>(null);
  const loadingMoreRef = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => setSettledQuery(query), 260);
    return () => window.clearTimeout(timeout);
  }, [query]);

  const shown = useMemo(
    () => filterTemplates(templates, { cat, q: settledQuery, sort }),
    [templates, cat, settledQuery, sort],
  );
  const availableCategories = CATEGORIES.filter((category) => category === "All" || templates.some((item) => item.cat === category));
  const categoryCount = (category: string) => category === "All"
    ? templates.length
    : templates.filter((item) => item.cat === category).length;

  useEffect(() => {
    if (!active) return;
    loadingMoreRef.current = false;
    setLoadingMore(false);
    setVisibleCount(0);
    if (!shown.length) {
      setFirstBatchLoading(false);
      return;
    }

    setFirstBatchLoading(true);
    const timeout = window.setTimeout(() => {
      setVisibleCount(Math.min(FIRST_BATCH, shown.length));
      setFirstBatchLoading(false);
    }, reducedMotion ? 0 : 620);
    return () => window.clearTimeout(timeout);
  }, [active, reducedMotion, shown]);

  useEffect(() => {
    const target = sentinel.current;
    if (!active || loading || firstBatchLoading || visibleCount >= shown.length || !target) return;
    if (typeof IntersectionObserver === "undefined") {
      setVisibleCount(shown.length);
      return;
    }

    let timeout = 0;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting) || loadingMoreRef.current) return;
      loadingMoreRef.current = true;
      setLoadingMore(true);
      observer.disconnect();
      timeout = window.setTimeout(() => {
        setVisibleCount((count) => Math.min(count + NEXT_BATCH, shown.length));
        loadingMoreRef.current = false;
        setLoadingMore(false);
        timeout = 0;
      }, reducedMotion ? 60 : 650);
    }, { rootMargin: "420px 0px" });
    observer.observe(target);

    return () => {
      observer.disconnect();
      if (timeout) window.clearTimeout(timeout);
      loadingMoreRef.current = false;
    };
  }, [active, firstBatchLoading, loading, reducedMotion, shown.length, visibleCount]);

  const busy = loading || firstBatchLoading;
  const skeletonCount = shown.length ? Math.min(FIRST_BATCH, shown.length) : FIRST_BATCH;
  const visibleTemplates = shown.slice(0, visibleCount);

  return (
    <section aria-labelledby="templates-heading" className={styles.catalogue} aria-busy={busy}>
      <h1 className={styles.srOnly} id="templates-heading">Contract templates</h1>
      <div className={styles.toolbar} role="search" aria-label="Search contract templates">
        <label className={styles.search}>
          <Icon name="search" />
          <input
            ref={searchInput}
            id="template-search"
            name="query"
            value={query}
            onChange={(event) => setQuery(event.currentTarget.value)}
            aria-label="Search contract templates"
            placeholder="Search templates — try “nda”, “rent”, “fees”…"
            type="search"
          />
          {query && <button type="button" className={styles.searchClear} aria-label="Clear template search"
            onClick={() => { setQuery(""); setSettledQuery(""); searchInput.current?.focus(); }}><Icon name="close" /></button>}
        </label>
        <label className={styles.sort}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3 8 4-4 4 4M7 4v16m14-4-4 4-4-4m4 4V4" />
          </svg>
          <select id="template-sort" name="sort" value={sort} aria-label="Sort templates" onChange={(event) => setSort(event.currentTarget.value as CatalogSort)}>
            {SORTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>

      <div className={styles.chips} role="group" aria-label="Filter by category">
        {availableCategories.map((item) => (
          <button key={item} type="button" aria-pressed={cat === item} onClick={() => setCat(item)}>
            {item}<span className={styles.chipCount}>{categoryCount(item)}</span>
          </button>
        ))}
      </div>

      {busy ? <div className={`${styles.grid} ${styles.skeletonGrid}`} role="status" aria-label="Loading contract templates" aria-busy="true">
        {Array.from({ length: skeletonCount }, (_, index) => <TemplateSkeleton key={index} />)}
      </div> : shown.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}><Icon name="search" /></span>
          <h2>{templates.length ? "Nothing matches that." : "No templates are available yet."}</h2>
          <p>{templates.length ? "Try a shorter word, or clear the search and filters." : "Try again shortly, or contact your administrator."}</p>
          <button type="button" className={styles.reset} onClick={() => {
            setQuery("");
            setSettledQuery("");
            setCat("All");
            searchInput.current?.focus();
          }}>Clear search &amp; filters</button>
          {hasNextPage && onLoadMore ? <button type="button" className={styles.reset} onClick={onLoadMore} disabled={loadingRemoteMore}>
            {loadingRemoteMore ? "Loading uploaded templates…" : "Load more uploaded templates to continue search"}
          </button> : null}
        </div>
      ) : (
        <>
          <div className={styles.grid}>
            {visibleTemplates.map((template, index) => <TemplateCard key={template.id} index={index} template={template}
              onOpen={onOpen} onPreview={onPreview} riskReviewAvailable={riskReviewAvailable} signedIn={signedIn} />)}
            {loadingMore ? Array.from({ length: Math.min(NEXT_BATCH, shown.length - visibleCount) }, (_, index) => <TemplateSkeleton key={`loading-${visibleCount}-${index}`} />) : null}
          </div>
          <div className={styles.sentinel} ref={sentinel} aria-hidden="true" />
          <p className={styles.loadNote} aria-live="polite">
            {loadingMore ? "Loading more templates…" : loadingRemoteMore ? "Loading uploaded templates…" : visibleCount < shown.length ? `Showing ${visibleCount} of ${shown.length} — scroll for more` : hasNextPage ? "Some uploaded templates are not loaded. Search covers loaded uploads; load more to include older templates." : ""}
          </p>
          {hasNextPage && onLoadMore ? <button type="button" className={styles.reset} onClick={onLoadMore} disabled={loadingRemoteMore}>
            {loadingRemoteMore ? "Loading uploaded templates…" : "Load more uploaded templates"}
          </button> : null}
        </>
      )}
    </section>
  );
}

function TemplateSkeleton() {
  return <div className={skeletons.card} aria-hidden="true">
    <div className={`${skeletons.shimmer} ${skeletons.cardPreview}`} />
    <div className={skeletons.cardBody}>
      <i className={`${skeletons.shimmer} ${skeletons.pill}`} />
      <i className={`${skeletons.shimmer} ${skeletons.cardTitle}`} />
      <i className={`${skeletons.shimmer} ${skeletons.cardLine}`} />
      <i className={`${skeletons.shimmer} ${skeletons.cardLineShort}`} />
      <i className={`${skeletons.shimmer} ${skeletons.cardButton}`} />
    </div>
  </div>;
}

function TemplateCard({ template, index, onOpen, onPreview, riskReviewAvailable, signedIn }: {
  template: ContractTemplate;
  index: number;
  onPreview: (template: ContractTemplate) => void;
  riskReviewAvailable: boolean;
  signedIn: boolean;
  onOpen: (template: ContractTemplate) => void;
}) {
  const tag = tagLabel(template.tag);
  const draftLabel = signedIn ? "Fill in details" : "Log in to draft";

  return (
    <article className={styles.card} style={{ animationDelay: `${Math.min(index * 60, 360)}ms` }}>
      <button type="button" className={styles.preview} style={{ backgroundColor: template.bg }}
        aria-label={template.id === "service-level-agreement" ? `Open ${template.name}` : `Preview ${template.name}`}
        onClick={() => template.id === "service-level-agreement" ? onOpen(template) : onPreview(template)}>
        <ContractThumbnail template={template} title={template.name} />
      </button>
      <div className={styles.cardBody}>
        <div className={styles.tags}>{tag ? <span data-tag={template.tag}>{tag}</span> : null}<span>{template.cat}</span></div>
        <h2>{template.name}</h2>
        <p className={styles.description}>{template.desc || "Start with a general agreement and add your own terms."}</p>
        <div className={styles.details}>
          <span><Icon name="clock" />~{template.mins} min to fill</span>
          <span><Icon name="users" />{formatUses(template.uses)} generated</span>
        </div>
        <button type="button" className={styles.generate}
          aria-label={template.id === "service-level-agreement"
            ? riskReviewAvailable ? `${draftLabel} for ${template.name}` : `Review awaiting sign-off for ${template.name}`
            : !signedIn && riskReviewAvailable ? `Log in to draft ${template.name}`
            : riskReviewAvailable ? `Generate contract for ${template.name}` : `Preview agreement for ${template.name}`}
          onClick={() => template.id === "service-level-agreement"
            ? onOpen(template)
            : riskReviewAvailable ? onOpen(template) : onPreview(template)}>
          {template.id === "service-level-agreement"
            ? "Fill in details"
            : !signedIn && riskReviewAvailable ? "Log in to draft"
            : riskReviewAvailable ? "Start agreement" : "Preview agreement"}
        </button>
      </div>
    </article>
  );
}
