import { spawn } from 'node:child_process';
import type { Approvals } from '../approvals.ts';
import { obj, str, num, type Tool } from './registry.ts';

// Opens tabs in the user's default browser. The server runs on the user's own machine, so it asks the
// system to open the link; a page script would be stopped by the pop-up blocker.
// A link can carry private data out or lead to a harmful page (e.g. one planted in an email), so only
// home pages, sources of the last search, and Google / YouTube searches open without approval.

export interface Source { title: string; url: string }
export type Opener = (url: string) => Promise<void>;

/** A plain http(s) link, normalized; null for anything else (files, scripts, app links, user:pass@ links). */
export function webUrl(input: unknown): URL | null {
  const s = String(input ?? '').trim();
  if (/[\s\\]/.test(s)) return null;
  const full = /^https?:\/\//i.test(s) ? s : /^[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+([/?#:].*)?$/u.test(s) ? `https://${s}` : null;
  if (!full) return null;
  try {
    const u = new URL(full);
    return u.username || u.password ? null : u;
  } catch { return null; }
}

/** direct: a short public home page, which has no room to carry data out. */
export function classifyUrl(input: unknown): { url: string; host: string; direct: boolean } | null {
  const u = webUrl(input);
  if (!u) return null;
  const host = u.hostname.replace(/^www\./, '');
  const isPublic = host.includes('.') && !/^[\d.]+$/.test(host) && !host.startsWith('[') && !/\.(local|internal|localhost)$/.test(host);
  const direct = isPublic && u.pathname === '/' && !u.search && !u.hash && !u.port && host.length <= 40 && host.split('.').length <= 3;
  return { url: u.href, host, direct };
}

/** The sources of the latest search, so «افتح أول نتيجة» works by number. */
export class Sources {
  private list: Source[] = [];
  set(list: Source[]) { this.list = list.flatMap(s => { const u = webUrl(s.url); return u ? [{ title: s.title, url: u.href }] : []; }); }
  all() { return this.list; }
  get(n: number) { return this.list[n - 1]; }
  has(url: string) { return this.list.some(s => s.url === url); }
}

export function searchUrl(q: string, on?: string): string {
  const youtube = on === 'youtube';
  const u = new URL(youtube ? 'https://www.youtube.com/results' : 'https://www.google.com/search');
  u.searchParams.set(youtube ? 'search_query' : 'q', q);
  return u.href;
}

/** No shell: the link is a single argument, so nothing in it can run as a command. */
export function openCommand(url: string, platform: string = process.platform): [string, string[]] {
  if (platform === 'win32') return ['rundll32.exe', ['url.dll,FileProtocolHandler', url]];
  return [platform === 'darwin' ? 'open' : 'xdg-open', [url]];
}

export const openInBrowser: Opener = (url) => new Promise((resolve, reject) => {
  const [cmd, args] = openCommand(url);
  const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
  p.once('error', reject);
  p.once('spawn', () => { p.unref(); resolve(); });
});

export function browserTools(approvals: Approvals, sources: Sources, open: Opener = openInBrowser): Tool[] {
  approvals.register('open_tab', async (p) => {
    const c = classifyUrl(p.url);
    if (!c) throw new Error('اللينك ده مش لينك موقع عادي.');
    await open(c.url);
    return { summary: `اتفتح: ${c.host}` };
  }, ['افتح', 'افتحه', 'افتحها', 'افتحهم']);

  return [{
    name: 'open_tab',
    description: 'افتح tab جديدة في متصفح المستخدم، بس لما المستخدم نفسه يطلب. ابعت حاجة واحدة: url لموقع، أو search لصفحة نتايج بحث، أو source لرقم مصدر من آخر بحث. متخمنش لينك صفحة جوه موقع: استخدم search بداله.',
    parameters: obj({
      url: str('لينك الموقع، زي youtube.com'),
      search: str('كلمات البحث لصفحة نتايج'),
      search_on: str('google (الأساسي) أو youtube', { enum: ['google', 'youtube'] }),
      source: num('رقم المصدر في آخر بحث، من 1'),
    }),
    handler: async (a) => {
      if (a.source != null) {
        const s = sources.get(Number(a.source));
        if (!s) return { error: 'مفيش مصدر بالرقم ده من آخر بحث.' };
        await open(s.url);
        return { opened: true, title: s.title };
      }
      const q = String(a.search ?? '').trim();
      if (q) {
        await open(searchUrl(q, a.search_on));
        return { opened: true, search: q };
      }
      const c = classifyUrl(a.url);
      if (!c) return { error: 'ده مش لينك موقع عادي (http أو https)، فمينفعش أفتحه.' };
      if (c.direct || sources.has(c.url)) { await open(c.url); return { opened: true, site: c.host }; }
      const act = approvals.propose('open_tab', `أفتح لينك من ${c.host}`, { url: c.url, preview: c.url });
      return { opened: false, action_id: act.id, next: 'اللينك لسه ما اتفتحش. قول اسم الموقع واسأل «أفتحه؟» واسكت لحد ما يرد. لما يوافق نادي confirm_action بالرقم ده.' };
    },
  }];
}
