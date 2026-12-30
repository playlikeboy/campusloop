import { AcademicSourcesDirectory } from "@/features/academics/components/academic-sources-directory";
import { BoardPage } from "@/features/shell/components/board-page";
import { breadcrumbJsonLd, buildMetadata } from "@/lib/seo";
import { absoluteUrl } from "@/lib/seo/constants";
import { JsonLd } from "@/lib/seo/json-ld-script";

export const metadata = buildMetadata({
  title: "Websites for notes and PYQs",
  description:
    "A list of working university and student websites with free engineering notes, previous year papers (PYQs) and lab manuals. All free to open.",
  path: "/academics/study-material/sources",
  keywords: [
    "websites for engineering notes",
    "college PYQ websites",
    "AKTU notes website",
    "VTU notes and question papers",
    "free college notes PDF sites",
  ],
});

export default function AcademicSourcesPage() {
  return (
    <BoardPage
      title="Websites for notes and PYQs"
      description="Free college and student sites we link to. They are run by others, so check each one."
      back={{ href: "/academics", label: "Study material" }}
      className="max-w-3xl"
      loose
    >
      <JsonLd
        data={[
          {
            "@type": "CollectionPage",
            name: "Websites for notes and PYQs",
            url: absoluteUrl("/academics/study-material/sources"),
            inLanguage: "en-IN",
          },
          breadcrumbJsonLd([
            { name: "Study material", path: "/academics" },
            { name: "Websites for notes and PYQs", path: "/academics/study-material/sources" },
          ]),
        ]}
      />
      <AcademicSourcesDirectory />
    </BoardPage>
  );
}
