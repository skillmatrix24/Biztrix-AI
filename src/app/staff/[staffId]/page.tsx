import ClientPage from "./client-page";


export const metadata = { title: "Staff | Biztrix AI" };
export default async function Page(props: {
  params: Promise<{ staffId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.params;
  await props.searchParams;
  return <ClientPage params={params} />;
}
