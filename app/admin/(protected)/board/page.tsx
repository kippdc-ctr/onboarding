import { boardEnabled, boardIntro, loadBoard } from "@/lib/board";
import { emailConfigured, fromAddress } from "@/lib/email";
import { sql } from "@/lib/db";
import { formatDateTime } from "@/lib/dates";
import { Flash } from "@/components/Flash";
import { BoardPostView } from "@/components/BoardPostView";
import { BackToTop } from "@/components/BackToTop";
import {
  adminDeletePost,
  adminReply,
  createPrompt,
  deletePrompt,
  emailPromptNow,
  saveBoardIntro,
  setBoardEnabled,
  setPostHidden,
  setPromptClosed,
  updatePrompt,
} from "@/app/actions/board";

export const dynamic = "force-dynamic";

function PostControls({ id, hidden }: { id: string; hidden: boolean }) {
  return (
    <div className="mt-1 flex flex-wrap gap-3">
      <form action={setPostHidden.bind(null, id, !hidden)}>
        <button className="link text-xs">{hidden ? "Show to residents" : "Hide from residents"}</button>
      </form>
      <form action={adminDeletePost.bind(null, id)}>
        <button className="link text-xs text-coral-ink">Delete</button>
      </form>
    </div>
  );
}

export default async function AdminBoard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const enabled = await boardEnabled();
  const intro = await boardIntro();
  const prompts = await loadBoard({ includeHidden: true });
  const [counts] = await sql<{ total: number; reachable: number; opted_out: number; no_email: number }[]>`
    select count(*)::int as total,
      count(*) filter (where board_emails and coalesce(trim(email), '') <> '')::int as reachable,
      count(*) filter (where not board_emails)::int as opted_out,
      count(*) filter (where coalesce(trim(email), '') = '')::int as no_email
    from residents where active and not is_sample`;
  const canEmail = emailConfigured();

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div id="top" className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="h1">Cohort board</h1>
        <form action={setBoardEnabled.bind(null, !enabled)} className="flex items-center gap-3">
          <span className={`rounded-full px-3 py-1 font-bold ${enabled ? "bg-teal-ink text-white" : "bg-gray-brand/20"}`}>{enabled ? "On" : "Off"}</span>
          <button className="btn-small">{enabled ? "Turn the board off" : "Turn the board on"}</button>
        </form>
      </div>
      <p>
        Residents introduce themselves by answering questions you post here, and can reply to each other.{" "}
        {enabled
          ? "The board is on: residents see a “Cohort board” button on every page and a card on their dashboard."
          : "The board is off: residents don't see it. You can still set up questions now; turning it on shows everything."}
      </p>
      <Flash ok={sp.ok} error={sp.error} />

      <section className="card space-y-2">
        <h2 className="h3">Welcome message at the top of the board</h2>
        <form action={saveBoardIntro} className="space-y-2">
          <textarea
            name="intro"
            defaultValue={intro}
            rows={2}
            className="input"
            placeholder="Get to know your fellow residents. Answer the CTR team's questions and reply to each other."
            aria-label="Welcome message"
          />
          <button className="btn-small">Save</button>
        </form>
      </section>

      <section id="new" className="card scroll-mt-24 space-y-3">
        <h2 className="h2">Pose a question</h2>
        <form action={createPrompt} className="space-y-3">
          <label className="block">
            <span className="label">Question</span>
            <input name="question" required maxLength={500} className="input" placeholder="Introduce yourself! Where are you from, and what grade will you teach?" />
          </label>
          <label className="block">
            <span className="label">More detail (optional)</span>
            <textarea name="details" rows={2} maxLength={3000} className="input" placeholder="e.g. Share one fun fact, too." />
          </label>
          <label className={`flex items-start gap-2 ${canEmail ? "" : "opacity-60"}`}>
            <input type="checkbox" name="email" defaultChecked={canEmail} disabled={!canEmail} className="mt-1 h-5 w-5 accent-teal-ink" />
            <span>
              Email residents about this question
              <span className="block text-sm text-muted">
                {canEmail ? (
                  <>
                    Goes to {counts.reachable} resident{counts.reachable === 1 ? "" : "s"} (Bcc, so no one sees anyone else&apos;s address), from {fromAddress()}.
                    {counts.no_email > 0 && ` ${counts.no_email} on the roster have no email address.`}
                    {counts.opted_out > 0 && ` ${counts.opted_out} turned board emails off.`}
                    {!enabled && " The board is off, so the link won't open for residents until you turn it on."}
                  </>
                ) : (
                  "Email isn't set up yet. See “Setting up email” at the bottom of this page."
                )}
              </span>
            </span>
          </label>
          <button className="btn-small">Post question</button>
        </form>
      </section>

      {prompts.length === 0 && <p className="text-muted">No questions yet.</p>}

      {prompts.map((q) => (
        <section key={q.id} id={`q-${q.id}`} className="card scroll-mt-24 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="text-sm text-muted">
              Posted {formatDateTime(q.created_at)}
              {q.emailed_at ? ` · Emailed ${q.emailed_count ?? 0} on ${formatDateTime(q.emailed_at)}` : " · Not emailed"}
              {q.closed && <span className="ml-2 rounded bg-yellow px-1 font-bold text-ink">Closed</span>}
            </div>
            <div className="flex flex-wrap gap-3 text-sm">
              {canEmail && (
                <form action={emailPromptNow.bind(null, q.id)}>
                  <button className="link text-sm">{q.emailed_at ? "Email again" : "Email residents"}</button>
                </form>
              )}
              <form action={setPromptClosed.bind(null, q.id, !q.closed)}>
                <button className="link text-sm">{q.closed ? "Reopen" : "Close to new answers"}</button>
              </form>
            </div>
          </div>
          <details>
            <summary className="cursor-pointer">
              <span className="h3">{q.question}</span> <span className="link text-sm">Edit</span>
            </summary>
            <form action={updatePrompt.bind(null, q.id)} className="mt-2 space-y-2">
              <input name="question" defaultValue={q.question} maxLength={500} className="input" aria-label="Question" />
              <textarea name="details" defaultValue={q.details ?? ""} rows={2} className="input" aria-label="More detail" />
              <button className="btn-small">Save</button>
            </form>
            <form action={deletePrompt.bind(null, q.id)} className="mt-3">
              <button className="btn-danger !min-h-8 text-sm">Delete this question and all its answers</button>
            </form>
          </details>
          {q.details && <p className="whitespace-pre-wrap">{q.details}</p>}

          <p className="text-sm font-semibold text-muted">
            {q.answers.length} answer{q.answers.length === 1 ? "" : "s"}
          </p>
          <ul className="space-y-5">
            {q.answers.map((a) => (
              <li key={a.id} className="border-t border-gray-brand/20 pt-4">
                <BoardPostView post={a}>
                  <PostControls id={a.id} hidden={a.hidden} />
                  {a.replies.length > 0 && (
                    <ul className="mt-3 space-y-3 border-l-2 border-teal-light pl-3">
                      {a.replies.map((rep) => (
                        <li key={rep.id}>
                          <BoardPostView post={rep} small>
                            <PostControls id={rep.id} hidden={rep.hidden} />
                          </BoardPostView>
                        </li>
                      ))}
                    </ul>
                  )}
                  <details className="mt-2">
                    <summary className="link cursor-pointer text-sm">Reply as CTR Team</summary>
                    <form action={adminReply.bind(null, q.id, a.id)} className="mt-2 space-y-2">
                      <textarea name="body" required rows={2} className="input" aria-label={`Reply to ${a.author}`} />
                      <button className="btn-small">Post reply</button>
                    </form>
                  </details>
                </BoardPostView>
              </li>
            ))}
          </ul>
          <details>
            <summary className="link cursor-pointer text-sm">Post your own answer as CTR Team</summary>
            <form action={adminReply.bind(null, q.id, null)} className="mt-2 space-y-2">
              <textarea name="body" required rows={3} className="input" aria-label="Your answer" />
              <button className="btn-small">Post</button>
            </form>
          </details>
        </section>
      ))}

      <section className="card space-y-2 text-sm">
        <h2 className="h3">Setting up email</h2>
        {canEmail ? (
          <p>✓ Email is set up. Messages come from {fromAddress()}.</p>
        ) : (
          <>
            <p>Add these in Vercel → Settings → Environment Variables, then redeploy:</p>
            <ul className="list-disc pl-6">
              <li>
                <code>SMTP_HOST</code>: <code>smtp.gmail.com</code> for Gmail or Google Workspace (<code>smtp.office365.com</code> for Outlook)
              </li>
              <li>
                <code>SMTP_PORT</code>: <code>465</code> (Gmail) or <code>587</code> (Outlook)
              </li>
              <li>
                <code>SMTP_USER</code>: the email address that sends the messages
              </li>
              <li>
                <code>SMTP_PASS</code>: for Gmail, an <strong>app password</strong> (Google Account → Security → 2-Step Verification → App passwords), not your normal password
              </li>
              <li>
                <code>EMAIL_FROM</code> (optional): how the sender appears, e.g. <code>CTR Team &lt;ctr@yourschool.org&gt;</code>
              </li>
            </ul>
          </>
        )}
        <p className="text-muted">
          Emails go to residents&apos; addresses on the Roster. Residents can turn board emails off at the top of the board. Gmail allows about 500 recipients a day.
        </p>
      </section>
      <BackToTop />
    </div>
  );
}
