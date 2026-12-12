import { createFileRoute } from "@tanstack/react-router";
import { IndexNowPage } from "@/client/features/indexnow/IndexNowPage";

export const Route = createFileRoute("/_project/p/$projectId/indexnow")({
  component: IndexNowRoute,
});

function IndexNowRoute() {
  const { projectId } = Route.useParams();
  return <IndexNowPage projectId={projectId} />;
}
