# YouTube footage library proof, 5 Dec 2026

Checked at 17:31 UTC on 5 Dec. The library stays ON. Nothing was changed.

## What happened

- YouTube's bot-check block held until 15:31 UTC. Until then every attempt (about 38 of them, 09:32 to 11:45) was turned away before reaching YouTube. That cost nothing; they were simply refused locally.
- 15:36: the first allowed request downloaded one whole video, **fGTBD9UeJOg** (Half-Life gameplay, 2 hours 3 minutes, 1080p, 3.9 GB), into the library on the external drive. Finished 15:45.
- 15:47: a 20-minute clip (1,200 seconds) was cut from that copy on disk, with **no** extra YouTube request.
- 15:47: a second video, Zk74paeo-dA, failed because YouTube says it no longer exists. Not a library fault.
- 16:56: one ordinary 20-second clip of GxKj_CmtHRI was downloaded the old way, because that job wanted 4K and library copies are 1080p.

The whole download and the cut came from a test run (the exactshots fetch, log in data/tmp/exactshots/fetch.log), not from the factory's own video work. The factory itself has so far made just the one 4K section request.

## Was it proven?

Partly. One request followed by a clip cut from the copy did happen (fGTBD9UeJOg, 15:45 then 15:47). But only **one** cut so far, not several. The real proof, repeated cuts from the same copy with no new requests, still needs the factory to reuse a video.

## Numbers

| | Today |
| --- | --- |
| Whole videos downloaded | 1 |
| Clips cut from a copy | 1 (marked fresh, none through a proxy) |
| Old-style section downloads | 1 |
| Copies kept from sections | 0 |
| Footage served to videos | 1,220 seconds |
| Footage now on disk from YouTube | about 7,389 seconds |
| Signed-in YouTube requests today | 4 (15:36, 15:47, 16:56, 17:23; the 17:23 one left no library line) |
| Library folder | 1 video, 3.8 GB |

## Before and after

- Before (26 Nov to 5 Dec): about 100 requests brought about 4,560 seconds, roughly 45 seconds of footage per request.
- Today: 4 requests brought 1,220 seconds into videos (about 305 per request) and 2 hours of footage onto disk ready for more cuts. Early, small numbers, but clearly ahead.

## Anything wrong

- Nothing harmful. No repeated failed whole downloads once the block lifted, no failed cuts, no flood of requests.
- 4K jobs skip the library because copies are 1080p, so each 4K clip still costs a request. Worth deciding whether 4K clips should accept a 1080p copy or the library should keep 4K copies.
- Copies are large (3.9 GB for a 2-hour video). Keep an eye on the external drive.
- The factory's own log on the Mac does not show the library lines from test runs; they live in the test's own log.

Next check: once the factory has done a day of normal work, look for several "clip cut from a copy on disk" lines per downloaded video.
