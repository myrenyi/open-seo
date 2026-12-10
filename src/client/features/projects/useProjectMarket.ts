import { useQuery } from "@tanstack/react-query";
import { getProjects } from "@/serverFunctions/projects";
import type { ProjectSummary } from "./types";

/** The project row (market + domain + name), or undefined until the projects
 *  query resolves. Returning the full summary keeps `ProjectMarket` callers
 *  working while letting callers that need the domain read it too. */
export function useProjectMarket(
  projectId: string,
): ProjectSummary | undefined {
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: () => getProjects(),
  });

  return projectsQuery.data?.find((project) => project.id === projectId);
}
