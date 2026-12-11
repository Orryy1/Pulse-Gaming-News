# Studio-only steps for the Brave routines (14 Nov 2026)

The YouTube Data API cannot set these (see previews/2026-11-14-platform/api-capabilities.md), so the factory plans them and a Brave task on the PC clicks them in YouTube Studio, the way the related-video links already work. Everything runs in Brave on the PC, signed in to the Pulse Gaming channel. Each plan is served by the factory on the Mac mini (LAN only) and each finished item is recorded by opening /routine/done, so nothing is done twice.

## 1. Game title on every upload (STUDIO_PLANS)

- Plan: `GET /routine/gametitle?max=15` lists recent published videos about exactly one game, with `search` (the name to type) and `game`.
- In Studio: Content > the video > Details > Show more > Category: Gaming > Game title: type `search`, pick the matching game (the one with the right year), Save.
- Record: open `/routine/done?kind=gametitle&key=<video id>` (up to 30 `key=` at once).
- Skip a video when Studio offers no matching game (new or tiny games often have no game page yet); record it anyway so it is not offered again.
- Why: the game title puts Pulse videos on YouTube's own page for that game, which matters most for GTA VI in launch week.
- Suggested schedule: add to the existing `pulse-related-video-links` task (13:40 and 23:40), after the related links.

## 2. Shorts series: GTA 6 Day N and The Why (STUDIO_PLANS)

- Plan: `GET /routine/shortsseries` lists the two playlists: "GTA 6 Day by Day" (series "GTA 6 Diaries", season 1) and "The Why: Gaming's Biggest Questions" (series "The Why", season 1).
- In Studio: Content > Playlists > the playlist > Edit > look for the series option ("Set as series" or "Series features"; the label may differ while it rolls out). Turn it on, season 1, episodes in playlist order.
- A Shorts series holds Shorts only: remove any long video from "The Why" playlist first.
- If the option is not there yet, do nothing and check again weekly; it was announced for everyone on 23 Sep 2026 with a staged rollout.
- Record: open `/routine/done?kind=shortsseries&key=gta-6-day-by-day` (or `key=the-why`).

## 3. Documentary playlist as a podcast (API first)

- The Data API can do this one (`status.podcastStatus`), but only once the playlist has a square playlist image. Set PODCAST_PLAYLIST="Gaming Documentaries" on the Mac and the factory marks it within a day; if YouTube refuses, the alerts channel says so.
- Studio fallback: Content > Playlists > "Gaming Documentaries" > Edit > set as podcast (add the square image first).

## 4. Related video on stream Shorts (STREAM_ARCHIVE_LINKS)

- No new task: the existing `pulse-related-video-links` routine reads `/routine/related`, and with STREAM_ARCHIVE_LINKS on, a Short cut from a stream now lists its stream archive as the target (reason "cut from this stream archive at m:ss"). The link itself cannot carry a time; the Short's description and pinned comment carry the timestamp.

## Never

- Never change a video's privacy, delete a video or unlist an archive in any of these routines.
