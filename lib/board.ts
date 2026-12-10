import "server-only";
import { sql } from "./db";
import { getSettings } from "./data";

export type BoardPost = {
  id: string;
  prompt_id: string;
  parent_id: string | null;
  resident_id: string | null;
  body: string;
  hidden: boolean;
  created_at: Date;
  updated_at: Date;
  author: string;
  school: string | null;
  grade_band: string | null;
};
export type BoardPrompt = {
  id: string;
  question: string;
  details: string | null;
  created_at: Date;
  closed: boolean;
  emailed_at: Date | null;
  emailed_count: number | null;
  answers: (BoardPost & { replies: BoardPost[] })[];
};

export async function boardEnabled(): Promise<boolean> {
  return (await getSettings())["board.enabled"] === "true";
}

export async function boardIntro(): Promise<string> {
  return (await getSettings())["board.intro"] ?? "";
}

/** Every question with its answers and replies. Hidden posts are included only for admins. */
export async function loadBoard({ includeHidden }: { includeHidden: boolean }): Promise<BoardPrompt[]> {
  const prompts = await sql<Omit<BoardPrompt, "answers">[]>`select * from board_prompts order by created_at desc`;
  const posts = await sql<BoardPost[]>`
    select p.*,
      coalesce(case when r.id is null then 'CTR Team' else coalesce(nullif(trim(r.preferred_name), ''), r.first_name) || ' ' || r.last_name end, 'CTR Team') as author,
      r.school, r.grade_band
    from board_posts p left join residents r on r.id = p.resident_id
    where ${includeHidden} or not p.hidden
    order by p.created_at`;
  const replies = new Map<string, BoardPost[]>();
  for (const p of posts) if (p.parent_id) replies.set(p.parent_id, [...(replies.get(p.parent_id) ?? []), p]);
  return prompts.map((q) => ({
    ...q,
    answers: posts.filter((p) => p.prompt_id === q.id && !p.parent_id).map((p) => ({ ...p, replies: replies.get(p.id) ?? [] })),
  }));
}

/** The newest open question and whether this resident has answered it (for the dashboard card). */
export async function latestBoardQuestion(residentId: string): Promise<{ latest: string | null; answered: boolean }> {
  const [q] = await sql<{ id: string; question: string }[]>`select id, question from board_prompts where not closed order by created_at desc limit 1`;
  if (!q) return { latest: null, answered: false };
  const [a] = await sql`select 1 from board_posts where prompt_id = ${q.id} and resident_id = ${residentId} and parent_id is null`;
  return { latest: q.question, answered: !!a };
}
