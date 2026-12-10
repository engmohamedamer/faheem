import type { GoogleAuth } from '../google/oauth.ts';
import type { Approvals } from '../approvals.ts';
import { config } from '../config.ts';
import { obj, str, num, type Tool } from './registry.ts';

const GM = 'https://gmail.googleapis.com/gmail/v1/users/me';

const header = (m: any, name: string) => m.payload?.headers?.find((h: any) => h.name.toLowerCase() === name.toLowerCase())?.value ?? '';
const b64d = (s: string) => Buffer.from(s, 'base64url').toString('utf8');

export function htmlToText(html: string) {
  return html.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, '').replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
}

export function bodyText(payload: any): string {
  const flat: any[] = [];
  const walk = (p: any) => { if (!p) return; flat.push(p); (p.parts ?? []).forEach(walk); };
  walk(payload);
  const plain = flat.find(p => p.mimeType === 'text/plain' && p.body?.data);
  if (plain) return b64d(plain.body.data).trim();
  const html = flat.find(p => p.mimeType === 'text/html' && p.body?.data);
  return html ? htmlToText(b64d(html.body.data)) : '';
}

/** Drop quoted history ("On ... wrote:" and > lines) so summaries focus on the new text. */
export const stripQuoted = (t: string) => t.split(/\n(?:On .{5,200} wrote:|في .{5,200} كتب:|-----Original Message-----)/)[0].split('\n').filter(l => !l.startsWith('>')).join('\n').trim();

const encWord = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`);

export function buildMime(p: { to: string; cc?: string; subject: string; body: string; from?: string; inReplyTo?: string; references?: string }) {
  const lines = [
    ...(p.from ? [`From: ${p.from}`] : []),
    `To: ${p.to}`, ...(p.cc ? [`Cc: ${p.cc}`] : []),
    `Subject: ${encWord(p.subject)}`,
    ...(p.inReplyTo ? [`In-Reply-To: ${p.inReplyTo}`, `References: ${[p.references, p.inReplyTo].filter(Boolean).join(' ')}`] : []),
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset="UTF-8"', 'Content-Transfer-Encoding: base64', '',
    Buffer.from(p.body).toString('base64').replace(/.{76}/g, '$&\r\n'),
  ];
  return Buffer.from(lines.join('\r\n')).toString('base64url');
}

const addrs = (s: string) => (s.match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) ?? []).map(a => a.toLowerCase());

export function gmailTools(g: GoogleAuth, approvals: Approvals): Tool[] {
  const summary = (m: any) => ({
    id: m.id, thread_id: m.threadId, from: header(m, 'From'), subject: header(m, 'Subject'), date: header(m, 'Date'),
    unread: (m.labelIds ?? []).includes('UNREAD'), snippet: m.snippet,
  });

  approvals.register('send_email', async (p) => {
    const blocked = config.safeRecipients.length ? [...addrs(p.to), ...addrs(p.cc ?? '')].filter(a => !config.safeRecipients.includes(a)) : [];
    if (blocked.length) throw new Error(`مش مسموح الإرسال لـ ${blocked.join(', ')} (FAHEEM_SAFE_RECIPIENTS)`);
    const r = await g.api(`${GM}/messages/send`, { method: 'POST', body: JSON.stringify({ raw: buildMime(p), ...(p.thread_id ? { threadId: p.thread_id } : {}) }) });
    return { summary: `اتبعت الإيميل لـ ${p.to}: «${p.subject}»`, link: `https://mail.google.com/mail/u/0/#all/${r.threadId ?? r.id}`, data: { id: r.id } };
  });

  return [
    {
      name: 'email_search',
      description: 'دوّر في Gmail الحقيقي. query بصيغة Gmail، مثلًا: «is:unread newer_than:2d» أو «from:ahmed deadline». الافتراضي: الإيميلات الجديدة في الـ inbox.',
      parameters: obj({ query: str('Gmail search query'), max: num('أقصى عدد (افتراضي 8)') }),
      handler: async (a, ctx) => {
        const q = new URLSearchParams({ q: a.query || 'in:inbox newer_than:3d', maxResults: String(Math.min(20, a.max || 8)) });
        const list = await g.api(`${GM}/messages?${q}`);
        const msgs = await Promise.all((list.messages ?? []).map((m: any) => g.api(`${GM}/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`)));
        const out = msgs.map(summary);
        ctx.ui('inbox', { query: q.get('q'), messages: out });
        return out.length ? out : { found: 0 };
      },
    },
    {
      name: 'email_read',
      description: 'اقرا إيميل كامل (النص بس، من غير الرسايل القديمة المقتبسة).',
      parameters: obj({ id: str('id الإيميل من email_search') }, ['id']),
      handler: async (a, ctx) => {
        const m = await g.api(`${GM}/messages/${a.id}?format=full`);
        const text = stripQuoted(bodyText(m.payload)).slice(0, 6000);
        const s = summary(m);
        ctx.ui('email', { ...s, text });
        return { ...s, message_id_header: header(m, 'Message-ID'), references: header(m, 'References'), reply_to: header(m, 'Reply-To') || s.from, text };
      },
    },
    {
      name: 'propose_email', hidden: true,
      description: 'جهّز إيميل أو رد للإرسال. مش هيتبعت غير بعد موافقة المستخدم. للرد: ابعت reply_to_id (id الإيميل الأصلي) عشان يتبعت في نفس الـ thread. اكتب الإيميل بلغة ونبرة مناسبة للمرسل إليه.',
      parameters: obj({ to: str('الإيميل'), cc: str('cc'), subject: str('الموضوع'), body: str('نص الإيميل كامل'), reply_to_id: str('id الإيميل اللي بنرد عليه (اختياري)') }, ['to', 'subject', 'body']),
      handler: async (a) => {
        let extra: any = {};
        if (a.reply_to_id) {
          const m = await g.api(`${GM}/messages/${a.reply_to_id}?format=metadata&metadataHeaders=Message-ID&metadataHeaders=References&metadataHeaders=Subject`);
          const subj = header(m, 'Subject');
          extra = { thread_id: m.threadId, inReplyTo: header(m, 'Message-ID'), references: header(m, 'References'), subject: a.subject || (subj.startsWith('Re:') ? subj : `Re: ${subj}`) };
        }
        const p = { to: a.to, cc: a.cc, subject: a.subject, body: a.body, ...extra };
        const act = approvals.propose('send_email', `إيميل لـ ${a.to}: «${p.subject}»`, { ...p, preview: `لـ: ${a.to}${a.cc ? `\nCc: ${a.cc}` : ''}\nالموضوع: ${p.subject}\n\n${a.body}` });
        return { action_id: act.id, status: 'مستني موافقة المستخدم. اقراله ملخص قصير واسأله «أبعته؟».' };
      },
    },
    {
      name: 'save_draft',
      description: 'احفظ إيميل كـ draft في Gmail من غير إرسال (مش محتاج موافقة).',
      parameters: obj({ to: str('الإيميل'), subject: str('الموضوع'), body: str('النص') }, ['to', 'subject', 'body']),
      handler: async (a, ctx) => {
        const d = await g.api(`${GM}/drafts`, { method: 'POST', body: JSON.stringify({ message: { raw: buildMime(a) } }) });
        ctx.ui('draft', { to: a.to, subject: a.subject, body: a.body });
        return { saved: true, draft_id: d.id };
      },
    },
  ];
}
