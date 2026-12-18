import ClientPage from "./client-page";

export const metadata = { title: "Billing | Biztrix AI" };
export type { BillItem } from "./client-page";

export default async function Page(props: {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await props.params;
  await props.searchParams;
  return <ClientPage />;
}
