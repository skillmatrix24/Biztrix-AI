import ClientPage from "./client-page";


export const metadata = { title: "Loyalty Track | Biztrix AI" };
export default async function Page(props: {
  params: Promise<{ businessId: string, memberId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.params;
  await props.searchParams;
  return <ClientPage params={params} />;
}
