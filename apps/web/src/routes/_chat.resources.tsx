import { createFileRoute } from "@tanstack/react-router";

import { ResourcesPage } from "../components/resources/ResourcesPage";

export const Route = createFileRoute("/_chat/resources")({
  component: ResourcesPage,
});
