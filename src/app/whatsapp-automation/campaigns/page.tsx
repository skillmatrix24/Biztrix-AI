import ClientPage from "./client-page";


export const metadata = { title: "WhatsApp Automation Campaigns | Biztrix AI" };
export default async function Page(props: {
  params: Promise<Record<string, string>>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await props.params;
  await props.searchParams;
  return <ClientPage />;
}
