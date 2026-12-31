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
  Samples: ComponentType;
}

export const CATALOGUE_GROUPS: readonly CatalogueGroup[] = [
  { id: "foundations", title: "Themes, type and icons", Samples: Foundations },
  { id: "actions", title: "Buttons and menus", Samples: Actions },
  { id: "fields", title: "Fields", Samples: Fields },
  { id: "records", title: "Rows, words and navigation", Samples: Records },
  { id: "feedback", title: "Messages and waiting", Samples: Feedback },
  { id: "renting", title: "Made for renting", Samples: Renting },
  { id: "maps", title: "Maps and charts", Samples: Maps },
  { id: "pages", title: "Parts of a page", Samples: PageParts },
  { id: "editor", title: "Rich text editor", Samples: EditorSample },
  { id: "table", title: "Data table", Samples: TableSample },
];
