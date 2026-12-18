import ClientPage from "./client-page";


export const metadata = { title: "Feedback Track | Biztrix AI" };
export default async function Page(props: {
  params: Promise<{ businessId: string, feedbackId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await props.params;
  await props.searchParams;
  return <ClientPage params={params} />;
}
