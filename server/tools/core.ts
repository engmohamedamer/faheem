import { AWAITING_USER, type Approvals } from '../approvals.ts';
import { obj, str, type Tool } from './registry.ts';

// Tools that shape the conversation itself: visible plans and the approval gate.
export function coreTools(approvals: Approvals): Tool[] {
  return [
    {
      name: 'confirm_action',
      description: 'نفّذ الأفعال المقترحة (إيميل، معاد...) بعد ما المستخدم رد على سؤالك ووافق بصوته. متنادهاش في نفس الدور اللي سألت فيه، ولا على موافقة قالها قبل الاقتراح. ابعت كل الـ action_ids اللي وافق عليها مرة واحدة، وبعد ما ترجع قول جملة تأكيد واحدة. السيرفر بيتأكد إن المستخدم نفسه قال موافق بعد الاقتراح؛ لو لأ، هيرفض.',
      parameters: obj({ action_ids: { type: 'array', items: { type: 'string' }, description: 'أرقام الـ actions زي A-1a2b3c' } }, ['action_ids']),
      handler: async (a) => {
        const ids: string[] = Array.isArray(a.action_ids) ? a.action_ids : a.action_id ? [a.action_id] : [];
        if (!ids.length) return { error: 'ابعت action_ids' };
        const results = [];
        for (const id of ids) results.push({ id, ...(await approvals.approveByVoice(id)) });
        // nothing ran because the user has not answered yet: the bridge keeps Faheem quiet until he speaks
        if (!results.some(r => r.ok) && results.some(r => (r as any).code === AWAITING_USER)) return { results, await_user: true };
        return { results };
      },
    },
    {
      name: 'cancel_action',
      description: 'الغي فعل مقترح لسه ما اتنفذش لما المستخدم يرفضه أو يغير رأيه.',
      parameters: obj({ action_id: str('رقم الـ action') }, ['action_id']),
      handler: async (a) => ({ cancelled: approvals.reject(a.action_id, 'voice') }),
    },
    {
      name: 'pending_actions',
      description: 'الأفعال اللي مستنية موافقة دلوقتي.',
      parameters: obj({}),
      handler: async () => approvals.pending().map(x => ({ id: x.id, kind: x.kind, summary: x.summary })),
    },
  ];
}
