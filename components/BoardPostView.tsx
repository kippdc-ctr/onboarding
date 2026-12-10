import type { BoardPost } from "@/lib/board";
import { formatDateTime } from "@/lib/dates";

const BAND: Record<string, string> = { ECE: "ECE", Elementary: "Elementary", Middle: "Middle", Secondary: "High School" };

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** One post or reply: name, school and grade band, time, and the text. `children` holds the controls under it. */
export function BoardPostView({ post, small, children }: { post: BoardPost; small?: boolean; children?: React.ReactNode }) {
  const team = !post.resident_id;
  const meta = [post.school, post.grade_band ? BAND[post.grade_band] ?? post.grade_band : null].filter(Boolean).join(" · ");
  const edited = post.updated_at.getTime() - post.created_at.getTime() > 60_000;
  return (
    <article id={`p-${post.id}`} className={`scroll-mt-24 ${post.hidden ? "opacity-60" : ""}`}>
      <div className="flex gap-3">
        <span
          aria-hidden
          className={`flex shrink-0 items-center justify-center rounded-full font-bold ${small ? "h-8 w-8 text-xs" : "h-10 w-10 text-sm"} ${
            team ? "bg-coral text-white" : "bg-teal-wash text-teal-ink"
          }`}
        >
          {team ? "CTR" : initials(post.author)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-baseline gap-x-2">
            <strong>{post.author}</strong>
            {team && <span className="rounded bg-coral-wash px-1 text-xs font-bold text-coral-ink">CTR Team</span>}
            {meta && <span className="text-sm text-muted">{meta}</span>}
            <span className="text-sm text-muted">
              {formatDateTime(post.created_at)}
              {edited && " (edited)"}
            </span>
            {post.hidden && <span className="rounded bg-yellow px-1 text-xs font-bold">Hidden from residents</span>}
          </p>
          <p className="mt-1 whitespace-pre-wrap break-words">{post.body}</p>
          {children}
        </div>
      </div>
    </article>
  );
}
