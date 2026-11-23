"use client";

import { useMemo, useRef, useState } from "react";

import { CATEGORIES, type CatalogSort, countLine, filterTemplates, tagLabel } from "@/lib/contracts/catalog";
import type { PublicContract } from "@/lib/contracts/records";
import type { ContractTemplate } from "@/lib/contracts/types";

import { Icon } from "./icons";
import { ContractThumbnail } from "./contract-thumbnail";
import styles from "./templates-view.module.css";

const SORTS: { value: CatalogSort; label: string }[] = [
  { value: "popular", label: "Most popular" },
  { value: "az", label: "Name · A to Z" },
  { value: "za", label: "Name · Z to A" },
  { value: "quick", label: "Quickest to fill" },
  { value: "pages-asc", label: "Fewest pages" },
  { value: "pages-desc", label: "Most pages" },
  { value: "newest", label: "Newest first" },
];

const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function TemplatesView({
  templates,
  plain,
  onPlain,
  onOpen, onPreview, contracts,
  contractStat,
  riskReviewAvailable,
}: {
  templates: readonly ContractTemplate[];
  plain: boolean;
  onPlain: (value: boolean) => void;
  onOpen: (template: ContractTemplate) => void;
  onPreview: (template: ContractTemplate) => void;
  contracts: readonly PublicContract[];
  contractStat: string;
  riskReviewAvailable: boolean;
}) {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<string>("All");
  const [sort, setSort] = useState<CatalogSort>("popular");
  const counts = useMemo(() => {
    const uses = new Map<string, number>();
    for (const contract of contracts) uses.set(contract.templateId, (uses.get(contract.templateId) ?? 0) + 1);
    return uses;
  }, [contracts]);
  const limited = Number(contractStat) > contracts.length;
  const searchInput = useRef<HTMLInputElement>(null);
  const shown = useMemo(
    () => filterTemplates(templates, { cat, q: query, sort }),
    [templates, cat, query, sort],
  );
  const availableCategories = CATEGORIES.filter((category) => category === "All" || templates.some((item) => item.cat === category));

  return (
    <section aria-labelledby="templates-heading" className={styles.catalogue}>
      <header className={styles.hero}>
        <div>
          <p className={styles.kicker}>
            <span><Icon name="bolt" /></span>
            Service agreements, made clearer
          </p>
          <h1 id="templates-heading">{riskReviewAvailable ? <>Describe the deal.<br />See the agreement take shape.</> : "Explore the service agreement."}</h1>
          <p className={styles.lede}>
            {riskReviewAvailable
              ? "Start with the service level agreement. Set out the work and commercial terms in one paragraph, confirm your terms, and see a preliminary risk review."
              : "Preview the supplied service level agreement. The paragraph risk review is waiting for legal sign-off; drafting and delivery are not active."}
          </p>
          <ul className={styles.stats}>
            <li><strong>{templates.length}</strong><span>{templates.length === 1 ? "Agreement" : "Agreements"}</span></li>
            <li><strong>{availableCategories.length - 1}</strong><span>{availableCategories.length === 2 ? "Category" : "Categories"}</span></li>
            <li><strong>{contractStat}</strong><span>Contracts generated</span></li>
          </ul>
        </div>
        <div className={styles.heroSide}>
          <WeeklyChart contracts={contracts} limited={limited} />
          <div className={styles.preference}>
            <div>
              <label htmlFor="plain-toggle">Plain-language mode</label>
              <span id="plain-description">
                Readable text and risk explanations
              </span>
            </div>
            <button
              type="button"
              role="switch"
              id="plain-toggle"
              aria-checked={plain}
              aria-describedby="plain-description"
              className={styles.switch}
              onClick={() => onPlain(!plain)}
            />
          </div>
        </div>
      </header>

      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Icon name="search" />
          <input
            ref={searchInput}
            id="template-search"
            name="query"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search contract templates"
            placeholder="Search agreements — try “service levels”…"
            type="search"
          />
        </label>
        <label className={styles.sort}>
          <span aria-hidden="true">Sort</span>
          <select id="template-sort" name="sort" value={sort} aria-label="Sort templates" onChange={(event) => setSort(event.target.value as CatalogSort)}>
            {SORTS.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
      </div>

      <div className={styles.chips} role="group" aria-label="Filter by category">
        {availableCategories.map((item) => (
          <button key={item} type="button" aria-pressed={cat === item} onClick={() => setCat(item)}>
            {item}
          </button>
        ))}
      </div>
      <p className={styles.count} role="status">{countLine(shown.length, templates.length, cat, query)}</p>
      {shown.length === 0 ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon}><Icon name="search" /></span>
          <h2>No contracts match that search</h2>
          <p>Try a shorter word or clear the filters to see the available agreement.</p>
          <button
            type="button"
            className={styles.reset}
            onClick={() => {
              setQuery("");
              setCat("All");
              searchInput.current?.focus();
            }}
          >
            Show all contracts
          </button>
        </div>
      ) : (
        <div className={styles.grid}>
          {shown.map((template) => <TemplateCard key={template.id} template={template} onOpen={onOpen} onPreview={onPreview} riskReviewAvailable={riskReviewAvailable} count={counts.get(template.id) ?? 0} limited={limited} />)}
        </div>
      )}
    </section>
  );
}

