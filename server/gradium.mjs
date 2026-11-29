// Gradium voice layer: REST text-to-speech with curated coach voice styles and
// short-lived browser WebSocket tokens.
// Docs: https://docs.gradium.ai/guides/text-to-speech-rest.md

const GRADIUM_API_BASE = "https://api.gradium.ai/api";
const MAX_AUDIO_BYTES = 10_000_000;

const FORMAT_CONTENT_TYPES = Object.freeze({
  wav: "audio/wav",
  opus: "audio/ogg",
  pcm: "audio/pcm",
  pcm_24000: "audio/pcm",
  pcm_16000: "audio/pcm",
});

export const VOICE_STYLES = [
  {
    id: "warm-direct",
    label: "Warm & Direct",
    description: "Confident, smooth, encouraging everyday coach voice",
    voiceId: "POBHtemksfWQbng0",
    voiceName: "Garrett",
    accent: "US",
    defaultSample: "Easy rhythm today. Let your shoulders drop and settle in.",
    config: { padding_bonus: 0.0, temp: 0.65 },
  },
  {
    id: "energetic-upbeat",
    label: "Upbeat & Bright",
    description: "High-tempo, lively endurance partner energy",
    voiceId: "NbpkqMVS3CJeq2j8",
    voiceName: "Zoey",
    accent: "US",
    defaultSample: "You've got great legs today! Let's build into a smooth negative split.",
    config: { padding_bonus: -0.4, temp: 0.75 },
  },
  {
    id: "calm-steady",
    label: "Calm & Steady",
    description: "Unhurried, attentive trail and recovery cadence",
    voiceId: "dME3IWyZBvmh1n1q",
    voiceName: "Toby",
    accent: "UK",
    defaultSample: "Breathe easy. Keep the effort conversational and enjoy the miles.",
    config: { padding_bonus: 0.35, temp: 0.6 },
  },
  {
    id: "crisp-analytical",
    label: "Crisp & Analytical",
    description: "Clear, measured pacing and heart-rate data insight",
    voiceId: "MsHBgVs7A2gIyIaY",
    voiceName: "Tamsin",
    accent: "UK",
    defaultSample: "Hold this effort for two more minutes, then we check the numbers.",
    config: { padding_bonus: 0.1, temp: 0.5 },
  },
  {
    id: "hype-sarge",
    label: "High-Energy Motivator",
    description: "Punchy, locked-in race-day hype that pushes you forward",
    voiceId: "_6Aslh2DxfmnRLmP",
    voiceName: "Russell",
    accent: "US",
    defaultSample: "Eyes up, drive the arms! You are stronger than the last kilometer.",
    config: { padding_bonus: -0.6, temp: 0.8 },
  },
  {
    id: "gentle-flow",
    label: "Soft & Reassuring",
    description: "Relaxed, gentle pacing for easy recovery runs",
    voiceId: "vjFyp2BcCyTlUmYb",
    voiceName: "Everly",
    accent: "US",
    defaultSample: "No rush at all. Just light feet and easy breathing.",
    config: { padding_bonus: 0.3, temp: 0.65 },
  },
  {
    id: "firm-direct",
    label: "Brisk & Direct",
    description: "Neat diction, structured splits, zero fluff",
    voiceId: "yk2FCQroF3f6O5Zg",
    voiceName: "Harvey",
    accent: "UK",
    defaultSample: "Five minutes warm-up, twenty minutes steady aerobic, five minutes cool-down.",
    config: { padding_bonus: -0.2, temp: 0.55 },
  },
  {
    id: "rich-close",
    label: "Warm & Conversational",
    description: "Full, close-mic presence for chatty long runs",
    voiceId: "7Qu2QSs0IjinH2yU",
    voiceName: "Elsie",
    accent: "UK",
    defaultSample: "Tell me how your legs feel right now and we'll adjust the loop together.",
    config: { padding_bonus: 0.0, temp: 0.7 },
  },
  {
    id: "gruff-bear",
    label: "Gruff & Dry",
    description: "Deep, gravelly, dry. Short sentences.",
    voiceId: "0rkPepm3KkWfeQYs",
    voiceName: "Fafnir",
    accent: "DE",
    defaultSample: "Less talking. More running.",
    // A German catalogue voice: English rewrite rules keep numbers in English.
    config: { padding_bonus: -0.2, temp: 0.6, rewrite_rules: "en" },
  },
];

const COACH_VOICE_MAP = {
  david: "warm-direct",
  gavid: "hype-sarge",
  nia: "energetic-upbeat",
  luca: "calm-steady",
  mei: "crisp-analytical",
  // Friendly style & legacy persona aliases
  "warm-coach": "warm-direct",
  energetic: "energetic-upbeat",
  steady: "calm-steady",
  spark: "energetic-upbeat",
  sarge: "hype-sarge",
  lab: "crisp-analytical",
};

