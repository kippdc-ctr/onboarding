import Link from "next/link";
import { boardEnabled, boardIntro, loadBoard } from "@/lib/board";
import { requireResident } from "@/lib/session";
import { displayName } from "@/lib/data";
import { formatDateTime } from "@/lib/dates";
import { ResidentHeader } from "@/components/ResidentHeader";
import { Flash } from "@/components/Flash";
import { BoardPostView } from "@/components/BoardPostView";
import { deleteOwnPost, editOwnPost, postAnswer, postReply, setBoardEmails } from "@/app/actions/board";
import { BackToTop } from "@/components/BackToTop";

export const dynamic = "force-dynamic";

export default async function Board({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const r = await requireResident();
  const sp = await searchParams;
  const enabled = await boardEnabled();

  if (!enabled) {
    return (
      <>
        <ResidentHeader name={displayName(r)} />
        <main id="main" className="mx-auto max-w-2xl px-4 py-10">
          <div className="card space-y-3">
            <h1 className="h2">The cohort board is closed right now</h1>
            <p>The CTR team will open it again soon.</p>
            <Link href="/home" className="btn-small">
              Back to my dashboard
            </Link>
          </div>
        </main>
      </>
    );
  }

  const [prompts, intro] = await Promise.all([loadBoard({ includeHidden: false }), boardIntro()]);

  return (
    <>
      <ResidentHeader name={displayName(r)} />
      <main id="main" className="mx-auto max-w-3xl space-y-6 px-4 py-6 sm:py-10">
        <p>
          <Link href="/home" className="link">
            ← Back to my dashboard
          </Link>
        </p>
        <header id="top" className="scroll-mt-24 space-y-2">
          <h1 className="h1">Cohort board</h1>
          <p className="text-lg whitespace-pre-wrap">
            {intro || "Get to know your fellow residents. Answer the CTR team's questions and reply to each other."}
          </p>
          <p className="text-sm text-muted">Everyone in your cohort and the CTR team can see what you post here.</p>
          <form action={setBoardEmails} className="flex flex-wrap items-center gap-2 text-sm">
            <input type="hidden" name="on" value={r.board_emails === false ? "true" : "false"} />
            <span>{r.board_emails === false ? "📭 Emails about new questions are off." : "📬 You'll get an email when there's a new question."}</span>
            <button className="link text-sm">{r.board_emails === false ? "Turn them on" : "Turn them off"}</button>
          </form>
        </header>
        <Flash ok={sp.ok} error={sp.error} />

        {prompts.length === 0 && <p className="card text-muted">No questions yet. Check back soon!</p>}

        {prompts.map((q) => {
          const mine = q.answers.find((a) => a.resident_id === r.id);
          return (
            <section key={q.id} id={`q-${q.id}`} className="card scroll-mt-24 space-y-4" aria-labelledby={`qh-${q.id}`}>
              <div>
                <p className="text-sm font-semibold text-muted">
                  From the CTR team · {formatDateTime(q.created_at)}
                  {q.closed && " · Closed to new answers"}
                </p>
                <h2 id={`qh-${q.id}`} className="h2">
                  {q.question}
                </h2>
                {q.details && <p className="mt-1 whitespace-pre-wrap">{q.details}</p>}
              </div>

              {!q.closed && !mine && (
                <form action={postAnswer.bind(null, q.id)} className="space-y-2 rounded-xl bg-teal-wash p-3">
                  <label htmlFor={`ans-${q.id}`} className="label">
                    Your answer
                  </label>
                  <textarea id={`ans-${q.id}`} name="body" required maxLength={3000} rows={4} className="input" />
                  <button className="btn-small">Post</button>
                </form>
              )}

              <p className="text-sm font-semibold text-muted">
                {q.answers.length} answer{q.answers.length === 1 ? "" : "s"}
              </p>
              <ul className="space-y-5">
                {q.answers.map((a) => (
                  <li key={a.id} className="border-t border-gray-brand/20 pt-4">
                    <BoardPostView post={a}>
                      {a.resident_id === r.id && !q.closed && (
                        <details className="mt-1">
                          <summary className="link cursor-pointer text-sm">Edit or delete</summary>
                          <form action={editOwnPost.bind(null, a.id)} className="mt-2 space-y-2">
                            <textarea name="body" defaultValue={a.body} maxLength={3000} rows={4} className="input" aria-label="Edit your answer" />
                            <button className="btn-small">Save</button>
                          </form>
                          <form action={deleteOwnPost.bind(null, a.id)} className="mt-2">
                            <button className="btn-danger !min-h-8 text-sm">Delete my answer</button>
                          </form>
                        </details>
                      )}
                      {a.replies.length > 0 && (
                        <ul className="mt-3 space-y-3 border-l-2 border-teal-light pl-3">
                          {a.replies.map((rep) => (
                            <li key={rep.id}>
                              <BoardPostView post={rep} small>
                                {rep.resident_id === r.id && (
                                  <form action={deleteOwnPost.bind(null, rep.id)}>
                                    <button className="link text-xs">Delete my reply</button>
                                  </form>
                                )}
                              </BoardPostView>
                            </li>
                          ))}
                        </ul>
                      )}
                      {!q.closed && (
                        <details className="mt-2">
                          <summary className="link cursor-pointer text-sm">Reply</summary>
                          <form action={postReply.bind(null, q.id, a.id)} className="mt-2 space-y-2">
                            <textarea name="body" required maxLength={3000} rows={2} className="input" aria-label={`Reply to ${a.author}`} />
                            <button className="btn-small">Post reply</button>
                          </form>
                        </details>
                      )}
                    </BoardPostView>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
        <BackToTop />
      </main>
    </>
  );
}
