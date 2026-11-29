import {Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {C, F} from './theme.ts';

// Live HR capsule (IG·01/IG·03): dark pill top-right — voice orb · ♥ bpm · pace (· delta).
export type HRKey = {at: number; bpm: number; pace: string; delta?: string; peak?: boolean};

export const HRCapsule: React.FC<{from: number; to: number; keys: HRKey[]; hide?: [number, number][]}> = ({from, to, keys, hide = []}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < from - 2 || frame > to + 12) return null;
  // hidden while the hero phone shows the live screen (it carries the same numbers)
  const hidden = Math.max(0, ...hide.map(([a, b]) => interpolate(frame, [a - 6, a, b, b + 6], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'})));
  if (hidden >= 0.999) return null;
  const inP = spring({frame: frame - from, fps, config: {stiffness: 240, damping: 22}});
  const outP = interpolate(frame, [to, to + 10], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.cubic)});
  // bpm interpolates between keys (count-up); pace/delta switch at the key
  let k = 0;
  for (let i = 0; i < keys.length; i++) if (keys[i].at <= frame) k = i;
  const cur = keys[k];
  const nxt = keys[k + 1];
  const prevBpm = k > 0 ? keys[k - 1].bpm : cur.bpm;
  const bpm = Math.round(
    interpolate(frame, [cur.at, cur.at + 24], [prevBpm, cur.bpm], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)}),
  );
  void nxt;
  const beatLen = (60 / bpm) * fps;
  const beat = Math.exp(-((frame % beatLen) / beatLen) * 6);
  const peak = !!cur.peak;
  const orb = 0.5 + 0.5 * Math.sin(frame / 5);
  return (
    <div
      style={{
        position: 'absolute',
        top: 56,
        right: 64,
        height: 64,
        padding: '0 26px 0 14px',
        borderRadius: 32,
        background: 'rgba(14,14,15,0.86)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        boxShadow: `0 12px 30px rgba(0,0,0,0.28)${peak ? `, 0 0 0 2px ${C.accent}` : ''}`,
        display: 'flex',
        alignItems: 'center',
        gap: 18,
        color: '#fff',
        fontFamily: F.rounded,
        transformOrigin: '100% 50%',
        scale: `${(0.7 + 0.3 * inP) * (1 - 0.15 * outP)}`,
        opacity: Math.min(1, inP * 1.5) * (1 - outP) * (1 - hidden),
        fontVariantNumeric: 'tabular-nums',
      }}
    >
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: 18,
          background: `radial-gradient(circle at 40% 35%, #FFB36B, ${C.accent} 55%, #C2370A)`,
          boxShadow: `0 0 ${10 + 10 * orb}px rgba(255,90,31,${0.45 + 0.3 * orb})`,
        }}
      />
      <div style={{display: 'flex', alignItems: 'baseline', gap: 8}}>
        <span style={{color: C.accent, fontSize: 24, display: 'inline-block', scale: `${1 + 0.18 * beat}`}}>♥</span>
        <span style={{font: `700 34px ${F.rounded}`, color: peak ? C.accent : '#fff'}}>{bpm}</span>
        <span style={{font: `500 18px ${F.text}`, color: C.workoutInk2}}>bpm</span>
      </div>
      <div style={{width: 1, height: 28, background: 'rgba(255,255,255,0.18)'}} />
      <div style={{display: 'flex', alignItems: 'baseline', gap: 8}}>
        <span style={{font: `700 34px ${F.rounded}`}}>{cur.pace}</span>
        <span style={{font: `500 18px ${F.text}`, color: C.workoutInk2}}>/km</span>
      </div>
      {cur.delta ? (
        <span style={{font: `700 22px ${F.rounded}`, color: C.accent, padding: '4px 10px', borderRadius: 14, background: 'rgba(255,90,31,0.16)'}}>{cur.delta}</span>
      ) : null}
    </div>
  );
};
