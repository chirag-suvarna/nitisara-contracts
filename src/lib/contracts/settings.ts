export type NameDraftState = {
  first: string;
  last: string;
  isDirty: boolean;
  isValid: boolean;
};

export function nameDraftState(savedFirst: string, savedLast: string, first: string, last: string): NameDraftState {
  const normalizedFirst = first.trim();
  const normalizedLast = last.trim();

  return {
    first: normalizedFirst,
    last: normalizedLast,
    isDirty: normalizedFirst !== savedFirst || normalizedLast !== savedLast,
    isValid: normalizedFirst.length > 0 && normalizedLast.length > 0,
  };
}
