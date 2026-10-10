import { redirect } from "next/navigation";
import { normalizeWecomOAuthTarget } from "@/lib/wecom/oauth-entry";

export default async function WecomEntryPage({ searchParams }: { searchParams: Promise<{ target?: string }> }) {
  const { target } = await searchParams;
  redirect(`/api/wecom/oauth/start?target=${encodeURIComponent(normalizeWecomOAuthTarget(target))}`);
}