function WeeklyChart({ contracts, limited }: { contracts: readonly PublicContract[]; limited: boolean }) {
  const start = new Date();
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  const days = DAYS.map(() => 0);
  const names = new Map<string, number>();
  for (const item of contracts) {
    const date = new Date(item.createdAt);
    if (!(date >= start && date < end)) continue;
    days[(date.getDay() + 6) % 7]++;
    names.set(item.templateName, (names.get(item.templateName) ?? 0) + 1);
  }
  const max = Math.max(1, ...days);
  const points = days.map((value, i) => `${i * 50},${68 - 60 * value / max}`).join(" ");
  const leaders = Array.from(names).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([name]) => name);
  return <>
    <div className={styles.chartHead}><h2 className={styles.chartHeading}>Most generated this week</h2>
      <span>{leaders.join(" · ") || "No activity yet"}</span></div>
    <svg className={styles.chart} viewBox="0 0 300 74" preserveAspectRatio="none" role="img"
      aria-label={days.map((count, index) => `${DAYS[index]}: ${count}`).join(", ")}>
      <defs><linearGradient id="week-fill" x2="0" y2="1"><stop stopColor="var(--accent)" stopOpacity=".28" />
        <stop offset="1" stopColor="var(--accent)" stopOpacity="0" /></linearGradient></defs>
      <polygon points={`0,74 ${points} 300,74`} fill="url(#week-fill)" />
      <polyline points={points} fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeLinejoin="round" />
    </svg>
    <div className={styles.days} aria-hidden="true">{DAYS.map((day) => <span key={day}>{day}</span>)}</div>
    {limited && <small>Counts use the latest {contracts.length} contracts.</small>}
  </>;
}

function TemplateCard({
  template,
  onOpen, onPreview, riskReviewAvailable, count, limited,
}: {
  template: ContractTemplate;
  onPreview: (template: ContractTemplate) => void;
  riskReviewAvailable: boolean;
  count: number;
  limited: boolean;
  onOpen: (template: ContractTemplate) => void;
}) {
  const tag = tagLabel(template.tag);

  return (
    <article className={styles.card}>
      <button
        type="button"
        className={styles.preview}
        style={{ backgroundColor: template.bg }}
        aria-label={template.id === "service-level-agreement" ? `Fill in details for ${template.name}` : `Preview ${template.name}`}
        onClick={() => template.id === "service-level-agreement" ? onOpen(template) : onPreview(template)}
      >
        <ContractThumbnail template={template} title={template.name} />
      </button>
      <div className={styles.cardBody}>
        <div className={styles.tags}>
          {tag ? <span data-tag={template.tag}>{tag}</span> : null}
          <span>{template.cat}</span>
        </div>
        <h2>{template.name}</h2>
        <p className={styles.description}>{template.desc || "Start with a general agreement and add your own terms."}</p>
        <div className={styles.details}>
          {template.pages > 0 ? <span><Icon name="templates" />{template.pages} pages</span> : null}
          <span><Icon name="clock" />~{template.mins} min to fill</span>
          <span><Icon name="users" />{count}{limited ? "+" : ""} generated</span>
        </div>
        <button
          type="button"
          className={styles.generate}
          aria-label={template.id === "service-level-agreement"
            ? riskReviewAvailable ? `Fill in details for ${template.name}` : `Risk review awaiting sign-off for ${template.name}`
            : riskReviewAvailable ? `Generate contract for ${template.name}` : `Preview agreement for ${template.name}`}
          onClick={() => template.id === "service-level-agreement"
            ? onOpen(template)
            : riskReviewAvailable ? onOpen(template) : onPreview(template)}
        >
          {template.id === "service-level-agreement"
            ? riskReviewAvailable ? "Fill in details" : "Review awaiting sign-off"
            : riskReviewAvailable ? "Start agreement" : "Preview agreement"}
        </button>
      </div>
    </article>
  );
}
