import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { NotFoundPage } from "./web/pages/NotFoundPage";

export function getRouter() {
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultNotFoundComponent: NotFoundPage,
    // A press shows at once that something happens, and the page shows as soon as it is ready.
    defaultPendingMs: 0,
    defaultPendingMinMs: 0,
  });
}
