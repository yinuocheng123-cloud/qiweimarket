import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";
import { ChampionWorkspace } from "@/components/knowledge/champion-workspace";
import "./champion.css";
export const dynamic = "force-dynamic";
export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string; case?: string }> }) {
  await requireWorkspacePageIdentity("/knowledge/champion");
  const query = await searchParams;
  return <ChampionWorkspace training={query.mode === "training"} caseId={query.case} />;
}
