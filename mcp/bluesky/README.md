# CampusLoop Bluesky MCP

MCP server (stdio) for the [@campusloop.bsky.social](https://bsky.app/profile/campusloop.bsky.social) account, plus a scheduled promoter.

## Setup

Add to the repo root `.env` (gitignored):

```
BLUESKY_HANDLE=campusloop.bsky.social
BLUESKY_PASSWORD=<app password from bsky.app → Settings → Privacy and security → App passwords>
```

Use an app password with DM access, not the account password.

```
cd mcp/bluesky && bun install
claude mcp add bluesky -- bun "$PWD/src/index.ts"
```

Any MCP client works the same way: command `bun`, argument the absolute path to `src/index.ts`.

## Tools

| Area | Tools |
|---|---|
| Account | `whoami`, `get_profile`, `update_profile` |
| Posting | `create_post` (links, mentions, hashtags, reply, quote, link card, up to 4 images), `create_thread`, `delete_post`, `like`, `unlike`, `repost`, `unrepost` |
| Reading | `get_timeline`, `get_author_feed`, `get_post_thread`, `get_posts`, `get_likes`, `get_reposted_by`, `get_quotes`, `search_posts`, `search_users`, `get_feed`, `search_feeds`, `get_trending_topics` |
| Graph | `follow`, `unfollow`, `get_followers`, `get_follows`, `get_suggested_follows`, `mute`, `unmute`, `block`, `unblock` |
| Lists | `create_list`, `add_to_list`, `get_lists` |
| Notifications | `get_notifications`, `count_unread_notifications`, `mark_notifications_read` |
| DMs | `list_conversations`, `get_messages`, `send_dm` |
| Growth | `post_stats`, `run_promoter` |

## Scheduled promoter

`.github/workflows/bluesky-promote.yml` runs `src/promote.ts` at 09:30, 14:30 and 20:30 IST. Each run:

1. Likes replies, mentions and quotes aimed at the account and follows back new followers (max 25 a run).
2. Shares one CampusLoop page it has not shared before (article, event, game, college, study material or season page) with a link card and `?ref=bluesky`, at most once every 3 hours.

It never mass-follows, replies to strangers or sends unsolicited DMs: Bluesky suspends accounts that automate those.

Needs repository secrets `BLUESKY_HANDLE` and `BLUESKY_PASSWORD`.

```
bun src/promote.ts --dry-run          # show what it would do
bun src/promote.ts --kind=events      # force a kind
```