const STYLE_BY_ID = new Map(VOICE_STYLES.map((s) => [s.id, s]));
const STYLE_BY_VOICE_ID = new Map(VOICE_STYLES.map((s) => [s.voiceId, s]));

export function listVoiceStyles() {
  return VOICE_STYLES.map(({ config, ...pub }) => pub);
}

export function resolveVoice({ voiceId, style, coach } = {}) {
  // 1. Direct Gradium voice_id (catalog or custom-designed vox_emb_/uid)
  if (typeof voiceId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(voiceId.trim())) {
    const cleanVoiceId = voiceId.trim();
    const matched = STYLE_BY_VOICE_ID.get(cleanVoiceId);
    // Strict allowlist for styleId so headers never reflect untrusted user input
    const allowedStyle =
      typeof style === "string" && STYLE_BY_ID.has(style.trim().toLowerCase())
        ? STYLE_BY_ID.get(style.trim().toLowerCase()).id
        : null;
    return {
      voiceId: cleanVoiceId,
      styleId: matched?.id || allowedStyle || "custom",
      config: matched?.config || { padding_bonus: 0.0, temp: 0.7 },
    };
  }
  // 2. Named voice style id (or alias)
  if (typeof style === "string") {
    const key = style.trim().toLowerCase();
    const preset = STYLE_BY_ID.get(key) || STYLE_BY_ID.get(COACH_VOICE_MAP[key]);
    if (preset) {
      return { voiceId: preset.voiceId, styleId: preset.id, config: preset.config };
    }
  }
  // 3. Coach object (a custom coach keeps its stored voice) or coach id/name lookup
  const coachVoiceId = typeof coach === "object" && coach?.gradiumVoiceId;
  if (typeof coachVoiceId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(coachVoiceId)) {
    const matched = STYLE_BY_VOICE_ID.get(coachVoiceId);
    const coachAllowedStyle =
      typeof coach.voiceStyle === "string" && STYLE_BY_ID.has(coach.voiceStyle)
        ? coach.voiceStyle
        : null;
    return {
      voiceId: coachVoiceId,
      styleId: matched?.id || coachAllowedStyle || "custom",
      config: matched?.config || { padding_bonus: 0.0, temp: 0.7 },
    };
  }
  const coachStyleHint =
    typeof coach === "object"
      ? coach?.voiceStyle || coach?.gradiumVoiceHint || coach?.id || coach?.name
      : coach;
  if (typeof coachStyleHint === "string") {
    const key = coachStyleHint.trim().toLowerCase();
    const mappedStyle = STYLE_BY_ID.get(key) || STYLE_BY_ID.get(COACH_VOICE_MAP[key]);
    if (mappedStyle) {
      return {
        voiceId: mappedStyle.voiceId,
        styleId: mappedStyle.id,
        config: mappedStyle.config,
      };
    }
  }
  const fallback = VOICE_STYLES[0];
  return { voiceId: fallback.voiceId, styleId: fallback.id, config: fallback.config };
}

/**
 * Clean markdown/emoji artifacts so TTS sounds completely natural when spoken aloud.
 */
