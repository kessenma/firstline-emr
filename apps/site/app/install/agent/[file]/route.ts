// firstline.care/install/agent/<task>.md: the general prompt for each task, as plain markdown.
// Written at build time from @firstline/shared/agent-prompts (the same builder Admin → Server
// Setup uses), so the static export holds one file per task and nothing is kept in git.

import { AGENT_TASKS, agentPrompt, agentTask } from '@firstline/shared/agent-prompts';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return AGENT_TASKS.map((t) => ({ file: `${t.id}.md` }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const task = agentTask(file.replace(/\.md$/, ''));
  if (!task) return new Response('Not found\n', { status: 404 });
  return new Response(agentPrompt(task.id), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}
