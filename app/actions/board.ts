"use server";

// Cohort board. Every action checks who is calling: server actions are public endpoints.
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { boardEnabled } from "@/lib/board";
import { emailConfigured, sendToMany } from "@/lib/email";
import { requireAdmin, requireResident } from "@/lib/session";

const MAX_POST = 3000;

function text(fd: FormData, k: string, max: number): string {
  return String(fd.get(k) ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
}
function back(path: string, anchor: string, key: "ok" | "error", msg: string): never {
  redirect(`${path}?${key}=${encodeURIComponent(msg)}&t=${Date.now()}#${anchor}`);
}
async function residentOnOpenBoard() {
  const r = await requireResident();
  if (!(await boardEnabled())) redirect("/board");
  return r;
}
async function openPrompt(id: string): Promise<boolean> {
  const [p] = await sql<{ closed: boolean }[]>`select closed from board_prompts where id = ${id}`;
  return !!p && !p.closed;
}
function refresh() {
  revalidatePath("/board");
  revalidatePath("/admin/board");
  revalidatePath("/home");
}

// ---------- Residents ----------

export async function postAnswer(promptId: string, fd: FormData) {
  const r = await residentOnOpenBoard();
  const body = text(fd, "body", MAX_POST);
  const anchor = `q-${promptId}`;
  if (!body) back("/board", anchor, "error", "Write something first.");
  if (!(await openPrompt(promptId))) back("/board", anchor, "error", "This question is closed to new answers.");
  await sql`
    insert into board_posts (prompt_id, resident_id, body) values (${promptId}, ${r.id}, ${body})
    on conflict (prompt_id, resident_id) where parent_id is null and resident_id is not null
    do update set body = excluded.body, updated_at = now()`;
  refresh();
  back("/board", anchor, "ok", "Posted. Your cohort can see it now.");
}

export async function postReply(promptId: string, parentId: string, fd: FormData) {
  const r = await residentOnOpenBoard();
  const body = text(fd, "body", MAX_POST);
  const anchor = `p-${parentId}`;
  if (!body) back("/board", anchor, "error", "Write a reply first.");
  if (!(await openPrompt(promptId))) back("/board", anchor, "error", "This question is closed to new replies.");
  const [parent] = await sql`select 1 from board_posts where id = ${parentId} and prompt_id = ${promptId} and parent_id is null and not hidden`;
  if (!parent) back("/board", `q-${promptId}`, "error", "That post is no longer here.");
  await sql`insert into board_posts (prompt_id, parent_id, resident_id, body) values (${promptId}, ${parentId}, ${r.id}, ${body})`;
  refresh();
  back("/board", anchor, "ok", "Reply posted.");
}

export async function editOwnPost(postId: string, fd: FormData) {
  const r = await residentOnOpenBoard();
  const body = text(fd, "body", MAX_POST);
  if (!body) back("/board", `p-${postId}`, "error", "A post can't be empty. Use Delete to remove it.");
  await sql`update board_posts set body = ${body}, updated_at = now() where id = ${postId} and resident_id = ${r.id}`;
  refresh();
  back("/board", `p-${postId}`, "ok", "Saved.");
}

export async function deleteOwnPost(postId: string) {
  const r = await residentOnOpenBoard();
  const [p] = await sql<{ prompt_id: string }[]>`delete from board_posts where id = ${postId} and resident_id = ${r.id} returning prompt_id`;
  refresh();
  back("/board", p ? `q-${p.prompt_id}` : "top", "ok", "Deleted.");
}

export async function setBoardEmails(fd: FormData) {
  const r = await requireResident();
  const on = fd.get("on") === "true";
  await sql`update residents set board_emails = ${on} where id = ${r.id}`;
  refresh();
  back("/board", "top", "ok", on ? "You'll get an email when the CTR team posts a new question." : "You won't get board emails. You can turn them back on here anytime.");
}

// ---------- Admin ----------

const ADMIN = "/admin/board";

async function setSetting(key: string, value: string) {
  await sql`insert into settings (key, value) values (${key}, ${value}) on conflict (key) do update set value = excluded.value`;
}

export async function setBoardEnabled(on: boolean) {
  await requireAdmin();
  await setSetting("board.enabled", on ? "true" : "false");
  revalidatePath("/", "layout");
  back(ADMIN, "top", "ok", on ? "The cohort board is on. Residents see it on their dashboard." : "The cohort board is off. Posts are kept and come back when you turn it on.");
}

export async function saveBoardIntro(fd: FormData) {
  await requireAdmin();
  await setSetting("board.intro", text(fd, "intro", 2000));
  refresh();
  back(ADMIN, "top", "ok", "Saved.");
}

async function siteUrl(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto = h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

async function emailPrompt(promptId: string): Promise<{ ok: true; count: number } | { ok: false; error: string }> {
  const [p] = await sql<{ question: string; details: string | null }[]>`select question, details from board_prompts where id = ${promptId}`;
  if (!p) return { ok: false, error: "Unknown question." };
  const rows = await sql<{ email: string }[]>`
    select email from residents where active and not is_sample and board_emails and coalesce(trim(email), '') <> ''`;
  const url = `${await siteUrl()}/board#q-${promptId}`;
  const subject = `New question for your CTR cohort: ${p.question.length > 70 ? p.question.slice(0, 69) + "…" : p.question}`;
  const textBody = [
    "Hi! The CTR team posted a new question on your cohort board:",
    "",
    p.question,
    ...(p.details ? ["", p.details] : []),
    "",
    `Share your answer and see what others said: ${url}`,
    "",
    "Capital Teaching Residency",
    "You're getting this because you're in the Capital Teaching Residency cohort. To stop these emails, turn them off at the top of the board page.",
  ].join("\n");
  const html = `<div style="font-family:Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2a2e;max-width:560px">
<p>Hi! The CTR team posted a new question on your cohort board:</p>
<p style="font-size:19px;font-weight:bold;color:#2C6A74">${escapeHtml(p.question)}</p>
${p.details ? `<p style="white-space:pre-wrap">${escapeHtml(p.details)}</p>` : ""}
<p><a href="${escapeHtml(url)}" style="display:inline-block;background:#2C6A74;color:#fff;padding:10px 18px;border-radius:999px;text-decoration:none;font-weight:bold">Answer on the board</a></p>
<p style="font-size:13px;color:#5b6770">Capital Teaching Residency. You're getting this because you're in the CTR cohort. To stop these emails, turn them off at the top of the board page.</p>
</div>`;
  try {
    const count = await sendToMany(rows.map((x) => x.email), subject, textBody, html);
    await sql`update board_prompts set emailed_at = now(), emailed_count = ${count} where id = ${promptId}`;
    return { ok: true, count };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

export async function createPrompt(fd: FormData) {
  await requireAdmin();
  const question = text(fd, "question", 500);
  const details = text(fd, "details", 3000) || null;
  if (!question) back(ADMIN, "new", "error", "Type the question first.");
  const [p] = await sql<{ id: string }[]>`insert into board_prompts (question, details) values (${question}, ${details}) returning id`;
  refresh();
  if (fd.get("email") === "on") {
    if (!emailConfigured()) back(ADMIN, `q-${p.id}`, "error", "Posted, but email isn't set up, so no one was emailed.");
    const res = await emailPrompt(p.id);
    if (!res.ok) back(ADMIN, `q-${p.id}`, "error", `Posted, but the email didn't go out. ${res.error}`);
    back(ADMIN, `q-${p.id}`, "ok", res.count ? `Posted and emailed ${res.count} resident${res.count === 1 ? "" : "s"}.` : "Posted. No residents with an email address (and emails turned on) to send to.");
  }
  back(ADMIN, `q-${p.id}`, "ok", "Posted. Residents can answer now.");
}

export async function emailPromptNow(promptId: string) {
  await requireAdmin();
  const res = await emailPrompt(promptId);
  if (!res.ok) back(ADMIN, `q-${promptId}`, "error", res.error);
  revalidatePath(ADMIN);
  back(ADMIN, `q-${promptId}`, "ok", `Emailed ${res.count} resident${res.count === 1 ? "" : "s"}.`);
}

export async function updatePrompt(promptId: string, fd: FormData) {
  await requireAdmin();
  const question = text(fd, "question", 500);
  if (!question) back(ADMIN, `q-${promptId}`, "error", "The question can't be empty.");
  await sql`update board_prompts set question = ${question}, details = ${text(fd, "details", 3000) || null} where id = ${promptId}`;
  refresh();
  back(ADMIN, `q-${promptId}`, "ok", "Saved.");
}

export async function setPromptClosed(promptId: string, closed: boolean) {
  await requireAdmin();
  await sql`update board_prompts set closed = ${closed} where id = ${promptId}`;
  refresh();
  back(ADMIN, `q-${promptId}`, "ok", closed ? "Closed to new answers. Existing answers stay visible." : "Reopened for answers.");
}

export async function deletePrompt(promptId: string) {
  await requireAdmin();
  await sql`delete from board_prompts where id = ${promptId}`;
  refresh();
  back(ADMIN, "top", "ok", "Question and its answers deleted.");
}

export async function setPostHidden(postId: string, hidden: boolean) {
  await requireAdmin();
  await sql`update board_posts set hidden = ${hidden} where id = ${postId}`;
  refresh();
  back(ADMIN, `p-${postId}`, "ok", hidden ? "Hidden from residents." : "Shown to residents again.");
}

export async function adminDeletePost(postId: string) {
  await requireAdmin();
  const [p] = await sql<{ prompt_id: string }[]>`delete from board_posts where id = ${postId} returning prompt_id`;
  refresh();
  back(ADMIN, p ? `q-${p.prompt_id}` : "top", "ok", "Deleted.");
}

export async function adminReply(promptId: string, parentId: string | null, fd: FormData) {
  await requireAdmin();
  const body = text(fd, "body", MAX_POST);
  if (!body) back(ADMIN, `q-${promptId}`, "error", "Write something first.");
  await sql`insert into board_posts (prompt_id, parent_id, resident_id, body) values (${promptId}, ${parentId}, ${null}, ${body})`;
  refresh();
  back(ADMIN, parentId ? `p-${parentId}` : `q-${promptId}`, "ok", "Posted as CTR Team.");
}
