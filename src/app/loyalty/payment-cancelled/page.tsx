import ClientPage from "./client-page";


export const metadata = { title: "Loyalty Payment Cancelled | Biztrix AI" };
export default async function Page(props: {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await props.params;
  await props.searchParams;
  return <ClientPage />;
}
