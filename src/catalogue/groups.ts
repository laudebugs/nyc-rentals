import type { ComponentType } from "react";
import { Actions } from "./Actions";
import { EditorSample } from "./EditorSample";
import { Feedback } from "./Feedback";
import { Fields } from "./Fields";
import { Foundations } from "./Foundations";
import { Maps } from "./Maps";
import { PageParts } from "./PageParts";
import { Records } from "./Records";
import { Renting } from "./Renting";
import { TableSample } from "./TableSample";

interface CatalogueGroup {
  id: string;
  title: string;
  Content: ComponentType;
}

/** `e2e/catalogue.spec.ts` lists the same ids. */
export const CATALOGUE_GROUPS: readonly CatalogueGroup[] = [
  { id: "foundations", title: "Themes, type and icons", Content: Foundations },
  { id: "actions", title: "Buttons and menus", Content: Actions },
  { id: "fields", title: "Fields", Content: Fields },
  { id: "records", title: "Rows, words and navigation", Content: Records },
  { id: "feedback", title: "Messages and waiting", Content: Feedback },
  { id: "renting", title: "Made for renting", Content: Renting },
  { id: "maps", title: "Maps and charts", Content: Maps },
  { id: "pages", title: "Parts of a page", Content: PageParts },
  { id: "editor", title: "Rich text editor", Content: EditorSample },
  { id: "table", title: "Data table", Content: TableSample },
];
