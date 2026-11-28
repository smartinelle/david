import { readFile, writeFile } from 'node:fs/promises';

const references = {
  session: ['references/gemini-v3-review.jpg', '../motion/david-reference.jpg', 'roster.jpg'],
  roster: ['references/persona-men.jpg', 'references/persona-women.jpg'],
  character: ['../motion/david-reference.jpg', 'references/persona-men.jpg', 'references/persona-women.jpg'],
};
const board = process.argv[2];
if (!Object.hasOwn(references, board)) throw new Error('Choose session, character or roster.');
if (!process.env.GEMINI_API_KEY) throw new Error('Set GEMINI_API_KEY in your environment.');
const folder = new URL('.', import.meta.url);
const parts = [];
for (const name of references[board]) {
  const data = await readFile(new URL(name, folder));
  parts.push({ inlineData: { mimeType: 'image/jpeg', data: data.toString('base64') } });
}
parts.push({ text: await readFile(new URL(board + '-prompt.md', folder), 'utf8') });
const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent', {
  method: 'POST',
  redirect: 'error',
  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
  body: JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: board === 'session' ? '4:3' : '3:2', imageSize: '2K' } },
  }),
  signal: AbortSignal.timeout(240000),
});
if (!response.ok) throw new Error('Gemini returned HTTP ' + response.status);
const result = await response.json();
const image = result.candidates?.[0]?.content?.parts?.find(part => part.inlineData)?.inlineData;
const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[image?.mimeType];
if (!extension) throw new Error('Gemini did not return a supported image.');
const filename = board + '.' + extension;
await writeFile(new URL(filename, folder), Buffer.from(image.data, 'base64'));
console.log(filename);
