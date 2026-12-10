// A tool is a function the voice model can call. Handlers run on the server only.

export interface ToolCtx {
  /** push a UI event to the connected browser (cards, plan steps, approvals) */
  ui: (event: string, data: unknown) => void;
}

export interface Tool {
  name: string;
  description: string;
  parameters: Record<string, unknown>; // JSON Schema
  handler: (args: any, ctx: ToolCtx) => Promise<unknown>;
  /** UI-only tools: the model does not wait for them and their result triggers no speech */
  silent?: boolean;
  /** callable from the server (e.g. by propose_actions) but not offered to the model directly */
  hidden?: boolean;
}

export class Registry {
  private tools = new Map<string, Tool>();
  add(...t: Tool[]) { for (const x of t) this.tools.set(x.name, x); return this; }
  list() { return [...this.tools.values()]; }
  declarations() {
    return this.list().filter(t => !t.hidden).map(t => ({ name: t.name, description: t.description, parametersJsonSchema: t.parameters, ...(t.silent ? { behavior: 'NON_BLOCKING' } : {}) }));
  }
  isSilent(name: string) { return Boolean(this.tools.get(name)?.silent); }
  async call(name: string, args: any, ctx: ToolCtx): Promise<unknown> {
    const t = this.tools.get(name);
    if (!t) return { error: `مفيش أداة اسمها ${name}` };
    try { return await t.handler(args ?? {}, ctx); }
    catch (e: any) { return { error: String(e?.message ?? e) }; }
  }
}

export const obj = (properties: Record<string, unknown>, required: string[] = []) => ({ type: 'object', properties, required });
export const str = (description: string, extra: Record<string, unknown> = {}) => ({ type: 'string', description, ...extra });
export const num = (description: string) => ({ type: 'number', description });
