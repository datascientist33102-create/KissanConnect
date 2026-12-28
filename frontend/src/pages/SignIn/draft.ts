import type { DetailValues } from "../Account/DetailFields";

/**
 * What a new farmer typed about the farm and what is not saved yet. It lives in this browser tab
 * only and survives a reload. Signing out empties it with everything else.
 */
export type Draft = { uid: string; skippable: boolean; values: DetailValues };
const KEY = "kc-farm-draft";

export function readDraft(): Draft | null {
  try {
    return JSON.parse(sessionStorage.getItem(KEY) ?? "null") as Draft | null;
  } catch {
    return null;
  }
}
export function saveDraft(draft: Draft) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(draft));
  } catch {
    // Private windows may refuse. The form itself still holds everything.
  }
}
export const dropDraft = () => sessionStorage.removeItem(KEY);
