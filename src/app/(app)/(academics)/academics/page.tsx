import { AcademicsHubPage, academicsHubMetadata } from "@/features/academics/components/academics-hub-page";

export const metadata = academicsHubMetadata;

export default function AcademicsPage(props: { searchParams?: Promise<{ id?: string }> }) {
  return <AcademicsHubPage searchParams={props.searchParams} />;
}
