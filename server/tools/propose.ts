import type { Registry, Tool } from './registry.ts';
import { obj, str, num } from './registry.ts';

// One call for every consequential action Faheem wants to take in a turn ("reply to Ahmed AND book it"),
// so the user gets one approval sheet and Faheem asks one question, instead of talking after each proposal.
const KIND_TO_TOOL: Record<string, string> = { email: 'propose_email', event: 'propose_event', move: 'propose_move_event', cancel: 'propose_cancel_event' };

export function proposeTool(registry: Registry): Tool {
  return {
    name: 'propose_actions',
    description: 'اقترح كل الأفعال اللي ليها أثر في call واحد: إيميل (email)، معاد جديد (event)، نقل معاد (move)، إلغاء معاد (cancel). مفيش حاجة بتتنفذ قبل موافقة المستخدم. بعدها اسأله سؤال واحد قصير.',
    parameters: obj({
      actions: {
        type: 'array',
        items: obj({
          kind: str('email | event | move | cancel', { enum: ['email', 'event', 'move', 'cancel'] }),
          to: str('email: المرسل إليه'), cc: str('email: cc'), subject: str('email: الموضوع'), body: str('email: النص كامل'), reply_to_id: str('email: id الإيميل اللي بنرد عليه'),
          title: str('event: العنوان'), start: str('event: YYYY-MM-DDTHH:MM'), duration_minutes: num('event/move: المدة بالدقايق'),
          attendees: { type: 'array', items: { type: 'string' }, description: 'event: إيميلات المدعوين' }, description: str('event: تفاصيل'), location: str('event: المكان'),
          event_id: str('move/cancel: id المعاد'), new_start: str('move: YYYY-MM-DDTHH:MM'),
        }, ['kind']),
      },
    }, ['actions']),
    handler: async (a, ctx) => {
      const out = [];
      for (const item of a.actions ?? []) {
        const tool = KIND_TO_TOOL[item.kind];
        if (!tool) { out.push({ kind: item.kind, error: 'نوع مش معروف' }); continue; }
        out.push({ kind: item.kind, ...(await registry.call(tool, item, ctx) as object) });
      }
      return { proposals: out, status: 'لسه ما اتنفذش ولا حاجة', next: 'قول «جهزت» (مش «بعت» ولا «حجزت»)، واسأل سؤال واحد قصير زي «أبعته وأحجزه؟». وبعدين اسكت واستنى رده؛ متناديش confirm_action في نفس الدور. لما يرد ويوافق نادي confirm_action بكل الـ action_ids دي.' };
    },
  };
}
