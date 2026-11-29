import {Easing, interpolate, useCurrentFrame} from 'remotion';
import {LINES, wordTimes, type Line} from './lines.ts';
import {C, F} from './theme.ts';

// Live captions so the film works muted (sized for a phone screen): one phrase at a
// time, words lighting up in sync, small speaker tag in front. Plain SF Pro type, no box.
const HOLD = 16; // frames a caption stays after its phrase ends
const HOLD_OF: Record<string, number> = {F0: 45}; // the "Cute." punchline stays on screen

type W = {w: string; s: number; e: number};

/** split a line into phrases at sentence ends (and long-clause commas) */
const phrases = (words: W[]) => {
  const out: W[][] = [];
  let cur: W[] = [];
  for (const w of words) {
    cur.push(w);
    const end = /[.!?]$/.test(w.w) || (/,$/.test(w.w) && cur.length >= 4);
    if (end) {
      out.push(cur);
      cur = [];
    }
  }
  if (cur.length) out.push(cur);
  // merge a dangling one-word phrase into its neighbour ("Okay." + "twenty more.")
  return out.reduce<W[][]>((acc, p) => {
    if (acc.length && (p.length === 1 || acc[acc.length - 1].length === 1) && acc[acc.length - 1].length + p.length <= 6) {
      acc[acc.length - 1] = [...acc[acc.length - 1], ...p];
    } else acc.push(p);
    return acc;
  }, []);
};

const Caption: React.FC<{l: Line; next?: Line}> = ({l, next}) => {
  const frame = useCurrentFrame();
  const t = frame - l.from;
  const limit = next ? next.from - l.from - 2 : 1e9;
  const hold = HOLD_OF[l.id] ?? HOLD;
  if (t < -4 || t > Math.min(l.dur + hold, limit)) return null;
  const ph = phrases(wordTimes(l));
  // the active phrase: last one whose first word has started
  let k = 0;
  for (let i = 0; i < ph.length; i++) if (t >= ph[i][0].s - 2) k = i;
  const p = ph[k];
  const pStart = k === 0 ? -4 : p[0].s - 2;
  const pEnd = k === ph.length - 1 ? Math.min(l.dur + hold, limit) : ph[k + 1][0].s - 2;
  const lineIn = interpolate(t, [-4, 3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const lineOut = interpolate(t, [Math.min(l.dur + hold, limit) - 6, Math.min(l.dur + hold, limit)], [1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const swap = interpolate(t, [pStart - 1, pStart + 3], [0.3, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  void pEnd;
  const coach = l.who !== 'Fynn';
  return (
    <div
      style={{
        position: 'absolute',
        left: 60,
        width: 1280, // centred in the left two-thirds, clear of the phone
        bottom: 56,
        display: 'flex',
        justifyContent: 'center',
        opacity: lineIn * lineOut,
        translate: `0 ${(1 - lineIn) * 10}px`,
      }}
    >
      <div
        style={{
          maxWidth: 1240,
          display: 'flex',
          alignItems: 'baseline',
          gap: 16,
          // plain type, no box: just a faint shadow for legibility
          textShadow: '0 1px 3px rgba(0,0,0,0.35)',
        }}
      >
        <span style={{font: `600 28px ${F.text}`, color: coach ? C.accent : 'rgba(255,255,255,0.66)', whiteSpace: 'nowrap'}}>
          {l.who === 'Gavid' ? 'Gavid Doggins' : l.who}
        </span>
        <span style={{font: `600 ${l.id === 'F0' ? 66 : 56}px/${l.id === 'F0' ? 76 : 66}px ${F.display}`, letterSpacing: '-0.015em', color: '#fff', opacity: swap, whiteSpace: 'nowrap'}}>
          {p.map((w, i) => {
            const a = interpolate(t, [w.s - 1, w.s + 4], [0, 1], {
              extrapolateLeft: 'clamp',
              extrapolateRight: 'clamp',
              easing: Easing.bezier(0.2, 0.9, 0.3, 1),
            });
            return (
              <span key={i} style={{display: 'inline-block', opacity: a, translate: `0 ${(1 - a) * 6}px`, marginRight: i < p.length - 1 ? '0.25em' : 0}}>
                {w.w}
              </span>
            );
          })}
        </span>
      </div>
    </div>
  );
};

export const Captions: React.FC = () => {
  const sorted = [...LINES].sort((a, b) => a.from - b.from);
  return (
    <>
      {sorted.map((l, i) => (
        <Caption key={l.id} l={l} next={sorted[i + 1]} />
      ))}
    </>
  );
};
