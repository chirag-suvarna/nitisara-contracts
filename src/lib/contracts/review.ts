import type { DocumentModel, ReviewState, ReviewStatus, Section } from "./types";

export const EMPTY_DRAFT_ERROR =
  "The document is empty — add the contract wording back before saving.";

export function reviewBadge(status: ReviewStatus): "Awaiting review" | "Reviewed" | "" {
  if (status === "pending") return "Awaiting review";
  if (status === "reviewed") return "Reviewed";
  return "";
}

export function blankReview(): ReviewState {
  return { status: "none", requestedAt: null, reviewedAt: null, draft: [], reviewed: [], note: "" };
}

function copySections(sections: readonly Section[]): Section[] {
  return sections.map((section) => ({ h: section.h, p: section.p }));
}

function hasText(sections: readonly Section[]): boolean {
  for (const section of sections) {
    if (section.h.trim() || section.p.trim()) return true;
  }
  return false;
}

export function ensureDraft(state: ReviewState, fallback: readonly Section[]): ReviewState {
  if (state.draft.length > 0 || state.reviewed.length > 0) return state;
  return { ...state, draft: copySections(fallback) };
}

export function requestReview(state: ReviewState, nowIso: string, fallback: readonly Section[]): ReviewState | null {
  if (state.status && state.status !== "none") return null;
  const withDraft = ensureDraft(state, fallback);
  return { ...withDraft, status: "pending", requestedAt: nowIso };
}

export function saveAdvisorDraft(
  state: ReviewState,
  sections: readonly Section[],
  note: string,
): { ok: true; state: ReviewState } | { ok: false; error: string } {
  if (!hasText(sections)) return { ok: false, error: EMPTY_DRAFT_ERROR };
  return {
    ok: true,
    state: { ...state, draft: copySections(sections), note: note.trim() },
  };
}

export function markReviewed(state: ReviewState, nowIso: string): ReviewState | null {
  if (!hasText(state.draft)) return null;
  return {
    ...state,
    reviewed: copySections(state.draft),
    status: "reviewed",
    reviewedAt: nowIso,
    publishedNote: state.note,
    publishedAt: nowIso,
    publishedDocument: state.draftDocument,
  };
}

export function reopenReview(state: ReviewState): ReviewState {
  const draft = state.reviewed.length > 0 ? copySections(state.reviewed) : copySections(state.draft);
  return { ...state, status: "pending", reviewedAt: null, draft, draftDocument: state.publishedDocument,
    publishedAt: state.publishedAt || state.reviewedAt || undefined,
    publishedNote: state.publishedNote ?? state.note };
}

/** Only published wording and feedback leave the advisor workspace. */
export function ownerReview(state: ReviewState): ReviewState {
  const { draftDocument: _draft, publishedDocument: _published, ...visible } = state;
  return { ...visible, draft: [], note: state.publishedNote ?? (state.status === "reviewed" ? state.note : "") };
}

export function reviewedModel(model: DocumentModel, sections: readonly Section[], title?: string): DocumentModel {
  const parsed = sections.length > 0 ? copySections(sections) : [{ h: "", p: "" }];
  return {
    ...model,
    title: title && title.trim() ? title : model.title,
    reviewedParsed: parsed,
    custom: model.custom ? { ...model.custom } : undefined,
    opts: model.opts ? { ...model.opts } : undefined,
  };
}

export function canRequestReview(isOwner: boolean, paid: boolean): "ok" | "advisor_locked" | "forbidden" {
  if (!isOwner) return "forbidden";
  if (!paid) return "advisor_locked";
  return "ok";
}

export function canDecideReview(isAdmin: boolean): "ok" | "forbidden" {
  return isAdmin ? "ok" : "forbidden";
}
