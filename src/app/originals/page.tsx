import { ShowPanel } from "@/features/originals/components/show-panel";
import { MarketingShell } from "@/features/shell/components/marketing-shell";
import { showPath } from "@/lib/originals/view";
import { breadcrumbJsonLd, buildMetadata, collectionPageJsonLd, ogImageUrl } from "@/lib/seo";
import { JsonLd } from "@/lib/seo/json-ld-script";
import { readShows } from "@/server/originals/catalog";

export const revalidate = 300;

const PATH = "/originals";
const DESCRIPTION =
  "Animated series about college life, made by CampusLoop. Every episode is about a minute long and free to watch, without an account.";

export const metadata = buildMetadata({
  title: "Originals: free animated college series",
  description: DESCRIPTION,
  path: PATH,
  image: ogImageUrl("One minute of story, every evening", "Originals"),
});

export default async function OriginalsPage() {
  const renderedAt = Date.now();
  const shows = await readShows(renderedAt);
  return (
    <MarketingShell className="dark">
      <JsonLd
        data={[
          breadcrumbJsonLd([{ name: "Originals", path: PATH }]),
          collectionPageJsonLd({
            name: "CampusLoop Originals",
            path: PATH,
            description: DESCRIPTION,
            items: shows.map((show) => ({ name: show.title, path: showPath(show.slug) })),
          }),
        ]}
      />
      <div className="mx-auto flex max-w-[var(--container-marketing)] flex-col gap-6 px-[var(--gutter)] py-6 lg:gap-12 lg:py-16">
        <header className="flex max-w-2xl flex-col gap-3">
          <h1 className="text-(length:--text-display-s) leading-none text-balance text-fg">One minute of story, every evening</h1>
          <p className="text-lg text-pretty text-fg-muted">
            Animated series about college. Free to watch, no account needed.
          </p>
        </header>
        <div className="grid gap-12 sm:grid-cols-2 sm:gap-8 lg:gap-12">
          {shows.map((show, i) => (
            <ShowPanel key={show.slug} show={show} renderedAt={renderedAt} eager={i === 0} />
          ))}
        </div>
      </div>
    </MarketingShell>
  );
}
