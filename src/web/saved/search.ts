/** What the address bar holds on the page of saved buildings. */
export interface SavedSearch {
  /** Without it, the page shows the buildings by month. */
  view?: "compare";
}

export const readSavedSearch = ({ view }: Record<string, unknown>): SavedSearch => (view === "compare" ? { view } : {});
