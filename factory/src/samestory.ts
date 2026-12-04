import { similarity, tokens } from "./discovery/cluster.ts";

/**
 * The last check before a Short is scheduled on YouTube: is the same story already going out? (4 Dec 2026: "Halo's
 * Next Game Goes to a Studio With Zero Releases" went out twice, at 07:00 and 08:00. The first copy failed for want
 * of a narrator, so the news slot made the story again from another outlet's cluster under a new story hash; a fix
 * session then revived both, and nothing compared them before upload.)
 *
 * Pure, so it is tested without a database. "Going out" means on YouTube already (uploading, uploaded, published or
 * holding a video id), or approved, due to upload soon and older than this one, so of two approved copies the older goes and the newer is
 * dropped, never both. Same story means the same YouTube title once normalised, or headlines that share at least 90%
 * of their words (and at least four): strict on purpose, so a follow-up ("Week One" against "Week Two") still runs.
 */
export interface StoryCopy {
  id: string;
  title: string;
  headline: string;
  status: string;
  youtube_video_id: string | null;
  created_at: string;
}

const ON_YOUTUBE = new Set(["uploading", "uploaded", "published"]);

const norm = (t: string) =>
  t
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

const numbers = (t: string) => [...(t.match(/[0-9]+/g) ?? [])].sort().join(",");

function sameHeadline(a: string, b: string): boolean {
  // tokens() drops one-character words, so "week 2" and "week 3" would look alike: the numbers must match too.
  if (numbers(a) !== numbers(b)) return false;
  const ta = tokens(a);
  const tb = tokens(b);
  if (Math.min(ta.size, tb.size) < 4) return false;
  if (similarity(ta, tb) < 0.9) return false;
  // Every word the shorter headline has must be in the longer one, bar one, and the extra words few.
  return Math.abs(ta.size - tb.size) <= 2;
}

/** Of two approved copies the older goes; on an exact tie, the lower id. Compared as times, not text. */
function olderThan(
  a: Pick<StoryCopy, "id" | "created_at">,
  b: Pick<StoryCopy, "id" | "created_at">,
): boolean {
  const ta = Date.parse(a.created_at);
  const tb = Date.parse(b.created_at);
  return ta < tb || (ta === tb && a.id < b.id);
}

export function sameStoryGoingOut(
  me: Pick<StoryCopy, "id" | "title" | "headline" | "created_at">,
  others: StoryCopy[],
): StoryCopy | undefined {
  const myTitle = norm(me.title);
  return others.find((o) => {
    if (o.id === me.id) return false;
    const goingOut =
      ON_YOUTUBE.has(o.status) ||
      !!o.youtube_video_id ||
      (o.status === "approved" && olderThan(o, me));
    if (!goingOut) return false;
    return (
      (!!myTitle && myTitle === norm(o.title)) ||
      (!!me.headline && !!o.headline && sameHeadline(me.headline, o.headline))
    );
  });
}
