import { ChampionWorkspace } from "@/components/knowledge/champion-workspace";
import "../../../knowledge/champion/champion.css";

export default async function Page({ searchParams }: { searchParams: Promise<{ case?: string }> }) {
  const { case: caseId } = await searchParams;
  return <ChampionWorkspace embedded caseId={caseId} />;
}
