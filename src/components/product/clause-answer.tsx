import { useId } from "react";

import { LIMITS } from "@/lib/contracts/input";
import type { ClauseField } from "@/lib/contracts/types";

import styles from "./clause-answer.module.css";

export function ClauseAnswer({ field, value, onChange, error = "" }: {
  field: ClauseField;
  value: string;
  onChange: (answer: string) => void;
  error?: string;
}) {
  const id = useId();
  const description = error ? `${id}-error` : undefined;
  const label = field.question || field.text;
  const hint = error && <small id={description}>{error}</small>;
  const placeholder = field.placeholder || undefined;
  const control = {
    value,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange(event.target.value),
    "aria-required": field.required || undefined,
    "aria-invalid": Boolean(error) || undefined,
    "aria-describedby": description,
  };

  if (field.type === "radio" || field.type === "yesno") {
    const options = field.type === "yesno" ? ["Yes", "No"] : field.options;
    return (
      <fieldset className={styles.choice} aria-describedby={description} aria-invalid={Boolean(error) || undefined}>
        <legend>{label}{field.required ? " (required)" : ""}</legend>
        <div className={styles.options}>
          {options?.map((option, optionIndex) => (
            <label key={option}>
              <input type="radio" name={id} value={option} checked={value === option} required={field.required && optionIndex === 0} onChange={() => onChange(option)} /> {option}
            </label>
          ))}
          {value && !field.required && <button type="button" className="btn-quiet" onClick={() => onChange("")}>Clear answer</button>}
        </div>
        {hint}
      </fieldset>
    );
  }

  const type = field.type === "date" || field.type === "email" ? field.type : field.type === "phone" ? "tel" : "text";
  return (
    <label className={styles.label}>
      {label}{field.required ? " (required)" : ""}
      {field.type === "dropdown" ? (
        <select {...control}>
          <option value="">Choose one</option>
          {field.options?.map((option) => <option key={option}>{option}</option>)}
        </select>
      ) : field.type === "textarea" ? (
        <textarea {...control} rows={3} placeholder={placeholder} maxLength={LIMITS.name} />
      ) : (
        <input
          {...control}
          type={type}
          inputMode={field.type === "number" || field.type === "amount" ? "decimal" : undefined}
          placeholder={placeholder}
          maxLength={LIMITS.name}
        />
      )}
      {hint}
    </label>
  );
}
