# Originals

`/originals`, `/originals/<show>` and `/originals/<show>/<episode>` show our own animated series. The site holds no episode data. The public repository `campusloop-space/social-media-reels-posts` publishes one JSON file, and the site reads it. A new episode needs no deploy and no database change.

## The rules

- An episode is open for everybody, without an account, from its time `at`.
- A member can watch it 24 hours before `at`. The server decides this for every request of the video.
- The demo account counts as a guest, because its password is public.
- Later episodes show their title and their day. Their text and cover stay hidden, so they give nothing away.
- The pages are static and refresh every five minutes. They show no numbers of viewers.

## The file

Address: `https://raw.githubusercontent.com/campusloop-space/social-media-reels-posts/main/video-production/plan/originals.json`

```json
{
  "version": 1,
  "updated": "2027-01-01T04:00:00+05:30",
  "shows": [
    {
      "slug": "daksha",
      "title": "Daksha",
      "genre": "3D love story",
      "promise": "One or two sentences that make somebody press play.",
      "about": "Two or three more sentences.",
      "season": 1,
      "total": 12,
      "poster": null,
      "episodes": [
        {
          "id": "dk-101",
          "episode": 1,
          "title": "The Parrot Who Knew My Name",
          "hook": "It knew my name",
          "text": "One sentence about the episode, without its ending.",
          "at": "2027-01-01T21:05:00+05:30",
          "seconds": 60,
          "cover": "https://raw.githubusercontent.com/campusloop-space/social-media-reels-posts/main/…/cover-540.jpg",
          "video": null,
          "early": "JW_sRkvWqZk…",
          "instagram": null
        }
      ]
    }
  ]
}
```

| Field | Needed | Meaning |
|---|---|---|
| `version` | yes | Always `1` |
| `updated`, `at` | yes | Time with its offset, such as `+05:30`. A time without an offset is refused |
| `slug` | yes | Part of the address. Small letters, digits and `-` |
| `total` | yes | Episodes in the season, also those that are not in the list yet |
| `poster` | no | Tall picture of the show, 1080x1350 or 1080x1920 |
| `id` | yes | Name of the reel |
| `hook` | yes | Three to six words. They make the poster while there is no cover |
| `seconds` | no | Length in whole seconds |
| `cover` | no | JPEG, PNG, WebP or AVIF, 540x960, under 100 kB |
| `early` | no | The sealed address of the video. Set it as soon as the video is finished |
| `video` | no | The open address. Only after `at`. Not needed when `early` is set |
| `instagram` | no | Address of the reel, shown when the video does not load |

`null` and a missing field mean the same. Unknown fields are ignored, so an address in a field of another name never reaches a page. One mistake makes the whole file invalid: the site then logs the exact place and keeps the last good copy. A copy with the first season is in `src/server/originals/snapshot.json` for the case that nothing can be read. It has no videos.

Files may only be in repositories of `campusloop-space` on GitHub (`src/server/originals/catalog.ts`).

An episode without a video says "coming" before its time and "running late" after it. It never promises early access that does not exist.

## Sealed addresses

The file is public, so the address of a video that is not out is encrypted in `early`. Both sides use the same secret `ORIGINALS_KEY`, a long random text.

```python
import base64, hashlib, hmac
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

def seal(url: str, secret: str) -> str:
    key = hashlib.sha256(secret.encode()).digest()
    iv = hmac.new(key, url.encode(), hashlib.sha256).digest()[:12]
    return base64.urlsafe_b64encode(iv + AESGCM(key).encrypt(iv, url.encode(), None)).decode().rstrip("=")
```

The same address always gives the same text, so the file changes only when something changed. After `at` the site opens the sealed address for everybody. Nothing has to be published again at that moment.

Set-up, once:

1. Make a secret: `openssl rand -base64 32`.
2. Give it to the site: `wrangler secret put ORIGINALS_KEY`.
3. Give it to the reels repository as a secret of the same name.

Without the key the site offers no early access and uses `video`.

### How strong this is

- The address of an early video is in no page, no API answer and no public file. A guest who asks for the video gets `401`. A member gets the bytes, not the address.
- The file itself still lies in a public GitHub release. Whoever opens the list of releases can find it, and a name such as `dk-102.mp4` can be guessed. Use a release with a random name in the file name, and do not write that name into `schedule.json` or a README before the episode is out.
- A member can record or pass on what they see, as everywhere.

This keeps out visitors, not somebody who searches the repository on purpose. For that, upload the early videos to a private repository and give the site a token that can only read it, or turn on Cloudflare R2. Both need a small change in `src/server/originals/files.ts`.

## Videos

GitHub sends the files of a release as `application/octet-stream` with `Content-Disposition: attachment`. An iPhone does not play that reliably in a page. `/originals/<show>/<episode>/video` therefore passes the same bytes on as `video/mp4` and passes range requests through, which an iPhone needs. Covers go through the site too, because some networks in India have blocked `raw.githubusercontent.com`.

Upload a web version of each episode for this, next to the one for Instagram. It starts faster and costs a student about a quarter of the data:

```bash
ffmpeg -i in.mp4 -vf scale=720:1280 -c:v libx264 -preset slow -crf 24 -maxrate 1800k -bufsize 3600k \
  -pix_fmt yuv420p -c:a aac -b:a 96k -movflags +faststart out-web.mp4
```

`+faststart` is necessary. Without it nothing plays before the whole file has arrived.

## Local test

```bash
ORIGINALS_MANIFEST_URL=http://127.0.0.1:4455/originals.json ORIGINALS_KEY=test-key bun run dev
```

Files next to that address are allowed as well.
