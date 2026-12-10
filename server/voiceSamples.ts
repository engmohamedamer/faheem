import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { config, VOICES } from './config.ts';

// A short sample of each voice for «استوديو الشخصية». It is generated only when the user asks to hear that
// voice, then kept on disk (under the data directory, outside the repository) and never generated again,
// so previewing does not cost a Gemini session each time.

export const SAMPLE_TEXT = 'أهلًا، أنا فهيم. ده صوتي، لو عجبك احفظه.';
export const SAMPLE_RATE = 24000;

/** Produces 24 kHz mono PCM16 for one voice. */
export type SampleGenerator = (voice: string) => Promise<Buffer>;

export function pcmToWav(pcm: Buffer, rate = SAMPLE_RATE): Buffer {
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length, 4); h.write('WAVE', 8);
  h.write('fmt ', 12); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write('data', 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}

export class UnknownVoiceError extends Error {}

export class VoiceSamples {
  private inflight = new Map<string, Promise<Buffer>>();
  constructor(private dir: string, private generate: SampleGenerator) {}

  file(voice: string) {
    // only known names ever reach the file system
    if (!(VOICES as readonly string[]).includes(voice)) throw new UnknownVoiceError(voice);
    return path.join(this.dir, `${voice}.wav`);
  }

  has(voice: string) { return existsSync(this.file(voice)); }

  /** The WAV for a voice: from disk, or generated once (concurrent callers share the same generation). */
  async get(voice: string): Promise<Buffer> {
    const f = this.file(voice);
    if (existsSync(f)) return readFileSync(f);
    const running = this.inflight.get(voice);
    if (running) return running;
    const p = (async () => {
      const pcm = await this.generate(voice);
      if (!pcm.length) throw new Error('العينة طلعت فاضية');
      const wav = pcmToWav(pcm);
      mkdirSync(this.dir, { recursive: true, mode: 0o700 });
      // write then rename: a failed or interrupted write never leaves a broken sample behind
      const tmp = `${f}.${randomBytes(3).toString('hex')}.tmp`;
      try { writeFileSync(tmp, wav); renameSync(tmp, f); } catch (e) { rmSync(tmp, { force: true }); throw e; }
      return wav;
    })();
    this.inflight.set(voice, p);
    try { return await p; } finally { this.inflight.delete(voice); }
  }
}

/** Test mode: a short soft tone per voice, no network. */
export const fakeSampleGenerator: SampleGenerator = async (voice) => {
  const n = Math.round(SAMPLE_RATE * 0.6);
  const hz = 180 + (VOICES as readonly string[]).indexOf(voice) * 30;
  const pcm = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) pcm.writeInt16LE(Math.round(Math.sin(2 * Math.PI * hz * i / SAMPLE_RATE) * 6000 * Math.sin(Math.PI * i / n)), i * 2);
  return pcm;
};

/** Real mode: one short Live session with the conversation model and this voice, closed as soon as the sentence ends. */
export function liveSampleGenerator(opts: { apiKey: string; model: string; timeoutMs?: number }): SampleGenerator {
  return async (voice) => {
    if (!opts.apiKey) throw new Error('GEMINI_API_KEY مش موجود، فمش هقدر أولّد عينة للصوت ده.');
    const { GoogleGenAI, Modality } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey: opts.apiKey, httpOptions: { apiVersion: 'v1beta' } });
    const chunks: Buffer[] = [];
    let session: any;
    let finished = false;
    try {
      return await new Promise<Buffer>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('توليد العينة أخد وقت طويل')), opts.timeoutMs ?? 20000);
        const done = (e?: Error) => { finished = true; clearTimeout(timer); e ? reject(e) : resolve(Buffer.concat(chunks)); };
        let started = false;
        const say = () => {
          if (started || !session) return; started = true;
          session.sendClientContent({ turns: [{ role: 'user', parts: [{ text: `قول الجملة دي بالظبط بصوتك ومتزودش ولا كلمة: ${SAMPLE_TEXT}` }] }], turnComplete: true });
        };
        let ready = false;
        ai.live.connect({
          model: opts.model,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } },
            systemInstruction: 'إنت «فهيم». مهمتك الوحيدة هنا إنك تقول الجملة اللي هتتبعت لك بالظبط، بمصري طبيعي.',
          },
          callbacks: {
            onmessage: (m: any) => {
              if (m.setupComplete) { ready = true; say(); }
              for (const p of m.serverContent?.modelTurn?.parts ?? []) if (p.inlineData?.data) chunks.push(Buffer.from(p.inlineData.data, 'base64'));
              if (m.serverContent?.turnComplete) done();
            },
            onerror: (e: any) => done(new Error(String(e?.message ?? 'live error'))),
            onclose: () => { if (!chunks.length) done(new Error('الجلسة اتقفلت قبل العينة')); },
          },
        }).then(s => { session = s; if (finished) { try { s.close(); } catch {} } else if (ready) say(); }, e => done(e));
      });
    } finally { try { session?.close(); } catch {} }
  };
}

/** Where samples live: the data directory, with a separate folder in test mode so fake tones never pass as real voices. */
export function samplesDir(fake: boolean) {
  return path.join(config.dataDir, fake ? 'voice-samples-test' : 'voice-samples');
}
