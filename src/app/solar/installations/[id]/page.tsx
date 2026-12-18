import ClientPage from "./client-page";


export const metadata = { title: "Solar Installations | Biztrix AI" };
export default async function Page(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.params;
  await props.searchParams;
  return <ClientPage params={params} />;
}
