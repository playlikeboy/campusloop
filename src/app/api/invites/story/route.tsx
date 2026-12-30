import { ImageResponse } from "next/og";
import { getInviteShareInfo } from "@/server/invite-loop/share-server";
import { firstName } from "@/lib/welcome-dms/messages";
import { cleanInviteCode } from "@/lib/referrals/invite";
import { SHARE_MIN_MEMBERS } from "@/lib/invite-loop/rules";

/**
 * GET /api/invites/story?u=<username>: a 1080x1920 story image for Instagram
 * and WhatsApp status with the member's college, its real member count and
 * their name. Same look as /og (violet field, white sticker). Public, because
 * it only shows what the member's profile already shows.
 *
 * Do not add `export const runtime = "edge"`: OpenNext runs routes on its own
 * Node-compatible worker.
 */

const WIDTH = 1080;
const HEIGHT = 1920;

// ds-allow: satori cannot read CSS variables; mirrors --b-500 in src/ui/styles/tokens.css
const VIOLET = "#6b3df5";
// ds-allow: mirrors --n-900
const INK = "#15131d";
// ds-allow: mirrors --n-0
const WHITE = "#ffffff";
// ds-allow: soft offset sticker shadow, mirrors the sticker lift token
const LIFT = "rgba(21, 19, 29, 0.28)";
// ds-allow: muted white caption on the violet field
const ON_FIELD_MUTED = "rgba(255, 255, 255, 0.85)";

function edgeCache(): Cache | undefined {
  const store = (globalThis as { caches?: CacheStorage & { default?: Cache } }).caches;
  return store?.default;
}

function currentHour(): number {
  return Math.floor(Date.now() / 3_600_000);
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const username = cleanInviteCode(url.searchParams.get("u"));
  if (!username) return new Response("Not found", { status: 404 });

  // Cached per member per hour, so the member count stays close to live.
  const hour = currentHour();
  const cache = edgeCache();
  const key = new Request(`${url.origin}/api/invites/story?u=${username}&h=${hour}`, { method: "GET" });
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return hit;
    } catch {}
  }

  const info = await getInviteShareInfo({ username }).catch(() => null);
  if (!info) return new Response("Not found", { status: 404 });

  const name = firstName(info.displayName);
  const who = name === "there" ? `@${info.username}` : name;
  const headline = info.college ?? "Your college";
  const countLine =
    info.collegeMembers && info.collegeMembers >= SHARE_MIN_MEMBERS
      ? `${info.collegeMembers} students already here`
      : "Made for college students";
  const headlineSize = headline.length > 40 ? 84 : headline.length > 24 ? 100 : 120;

  const response = new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "140px 90px 160px",
        background: VIOLET,
        fontFamily: "sans-serif",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
        <div
          style={{
            width: 104,
            height: 104,
            borderRadius: 28,
            background: WHITE,
            color: VIOLET,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 68,
            fontWeight: 800,
          }}
        >
          C
        </div>
        <div style={{ display: "flex", color: WHITE, fontSize: 52, fontWeight: 700 }}>CampusLoop</div>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div style={{ display: "flex", color: WHITE, fontSize: headlineSize, fontWeight: 800, lineHeight: 1.05 }}>
          {headline}
        </div>
        <div style={{ display: "flex", color: WHITE, fontSize: 72, fontWeight: 800 }}>is on CampusLoop</div>
        <div style={{ display: "flex", color: ON_FIELD_MUTED, fontSize: 48, fontWeight: 600 }}>{countLine}</div>
      </div>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 22,
          background: WHITE,
          borderRadius: 48,
          padding: "60px 56px",
          boxShadow: `12px 20px 44px ${LIFT}`,
          transform: "rotate(-2deg)",
        }}
      >
        <div style={{ display: "flex", color: VIOLET, fontSize: 84, fontWeight: 800 }}>Join {who}</div>
        <div style={{ display: "flex", color: INK, fontSize: 44, fontWeight: 600 }}>Confessions, polls, events, chat</div>
      </div>

      <div style={{ display: "flex", justifyContent: "center", color: WHITE, fontSize: 42, fontWeight: 600 }}>
        {info.link.replace(/^https?:\/\//, "")}
      </div>
    </div>,
    {
      width: WIDTH,
      height: HEIGHT,
      headers: { "Cache-Control": "public, max-age=3600, s-maxage=3600" },
    }
  );
  if (cache) {
    try {
      await cache.put(key, response.clone());
    } catch {}
  }
  return response;
}
