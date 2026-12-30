import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { ImageResponse } from "next/og";
import { getDb } from "@/server/db";
import { courseCertificates } from "@/server/db/schema";
import { hasPerk } from "@/lib/plans/catalog";
import { getCachedAuthUser, getCachedBareProfile } from "@/server/platform/server-cache";

export const dynamic = "force-dynamic";

/*
 * Pro perk: HD PNG of a course certificate for its owner. The public verify
 * page (/certificates/[id]) stays free for everyone; this is the download.
 * Satori cannot read CSS variables, so colours mirror the design tokens.
 */
// ds-allow: mirrors --n-0
const PAPER = "#ffffff";
// ds-allow: mirrors --n-900
const INK = "#15131d";
// ds-allow: mirrors --n-500 muted text
const MUTED = "#6b6878";
// ds-allow: mirrors --b-500 brand violet
const ACCENT = "#6b3df5";
// ds-allow: mirrors --n-200 hairline
const LINE = "#d9d6e2";

const W = 2000;
const H = 1414;

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[A-Z0-9_-]{4,40}$/i.test(id)) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const user = await getCachedAuthUser().catch(() => null);
  if (!user) return NextResponse.json({ error: "Sign in to download your certificate." }, { status: 401 });
  const profile = await getCachedBareProfile(user.id);
  const cert = await getDb().query.courseCertificates.findFirst({ where: eq(courseCertificates.id, id) });
  if (!cert || !profile || cert.profileId !== profile.id) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  if (!hasPerk(profile, "certificate_download")) {
    return NextResponse.json({ error: "HD certificate downloads come with Pro.", code: "PRO_ONLY" }, { status: 403 });
  }

  const issued = cert.issuedAt.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });
  const verify = `campusloop.space/certificates/${cert.id}`;

  const image = new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        background: PAPER,
        padding: 48,
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          border: `6px solid ${ACCENT}`,
          borderRadius: 24,
          padding: 80,
          color: INK,
          textAlign: "center",
        }}
      >
        <div style={{ fontSize: 40, fontWeight: 700, color: ACCENT, letterSpacing: 6 }}>CAMPUSLOOP</div>
        <div style={{ marginTop: 24, fontSize: 64, fontWeight: 700 }}>Certificate of completion</div>
        <div style={{ marginTop: 72, fontSize: 36, color: MUTED }}>This certifies that</div>
        <div style={{ marginTop: 20, fontSize: 108, fontWeight: 700, maxWidth: 1600 }}>{cert.recipientName}</div>
        <div style={{ marginTop: 40, fontSize: 36, color: MUTED }}>completed every lecture of</div>
        <div style={{ marginTop: 20, fontSize: 60, fontWeight: 700, maxWidth: 1600 }}>{cert.courseTitle}</div>
        <div
          style={{
            marginTop: 90,
            display: "flex",
            gap: 120,
            fontSize: 30,
            borderTop: `2px solid ${LINE}`,
            paddingTop: 36,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ color: MUTED }}>Issued</span>
            <span style={{ fontWeight: 700 }}>{issued}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ color: MUTED }}>Certificate ID</span>
            <span style={{ fontWeight: 700 }}>{cert.id}</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ color: MUTED }}>Verify at</span>
            <span style={{ fontWeight: 700 }}>{verify}</span>
          </div>
        </div>
      </div>
    </div>,
    { width: W, height: H }
  );

  const headers = new Headers(image.headers);
  headers.set("Content-Disposition", `attachment; filename="campusloop-certificate-${cert.id}.png"`);
  headers.set("Cache-Control", "private, no-store");
  return new Response(image.body, { status: 200, headers });
}
