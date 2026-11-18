import { requireWorkspacePageIdentity } from "@/lib/auth/workspace-page-identity";
import { ChampionWorkspace } from "@/components/knowledge/champion-workspace";
import "../champion.css";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireWorkspacePageIdentity("/knowledge/champion/training");
  return <ChampionWorkspace training />;
}
