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
          "video": "https://github.com/campusloop-space/social-media-reels-posts/releases/download/originals-web/dk-101.mp4",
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
| `video` | no | The address of the video. Set it as soon as the video is finished; the site opens it at the right time |
| `instagram` | no | Address of the reel, shown when the video does not load |

`null` and a missing field mean the same. Unknown fields are ignored, so an address in a field of another name never reaches a page. One mistake makes the whole file invalid: the site then logs the exact place and keeps the last good copy. A copy with the first season is in `src/server/originals/snapshot.json` for the case that nothing can be read. It has no videos.

Files may only be in repositories of `campusloop-space` on GitHub (`src/server/originals/catalog.ts`).

An episode without a video says "coming" before its time and "running late" after it. It never promises early access that does not exist.

## How closed an early episode is

The file is public, so the address of a finished video can be read there before `at`. The videos lie in a public release anyway. The site itself gives the address to nobody: it is in no page and in no API answer, a guest who asks for the video gets `401`, and a member gets the bytes. Early access is a present for members, not a lock. For a real lock, put the early videos into a private store and change `src/server/originals/files.ts`.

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
ORIGINALS_MANIFEST_URL=http://127.0.0.1:4455/originals.json bun run dev
```

Files next to that address are allowed as well.