function normalizeSpeechText(text) {
  return String(text || "")
    .replace(/[*_`~#]+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

// Sample rate of each raw PCM format (16-bit signed little-endian mono).
const PCM_RATES = Object.freeze({ pcm: 48000, pcm_24000: 24000, pcm_16000: 16000 });

function ttsError(message, status) {
  return Object.assign(new Error(message), { status });
}

// The voice service synthesizes only a couple of requests at once per key; a
// third concurrent request fails immediately. Queue them here (FIFO) so several
// runners at once all hear their replies, a little later instead of never.
const UPSTREAM_SLOTS = Math.max(1, Number(process.env.TTS_UPSTREAM_SLOTS) || 2);
const SLOT_WAIT_MS = 8000;
const BUSY = "David's voice is busy. The reply is in the chat.";
let slotsInUse = 0;
const slotQueue = [];

function abortError() {
  return Object.assign(new Error("Speech request cancelled."), { name: "AbortError", status: 499 });
}

/** Resolves with an idempotent release() once one of the upstream slots is free. */
export function acquireSpeechSlot(signal, waitMs = SLOT_WAIT_MS) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const grant = () => {
      slotsInUse += 1;
      let released = false;
      resolve(() => {
        if (released) return;
        released = true;
        slotsInUse -= 1;
        const next = slotQueue.shift();
        if (next) next.grant();
      });
    };
    if (slotsInUse < UPSTREAM_SLOTS && slotQueue.length === 0) return grant();
    const waiter = {
      grant: () => {
        clearTimeout(waiter.timer);
        signal?.removeEventListener("abort", waiter.cancel);
        grant();
      },
      cancel: () => {
        clearTimeout(waiter.timer);
        const index = slotQueue.indexOf(waiter);
        if (index >= 0) slotQueue.splice(index, 1);
        reject(abortError());
      },
    };
    waiter.timer = setTimeout(() => {
      const index = slotQueue.indexOf(waiter);
      if (index >= 0) slotQueue.splice(index, 1);
      signal?.removeEventListener("abort", waiter.cancel);
      reject(ttsError(BUSY, 503));
    }, waitMs);
    signal?.addEventListener("abort", waiter.cancel, { once: true });
    slotQueue.push(waiter);
  });
}

// One Gradium REST TTS request, holding an upstream slot. Some voices reject
// style settings, so a 400/422 is retried once without them; an immediate
// 429/5xx is retried once after a short pause. Returns the open response and
// the slot's release(): callers read the body (whole or streamed), then release.
// `timeoutMs` starts once the slot is held, so queueing does not eat into it.
async function requestSpeech({ text, voiceId, style, coach, outputFormat, signal, timeoutMs }) {
  const cleanText = normalizeSpeechText(text);
  if (!cleanText) throw ttsError("Provide text to synthesize.", 400);
  const apiKey = process.env.GRADIUM_API_KEY;
  if (!apiKey) throw ttsError("Voice service is not configured.", 503);

  const resolved = resolveVoice({ voiceId, style, coach });
  const format = Object.hasOwn(FORMAT_CONTENT_TYPES, outputFormat) ? outputFormat : "wav";
  const release = await acquireSpeechSlot(signal);
  const startedAt = Date.now();
  const fetchSignal = timeoutMs
    ? AbortSignal.any([AbortSignal.timeout(timeoutMs), ...(signal ? [signal] : [])])
    : signal;
  const isGerman = /[äöüß]|\b(ich|du|wir|und|der|die|das|ein|eine|nicht|ist|bist|dein|deine|lauf|laufen|puls|tempo|weiter|jetzt|hier|heute|bitte|danke|hallo|auf|mit|für)\b/i.test(cleanText);
  const jsonConfig = (withConfig) => {
    const base = { ...(resolved.config || {}) };
    if (isGerman && base.rewrite_rules === "en") delete base.rewrite_rules;
    if (withConfig) return Object.keys(base).length ? { json_config: base } : {};
    return base.rewrite_rules ? { json_config: { rewrite_rules: base.rewrite_rules } } : {};
  };
  let usedConfig = true;
  const send = (withConfig) => {
    usedConfig = withConfig;
    return fetch(`${GRADIUM_API_BASE}/speech/tts`, {
      method: "POST",
      redirect: "error",
      signal: fetchSignal,
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        text: cleanText,
        voice_id: resolved.voiceId,
        model_name: "default",
        output_format: format,
        only_audio: true,
        // Keep English number rewrite rules for English text on German voices,
        // but let German text pronounce numbers natively in German.
        ...jsonConfig(withConfig),
      }),
    });
  };
  const drop = (res) => res.body?.cancel().catch(() => {});

  try {
    let res = await send(true);
    if (res.status === 400 || res.status === 422) {
      await drop(res);
      res = await send(false);
    }
    if (res.status === 429 || res.status >= 500) {
      await drop(res);
      await new Promise((resolve) => setTimeout(resolve, 400));
      if (signal?.aborted) throw abortError();
      res = await send(usedConfig);
    }
    if (!res.ok) {
      await drop(res);
      throw ttsError("Voice synthesis failed.", res.status === 429 ? 429 : 502);
    }
    const declaredLength = Number(res.headers.get("content-length"));
    if (Number.isFinite(declaredLength) && declaredLength > MAX_AUDIO_BYTES) {
      await drop(res);
      throw ttsError("Synthesized audio exceeded size limit.", 502);
    }
    return { res, resolved, format, startedAt, release };
  } catch (error) {
    release();
    throw error;
  }
}

/**
 * Synthesize speech via Gradium REST TTS (`POST /api/speech/tts`, `only_audio: true`).
 * Returns `{ audio: Buffer, contentType: string, voiceId: string, styleId: string, latencyMs: number }`.
 */
export async function synthesizeSpeech({
  text,
  voiceId,
  style,
  coach,
  outputFormat = "wav",
  signal,
} = {}) {
  // `signal`: the client went away (api/tts.js ties it to the request's close).
  const { res, resolved, format, startedAt, release } = await requestSpeech({
    text,
    voiceId,
    style,
    coach,
    outputFormat,
    signal,
    timeoutMs: 20000,
  });
  let audio;
  try {
    audio = Buffer.from(await res.arrayBuffer());
  } finally {
    release();
  }
  if (!audio.length || audio.length > MAX_AUDIO_BYTES) {
    throw ttsError("Voice synthesis returned invalid audio.", 502);
  }

  // Strictly derive contentType from allowlisted output format (never reflect upstream header)
  const contentType = FORMAT_CONTENT_TYPES[format];

  return {
    audio,
    contentType,
    voiceId: resolved.voiceId,
    styleId: resolved.styleId,
    latencyMs: Date.now() - startedAt,
  };
}

/**
 * Stream speech as raw 16-bit mono PCM while it is still being synthesized.
 * The first bytes arrive in about 0.2 s instead of after the whole reply
 * (~4 s for 160 characters), so the browser starts playing almost at once.
 * Resolves once the upstream response has started; `chunks()` yields Buffers
 * and stops at MAX_AUDIO_BYTES. `signal` aborts the upstream request.
 */
export async function streamSpeech({ text, voiceId, style, coach, outputFormat = "pcm_24000", signal } = {}) {
  const format = Object.hasOwn(PCM_RATES, outputFormat) ? outputFormat : "pcm_24000";
  const upstream = new AbortController();
  const abort = () => upstream.abort();
  signal?.addEventListener("abort", abort, { once: true });
  // Queueing (up to 8 s) plus time to first byte; a whole 600-character reply can take ~20 s.
  const firstByte = setTimeout(abort, 20000);
  const total = setTimeout(abort, 70000);
  let release = () => {};
  const cleanup = () => {
    clearTimeout(firstByte);
    clearTimeout(total);
    signal?.removeEventListener("abort", abort);
    release();
  };
  // A client that disconnects before reading frees the slot too.
  upstream.signal.addEventListener("abort", cleanup, { once: true });
  let started;
  try {
    started = await requestSpeech({ text, voiceId, style, coach, outputFormat: format, signal: upstream.signal });
  } catch (error) {
    cleanup();
    if (upstream.signal.aborted && !error.status) throw ttsError("Voice synthesis timed out.", 504);
    throw error;
  }
  clearTimeout(firstByte);
  const { res, resolved, startedAt } = started;
  release = started.release;
  if (upstream.signal.aborted) cleanup();
  async function* chunks() {
    let sent = 0;
    try {
      for await (const chunk of res.body) {
        const buffer = Buffer.from(chunk);
        sent += buffer.length;
        if (sent > MAX_AUDIO_BYTES) break;
        yield buffer;
      }
    } finally {
      cleanup();
      upstream.abort();
    }
  }
  return {
    chunks,
    contentType: FORMAT_CONTENT_TYPES[format],
    sampleRate: PCM_RATES[format],
    voiceId: resolved.voiceId,
    styleId: resolved.styleId,
    latencyMs: Date.now() - startedAt,
    abort,
  };
}

/**
 * Write a streamed speech result to a Node response (dev server and Express).
 * Headers go out before the first audio byte; a failure after that ends the
 * response early, which the browser treats as the end of the reply.
 */
export async function pipeSpeech(result, res) {
  res.writeHead(200, {
    "Content-Type": `${result.contentType}; rate=${result.sampleRate}`,
    "Cache-Control": "no-store",
    "X-Audio-Sample-Rate": String(result.sampleRate),
    "X-Gradium-Voice-Id": result.voiceId,
    "X-Gradium-Style-Id": result.styleId,
    "X-Gradium-Latency-Ms": String(result.latencyMs),
  });
  res.flushHeaders?.();
  const onClose = () => result.abort();
  res.on("close", onClose);
  try {
    for await (const chunk of result.chunks()) {
      if (res.destroyed) break;
      if (!res.write(chunk)) await new Promise((resolve) => res.once("drain", resolve));
    }
  } catch {
    // Upstream broke off mid-reply: end with what was already sent.
  } finally {
    res.off("close", onClose);
    if (!res.destroyed) res.end();
  }
}

/**
 * Mint a short-lived Gradium browser WebSocket token (never exposes GRADIUM_API_KEY).
 */
export async function createGradiumToken() {
  const apiKey = process.env.GRADIUM_API_KEY;
  if (!apiKey) {
    throw Object.assign(new Error("Voice service is not configured."), { status: 503 });
  }
  const res = await fetch(`${GRADIUM_API_BASE}/api-keys/token`, {
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "x-api-key": apiKey },
  });
  if (!res.ok) {
    throw Object.assign(new Error("Could not mint voice session token."), { status: 502 });
  }
  return await res.json();
}
