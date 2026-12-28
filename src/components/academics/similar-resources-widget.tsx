"use client";

import Link from "next/link";
import useSWR from "swr";
import { Skeleton } from "@/components/ui/skeleton";
import { fetcher } from "@/lib/api";
import { stripEmptyParens } from "@/lib/academics/display";

interface SimilarResourcesWidgetProps {
  resourceId: string;
}

export function SimilarResourcesWidget({ resourceId }: SimilarResourcesWidgetProps) {
  const { data, isLoading } = useSWR<{
    similar: Array<{
      resource: {
        id: string;
        title: string;
        description?: string | null;
        subjectCode: string;
        subjectName: string;
        branch: string;
        semester: number;
        resourceType: string;
        moduleOrChapter?: string | null;
        fileUrl?: string | null;
        upvotesCount: number;
        downloadsCount: number;
        createdAt: string | Date;
        uploader: {
          id: string;
          username: string;
          displayName: string;
          avatarUrl?: string | null;
        };
        institution?: {
          name: string;
        } | null;
      };
      matchScore: number;
      matchReason: string;
    }>;
  }>(`/api/academics/${resourceId}/similar`, fetcher, {
    revalidateOnFocus: false,
    dedupingInterval: 10000,
  });

  const similarList = data?.similar || [];

  if (isLoading) {
    return (
      <div className="space-y-3 board-sheet p-4">
        <Skeleton className="h-5 w-40 rounded-sm" />
        {[1, 2, 3].map((n) => (
          <Skeleton key={n} className="h-12 w-full rounded-md" />
        ))}
      </div>
    );
  }

  if (similarList.length === 0) {
    return null;
  }

  return (
    <section className="board-sheet p-4" aria-labelledby="similar-material">
      <h2 id="similar-material" className="text-lg text-fg">
        Related study material
      </h2>
      <ul className="-mx-2 mt-1">
        {similarList.map(({ resource: item, matchReason }) => (
          <li key={item.id}>
            <Link
              href={`/academics/study-material/${item.id}`}
              className="group block rounded-sm px-2 py-2.5 transition-ui hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="line-clamp-2 text-sm font-semibold text-fg group-hover:underline">
                {stripEmptyParens(item.title)}
              </span>
              <span className="mt-0.5 block text-xs text-fg-muted">
                {item.subjectCode} · Sem {item.semester} · {item.upvotesCount} helpful
              </span>
              <span className="block text-xs text-fg-subtle">{matchReason}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
