type SectionSkeletonKind = "contracts" | "pricing" | "faq" | "footer";

function Lines({ widths, className = "" }: { widths: string[]; className?: string }) {
  return (
    <span className={`nitisara-skeleton-lines ${className}`.trim()}>
      {widths.map((width, index) => <i key={`${width}-${index}`} style={{ width }} />)}
    </span>
  );
}

function ContractSkeleton() {
  return (
    <>
      <div className="nitisara-skeleton-contract-head">
        <Lines className="nitisara-skeleton-display" widths={["94%", "62%"]} />
        <Lines className="nitisara-skeleton-copy" widths={["100%", "92%", "68%"]} />
      </div>
      <div className="nitisara-skeleton-contract-grid">
        <div className="nitisara-skeleton-library">
          <Lines className="nitisara-skeleton-kicker" widths={["42%"]} />
          <div className="nitisara-skeleton-template">
            <i className="nitisara-skeleton-mark" />
            <Lines className="nitisara-skeleton-template-copy" widths={["64%", "88%"]} />
          </div>
          <div className="nitisara-skeleton-template nitisara-skeleton-template-small">
            <i className="nitisara-skeleton-mark" />
            <Lines className="nitisara-skeleton-template-copy" widths={["72%", "56%"]} />
          </div>
          <Lines className="nitisara-skeleton-library-foot" widths={["56%"]} />
        </div>
        <div className="nitisara-skeleton-preview">
          <div className="nitisara-skeleton-preview-head">
            <Lines className="nitisara-skeleton-preview-title" widths={["38%", "66%"]} />
            <i className="nitisara-skeleton-chip" />
          </div>
          <div className="nitisara-skeleton-tabs"><i /><i /></div>
          <div className="nitisara-skeleton-document">
            <i className="nitisara-skeleton-document-kicker" />
            <Lines className="nitisara-skeleton-document-title" widths={["74%", "58%"]} />
            <Lines className="nitisara-skeleton-document-copy" widths={["100%", "94%", "82%", "96%", "66%"]} />
            <i className="nitisara-skeleton-document-rule" />
            <Lines className="nitisara-skeleton-document-copy" widths={["94%", "87%", "72%"]} />
          </div>
        </div>
      </div>
    </>
  );
}

function PricingSkeleton({ showPlans }: { showPlans: boolean }) {
  return (
    <>
      <div className="nitisara-skeleton-pricing-head">
        <Lines className="nitisara-skeleton-display" widths={["78%"]} />
        <Lines className="nitisara-skeleton-copy" widths={["42%"]} />
      </div>
      {showPlans ? (
        <div className="nitisara-skeleton-plans">
          {["free", "monthly", "yearly"].map((plan) => (
            <div className={`nitisara-skeleton-plan nitisara-skeleton-plan-${plan}`} key={plan}>
              <Lines className="nitisara-skeleton-plan-brand" widths={["68%"]} />
              <Lines className="nitisara-skeleton-plan-tagline" widths={["94%", "72%"]} />
              <Lines className="nitisara-skeleton-price" widths={["56%"]} />
              <i className="nitisara-skeleton-divider" />
              <div className="nitisara-skeleton-features">
                {["one", "two", "three", "four"].map((feature, index) => (
                  <div className="nitisara-skeleton-feature" key={feature}>
                    <i />
                    <Lines className="nitisara-skeleton-copy" widths={index % 2 ? ["72%"] : ["92%"]} />
                  </div>
                ))}
              </div>
              <i className="nitisara-skeleton-button" />
            </div>
          ))}
        </div>
      ) : (
        <Lines className="nitisara-skeleton-unavailable" widths={["66%", "48%"]} />
      )}
      {showPlans ? <Lines className="nitisara-skeleton-pricing-foot" widths={["54%"]} /> : null}
    </>
  );
}

function FaqSkeleton() {
  return (
    <div className="nitisara-skeleton-faq-grid">
      <div className="nitisara-skeleton-faq-side">
        <i className="nitisara-skeleton-faq-eyebrow" />
        <Lines className="nitisara-skeleton-faq-title" widths={["84%", "66%"]} />
        <Lines className="nitisara-skeleton-faq-copy" widths={["100%", "91%", "72%"]} />
        <div className="nitisara-skeleton-faq-index">
          {["one", "two", "three", "four"].map((row) => <i key={row} />)}
        </div>
      </div>
      <div className="nitisara-skeleton-faq-panel">
        {["one", "two", "three", "four", "five", "six", "seven", "eight"].map((row, index) => (
          <div className="nitisara-skeleton-faq-row" key={row}>
            <i className="nitisara-skeleton-faq-number" />
            <Lines className="nitisara-skeleton-faq-question" widths={[index % 3 === 0 ? "88%" : index % 3 === 1 ? "76%" : "94%"]} />
            <i className="nitisara-skeleton-faq-toggle" />
          </div>
        ))}
      </div>
    </div>
  );
}

function FooterSkeleton({ showSocials }: { showSocials: boolean }) {
  return (
    <div className="nitisara-skeleton-footer-panel">
      <div className={`nitisara-skeleton-footer-grid${showSocials ? "" : " nitisara-skeleton-footer-grid-no-socials"}`}>
        <div className="nitisara-skeleton-footer-intro">
          <i className="nitisara-skeleton-wordmark" />
          <Lines className="nitisara-skeleton-footer-tag" widths={["96%", "70%"]} />
          <Lines className="nitisara-skeleton-footer-copy" widths={["100%", "88%", "76%"]} />
          <i className="nitisara-skeleton-button" />
        </div>
        {["explore", ...(showSocials ? ["follow"] : []), "policies"].map((column) => (
          <div className="nitisara-skeleton-footer-column" key={column}>
            <i className="nitisara-skeleton-footer-heading" />
            {["one", "two", "three", "four", "five"].map((row, index) => (
              <i className="nitisara-skeleton-footer-link" key={row} style={{ width: `${54 + (index % 3) * 12}%` }} />
            ))}
          </div>
        ))}
      </div>
      <i className="nitisara-skeleton-giant-word" />
    </div>
  );
}

export function NitisaraSectionSkeleton({
  kind,
  pricingAvailable = true,
  showSocials = false,
}: {
  kind: SectionSkeletonKind;
  pricingAvailable?: boolean;
  showSocials?: boolean;
}) {
  return (
    <div className={`nitisara-scroll-skeleton nitisara-scroll-skeleton-${kind}`} aria-hidden="true">
      <div className="nitisara-scroll-skeleton-wrap">
        {kind === "contracts" ? <ContractSkeleton /> : null}
        {kind === "pricing" ? <PricingSkeleton showPlans={pricingAvailable} /> : null}
        {kind === "faq" ? <FaqSkeleton /> : null}
        {kind === "footer" ? <FooterSkeleton showSocials={showSocials} /> : null}
      </div>
    </div>
  );
}
