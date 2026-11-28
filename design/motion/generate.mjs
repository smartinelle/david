import { readFile, writeFile } from 'node:fs/promises';

const root = new URL('.', import.meta.url);
const image = await readFile(new URL('david-reference.jpg', root));
const prompt = await readFile(new URL('celebrate-prompt.md', root), 'utf8');
if (!process.env.GEMINI_API_KEY) throw new Error('Set GEMINI_API_KEY.');
const response = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
  method: 'POST',
  redirect: 'error',
  headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
  body: JSON.stringify({
    model: 'gemini-omni-1.2-flash',
    input: [
      { type: 'image', mime_type: 'image/jpeg', data: image.toString('base64') },
      { type: 'text', text: prompt },
    ],
    response_format: { type: 'video', duration: '4s', aspect_ratio: '9:16' },
  }),
  signal: AbortSignal.timeout(480000),
});
const result = await response.json();
if (!response.ok) throw new Error('Gemini HTTP ' + response.status + ': ' + (result.error?.message || '').replace(/AQ\.[\w-]+/g, '[redacted]').slice(0, 350));
const content = (result.steps || result.outputs || []).flatMap(step => step.content || step);
const video = content.find(part => part.type === 'video') || result.output_video;
if (!video?.data) throw new Error('No inline video received: ' + result.status);
await writeFile(new URL('celebrate.mp4', root), Buffer.from(video.data, 'base64'));
console.log('Saved celebrate.mp4');
