import { createFileRoute } from "@tanstack/react-router";
import { ManagersPage } from "../../web/pages/ManagersPage";

export const Route = createFileRoute("/managers/")({
  head: () => ({ meta: [{ title: "Managers that rent direct — NYC Rentals" }] }),
  component: ManagersPage,
});
