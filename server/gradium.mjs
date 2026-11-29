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

// One Gradium REST TTS request. Some voices reject style settings, so a 400/422
// is retried once with the same voice and no settings. Returns the open
// response: callers either read it whole or stream its body.
async function requestSpeech({ text, voiceId, style, coach, outputFormat, signal }) {
  const cleanText = normalizeSpeechText(text);
  if (!cleanText) throw ttsError("Provide text to synthesize.", 400);
  const apiKey = process.env.GRADIUM_API_KEY;
  if (!apiKey) throw ttsError("Voice service is not configured.", 503);

  const resolved = resolveVoice({ voiceId, style, coach });
  const format = Object.hasOwn(FORMAT_CONTENT_TYPES, outputFormat) ? outputFormat : "wav";
  const startedAt = Date.now();
  const send = (withConfig) =>
    fetch(`${GRADIUM_API_BASE}/speech/tts`, {
      method: "POST",
      redirect: "error",
      signal,
      headers: { "x-api-key": apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        text: cleanText,
        voice_id: resolved.voiceId,
        model_name: "default",
        output_format: format,
        only_audio: true,
        ...(withConfig ? { json_config: resolved.config } : {}),
      }),
    });

  let res = await send(true);
  if (res.status === 400 || res.status === 422) {
    await res.body?.cancel().catch(() => {});
    res = await send(false);
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw ttsError("Voice synthesis failed.", res.status === 429 ? 429 : 502);
  }
  const declaredLength = Number(res.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > MAX_AUDIO_BYTES) {
    await res.body?.cancel().catch(() => {});
    throw ttsError("Synthesized audio exceeded size limit.", 502);
  }
  return { res, resolved, format, startedAt };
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
} = {}) {
  const { res, resolved, format, startedAt } = await requestSpeech({
    text,
    voiceId,
    style,
    coach,
    outputFormat,
    signal: AbortSignal.timeout(20000),
  });
  const audio = Buffer.from(await res.arrayBuffer());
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
  // Time to first byte is short; a whole 600-character reply can take ~20 s.
  const firstByte = setTimeout(abort, 10000);
  const total = setTimeout(abort, 60000);
  const cleanup = () => {
    clearTimeout(firstByte);
    clearTimeout(total);
    signal?.removeEventListener("abort", abort);
  };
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
