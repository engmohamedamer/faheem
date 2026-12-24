import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { obj, type Tool } from './registry.ts';

const run = promisify(execFile);

// Read-only: Faheem reads his own development state. Only `yallaflow snapshot --json` and `git log`
// run here, through execFile with a timeout. Nothing writes to YallaFlow or Git.
export const READ_ONLY_COMMANDS = [['yallaflow', 'snapshot', '--json'], ['git', 'log']] as const;

/** On Windows npm installs the CLI as yallaflow.cmd, which only cmd.exe can start. The command is a constant: no input reaches it. */
export function snapshotCommand(platform: string = process.platform): [string, string[]] {
  return platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', 'yallaflow snapshot --json']] : ['yallaflow', ['snapshot', '--json']];
}

export interface Progress {
  project: string; completion: number; counts: Record<string, number>;
  done: Item[]; inProgress: Item[]; waiting: Item[]; notStarted: Item[];
  commits: { hash: string; subject: string; when: string }[];
  generatedAt: string;
}
interface Item { id: string; title: string; stage: string; completion: number; next?: string; verified?: string }

export function summarize(snap: any, commits: Progress['commits']): Progress {
  const items: any[] = snap.items ?? [];
  const pick = (i: any): Item => ({
    id: i.id, title: i.title, stage: i.stage, completion: i.completion ?? 0,
    ...(i.nextAction ? { next: typeof i.nextAction === 'string' ? i.nextAction : i.nextAction.label ?? i.nextAction.command } : {}),
    ...(i.latestVerification ? { verified: i.latestVerification.result ?? i.latestVerification.status } : {}),
  });
  const by = (f: (i: any) => boolean) => items.filter(f).map(pick);
  return {
    project: snap.project?.name ?? '',
    completion: snap.completion ?? 0,
    counts: snap.counts ?? {},
    done: by(i => i.state === 'done'),
    inProgress: by(i => i.state === 'active' || i.state === 'fail'),
    waiting: by(i => i.state === 'you' || i.state === 'paused' || i.state === 'held'),
    notStarted: by(i => i.state === 'new'),
    commits,
    generatedAt: snap.generatedAt,
  };
}

export async function readProgress(projectDir: string): Promise<Progress> {
  const opts = { cwd: projectDir, timeout: 15000, maxBuffer: 8 << 20 };
  const [snap, log] = await Promise.all([
    // cmd.exe would otherwise prefer a yallaflow.cmd lying in the project folder over the installed one
    run(...snapshotCommand(), { ...opts, env: { ...process.env, NoDefaultCurrentDirectoryInExePath: '1' } }),
    run('git', ['log', '-8', '--format=%h%x09%s%x09%cr'], opts).catch(() => ({ stdout: '' })),
  ]);
  const commits = log.stdout.trim().split('\n').filter(Boolean).map(l => { const [hash, subject, when] = l.split('\t'); return { hash, subject, when }; });
  return summarize(JSON.parse(snap.stdout), commits);
}

export function yallaflowTools(projectDir: string): Tool[] {
  return [{
    name: 'development_status',
    description: 'حالة تطوير فهيم نفسه من YallaFlow (قراءة فقط): إيه اللي خلص، إيه اللي شغالين عليه، إيه اللي لسه، وآخر commits. استخدمها لما يتسأل «وصلنا لفين في تطويرك؟».',
    parameters: obj({}),
    handler: async (_a, ctx) => {
      const p = await readProgress(projectDir);
      ctx.ui('progress', p);
      return {
        completion_percent: p.completion,
        done: p.done.map(i => i.title),
        in_progress: p.inProgress.map(i => `${i.title} (${i.stage})`),
        waiting_for_user: p.waiting.map(i => i.title),
        not_started: p.notStarted.map(i => i.title),
        recent_commits: p.commits.slice(0, 5).map(c => `${c.subject} — ${c.when}`),
        note: 'العناوين إنجليزي؛ قولها بالمصري باختصار.',
      };
    },
  }];
}
