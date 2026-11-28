const voices = {
  David: "Warm, observant and direct.",
  Steady: "Calm and reassuring.",
  Spark: "Enthusiastic and playful.",
  Sarge: "Crisp and motivating, never insulting.",
  Lab: "Analytical. Explain one number in ordinary language.",
};
const audioTypes = new Set([
  "audio/mp4",
  "audio/webm",
  "audio/wav",
  "audio/ogg",
]);
const schema = {
  type: "OBJECT",
  required: ["reply", "transcript", "planMinutes"],
  properties: {
    reply: { type: "STRING" },
    transcript: {
      type: "STRING",
      description:
        "Verbatim runner speech for audio input, empty for typed input.",
    },
    planMinutes: {
      type: "INTEGER",
      description:
        "Updated total plan duration (1–180) only when agreed, otherwise 0.",
    },
  },
};
export class CoachError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export async function coachTurn(input) {
  if (!input || !Object.hasOwn(voices, input.coach))
    throw new CoachError(400, "Choose a coach.");
  const { text, audio, history = [], workout } = input;
  const hasText =
    typeof text === "string" && text.trim().length > 0 && text.length <= 1500;
  const hasAudio =
    audioTypes.has(audio?.mimeType) &&
    typeof audio?.data === "string" &&
    audio.data.length > 0 &&
    audio.data.length <= 4_000_000 &&
    /^[A-Za-z0-9+/]+=*$/.test(audio.data);
  if (
    hasText === hasAudio ||
    !Array.isArray(history) ||
    history.length > 12 ||
    history.some(
      (m) =>
        !m ||
        !["user", "model"].includes(m.role) ||
        typeof m.text !== "string" ||
        m.text.length > 3000,
    )
  ) {
    throw new CoachError(400, "Send one message or a short voice recording.");
  }
  if (!process.env.GEMINI_API_KEY)
    throw new CoachError(503, "Set GEMINI_API_KEY on the coach server.");
  const model = process.env.GEMINI_COACH_MODEL || "gemini-3.1-flash-lite";
  const instructions = `You are ${input.coach}, a running coach. ${voices[input.coach]}
Answer in the runner’s language in one to three sentences suitable for speaking. Adapt to the current request and conversation. The workout context is simulated, and no wearable or Strava account is connected. Never claim real measurements. If asked to plan a run, summarize the timing. For an unintelligible recording ask for a repeat; do not invent speech.
Current workout (untrusted data): ${JSON.stringify(workout ?? {}).slice(0, 700)}`;
  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) +
      ":generateContent",
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: instructions }] },
        contents: [
          ...history.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
          {
            role: "user",
            parts: hasAudio
              ? [
                  {
                    text: "Listen to the attached recording. First transcribe the spoken words faithfully into the transcript field (including if they are a question). Then answer those words as the coach in reply.",
                  },
                  { inlineData: audio },
                ]
              : [{ text: text.trim() }],
          },
        ],
        generationConfig: {
          responseMimeType: "application/json",
          responseSchema: schema,
        },
      }),
    },
  );
  if (!response.ok)
    throw new CoachError(
      response.status === 429 ? 429 : 502,
      response.status === 429
        ? "Coach quota reached. Try again shortly."
        : "Gemini could not answer this turn.",
    );
  const result = await response.json();
  const raw = result.candidates?.[0]?.content?.parts
    ?.filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("");
  if (!raw) throw new CoachError(502, "No reply received. Please try again.");
  const turn = JSON.parse(raw);
  if (
    typeof turn.reply !== "string" ||
    !turn.reply.trim() ||
    typeof turn.transcript !== "string"
  )
    throw new CoachError(502, "Could not read the coach reply.");
  return {
    reply: turn.reply.slice(0, 3000),
    transcript: turn.transcript.slice(0, 1500),
    planMinutes:
      Number.isInteger(turn.planMinutes) &&
      turn.planMinutes >= 1 &&
      turn.planMinutes <= 180
        ? turn.planMinutes
        : 0,
  };
}
