import type { ContractTemplate } from "@/lib/contracts/types";
import styles from "./templates-view.module.css";

export function ContractThumbnail({ template, title }: {
  template: Pick<ContractTemplate, "cat" | "color">;
  title: string;
}) {
  return (
    <div className={styles.document}>
      <span className={styles.documentCategory} style={{ color: template.color }}>{template.cat}</span>
      <strong>{title}</strong>
      <div className={styles.documentLines}><span /><span /><span /><span /><span /><span /></div>
      <div className={styles.signature}><i>Signature</i><span style={{ color: template.color }}>§</span></div>
    </div>
  );
}
