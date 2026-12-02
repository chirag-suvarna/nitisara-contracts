import styles from "./workspace-skeletons.module.css";

export function TemplatesLoadingSkeleton() {
  return (
    <section className={styles.templates} role="status" aria-label="Loading contract templates" aria-busy="true">
      <div className={styles.toolbar}><span className={`${styles.shimmer} ${styles.search}`} /><span className={`${styles.shimmer} ${styles.sort}`} /></div>
      <div className={styles.filters} aria-hidden="true">{Array.from({ length: 5 }, (_, index) => <i className={styles.shimmer} key={index} />)}</div>
      <div className={styles.templateGrid} aria-hidden="true">{Array.from({ length: 6 }, (_, index) => <TemplateCardSkeleton key={index} />)}</div>
    </section>
  );
}

export function DoneLoadingSkeleton() {
  return (
    <section className={styles.done} role="status" aria-label="Loading saved contracts" aria-busy="true">
      <div className={styles.toolbar}><span className={`${styles.shimmer} ${styles.search}`} /><span className={`${styles.shimmer} ${styles.sort}`} /></div>
      <div className={styles.stats} aria-hidden="true">{Array.from({ length: 3 }, (_, index) => <div className={styles.stat} key={index}><i className={styles.shimmer} /><span><i className={styles.shimmer} /><b className={styles.shimmer} /></span></div>)}</div>
      <div className={styles.doneGrid} aria-hidden="true">{Array.from({ length: 3 }, (_, index) => <TemplateCardSkeleton key={index} />)}</div>
    </section>
  );
}

export function ReviewLoadingSkeleton() {
  return (
    <section className={styles.review} role="status" aria-label="Loading submissions and review document" aria-busy="true">
      <div className={styles.inbox} aria-hidden="true">
        <div className={styles.inboxTitle}><i className={styles.shimmer} /><b className={styles.shimmer} /></div>
        <i className={`${styles.shimmer} ${styles.search}`} />
        <i className={`${styles.shimmer} ${styles.sort}`} />
        <div className={styles.filters}>{Array.from({ length: 3 }, (_, index) => <i className={styles.shimmer} key={index} />)}</div>
        <div className={styles.rows}>{Array.from({ length: 3 }, (_, index) => <div className={styles.row} key={index}><i className={styles.shimmer} /><span><b className={styles.shimmer} /><i className={styles.shimmer} /></span><i className={styles.shimmer} /></div>)}</div>
      </div>
      <EditorLoadingSkeleton />
    </section>
  );
}

export function EditorLoadingSkeleton({ label }: { label?: string } = {}) {
  return (
    <div className={styles.document} role={label ? "status" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
      <div className={styles.documentHead}><i className={styles.shimmer} /><b className={styles.shimmer} /></div>
      <div className={styles.steps}>{Array.from({ length: 3 }, (_, index) => <i className={styles.shimmer} key={index} />)}</div>
      <div className={styles.paper}>
        <div className={styles.docToolbar}>{Array.from({ length: 12 }, (_, index) => <i className={styles.shimmer} key={index} />)}</div>
        <div className={styles.docLines}>{Array.from({ length: 8 }, (_, index) => <i className={styles.shimmer} key={index} />)}</div>
      </div>
    </div>
  );
}

export function WorkspaceHowLoadingSkeleton() {
  return (
    <section className={styles.story} id="how" role="status" aria-label="Loading how it works" aria-busy="true">
      <div className={styles.storyWrap} aria-hidden="true">
        <div className={styles.storyHead}>
          <i className={`${styles.shimmer} ${styles.storyTitle}`} />
          <i className={`${styles.shimmer} ${styles.storyCopy}`} />
          <i className={`${styles.shimmer} ${styles.storyCopyShort}`} />
        </div>
        <div className={styles.storySteps}>
          {Array.from({ length: 4 }, (_, index) => (
            <div className={styles.storyStep} key={index}>
              <i className={`${styles.shimmer} ${styles.storyNumber}`} />
              <span className={styles.storyLines}>
                <i className={`${styles.shimmer} ${styles.storyLineTitle}`} />
                <i className={`${styles.shimmer} ${styles.storyLine}`} />
                <i className={`${styles.shimmer} ${styles.storyLineShort}`} />
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function WorkspaceFooterLoadingSkeleton() {
  return (
    <div className={styles.footerStory} role="status" aria-label="Loading workspace footer" aria-busy="true">
      <div className={styles.footerStoryWrap} aria-hidden="true">
        <div className={styles.footerStoryPanel}>
          <div className={styles.footerStoryGrid}>
            <div className={styles.footerStoryIntro}>
              <i className={`${styles.shimmer} ${styles.footerStoryBrand}`} />
              <i className={`${styles.shimmer} ${styles.footerStoryTagline}`} />
              <i className={`${styles.shimmer} ${styles.footerStoryTaglineShort}`} />
              <i className={`${styles.shimmer} ${styles.footerStorySummary}`} />
              <i className={`${styles.shimmer} ${styles.footerStorySummaryShort}`} />
              <i className={`${styles.shimmer} ${styles.footerStoryButton}`} />
            </div>
            {Array.from({ length: 2 }, (_, column) => (
              <div className={styles.footerStoryColumn} key={column}>
                <i className={`${styles.shimmer} ${styles.footerStoryHeading}`} />
                {Array.from({ length: column === 0 ? 2 : 5 }, (_, row) => (
                  <i className={`${styles.shimmer} ${styles.footerStoryLink}`} key={row} />
                ))}
              </div>
            ))}
          </div>
          <i className={`${styles.shimmer} ${styles.footerStoryWordmark}`} />
          <div className={styles.footerStoryBottom}>
            <i className={`${styles.shimmer} ${styles.footerStoryLegal}`} />
            <i className={`${styles.shimmer} ${styles.footerStoryDisclaimer}`} />
          </div>
        </div>
      </div>
    </div>
  );
}

function TemplateCardSkeleton() {
  return (
    <div className={styles.card} aria-hidden="true">
      <div className={`${styles.shimmer} ${styles.cardPreview}`} />
      <div className={styles.cardBody}>
        <i className={`${styles.shimmer} ${styles.pill}`} />
        <i className={`${styles.shimmer} ${styles.cardTitle}`} />
        <i className={`${styles.shimmer} ${styles.cardLine}`} />
        <i className={`${styles.shimmer} ${styles.cardLineShort}`} />
        <i className={`${styles.shimmer} ${styles.cardButton}`} />
      </div>
    </div>
  );
}
