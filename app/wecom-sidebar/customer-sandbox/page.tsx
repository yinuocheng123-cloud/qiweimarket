import { WecomSalesPage, type SalesPageQuery } from "@/components/wecom-sales-page";
export const dynamic = "force-dynamic";
export default function Page({ searchParams }: { searchParams?: SalesPageQuery }) { return <WecomSalesPage tab="advisor" entryTarget="customer-sandbox" searchParams={searchParams} />; }
