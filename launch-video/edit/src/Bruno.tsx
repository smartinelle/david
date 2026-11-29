import {AbsoluteFill, Easing, Freeze, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import assets from './data/assets.json' with {type: 'json'};
import {FPS} from './edl.ts';

const CLIPS = assets.bruno as Record<string, {src: string; dur: number}>;

export type BrunoShot = {
  pose: string; // talk | urge | callout | sprint | getdown | celebrate | reveal | listen
  from: number; // visible from (timeline frame)
  to: number; // visible until
  clipAt: number; // timeline frame that corresponds to clip time 0 (sync table in PLAN.md)
  side?: 'right' | 'left' | 'corner' | 'phone';
  tone?: 'cool'; // match a cool interior grade
  enter?: 'pop' | 'none'; // 'none': appears in place (e.g. morph from the photo card)
};

// Bruno big on true alpha, never a box and never translucent: pops up from below with a
// spring at full opacity, sits on a soft contact shadow, drops back out with a quick
// anticipation. The clip is frozen on its first frame until its sync point (clipAt).
export const BrunoBig: React.FC<{shot: BrunoShot}> = ({shot}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const clip = CLIPS[shot.pose] ?? CLIPS.talk;
  if (frame < shot.from - 2 || frame >= shot.to) return null;
  const local = frame - shot.from;
  const inP = shot.enter === 'none' ? 1 : spring({frame: local, fps, config: {stiffness: 230, damping: 17}});
  const outP = interpolate(frame, [shot.to - 7, shot.to], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.back(1.6))});
  const long = (clip?.dur ?? 4) > 6; // the 8 s renders are framed ~7 % smaller
  const corner = shot.side === 'corner';
  const H = corner ? 760 : 1180;
  const W = (H * 720) / 1280;
  // soles at y ≈ 1040 for every pose (4 s and 8 s renders frame the figure differently)
  const bottom = corner ? -70 : long ? -110 : -150;
  const clipFrames = Math.floor((clip?.dur ?? 4) * FPS);
  // clip time at this frame: frozen at 0 before clipAt, held on the last frame at the end
  const clipFrame = Math.max(0, Math.min(clipFrames - 2, frame - shot.clipAt));
  const sideStyle = shot.side === 'left' ? {left: 40} : shot.side === 'phone' ? {left: 1545 - W / 2} : {right: corner ? 40 : 60};
  // 'phone': Bruno grows out of the hero phone's screen and springs back into it
  const pop = shot.side === 'phone' ? spring({frame: local, fps, config: {stiffness: 200, damping: 16}}) - spring({frame: frame - (shot.to - 9), fps, config: {stiffness: 260, damping: 20}}) : 0;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div
        style={{
          position: 'absolute',
          width: W,
          height: H,
          ...sideStyle,
          bottom: shot.side === 'phone' ? -95 : bottom,
          scale: shot.side === 'phone' ? `${(long ? 1.07 : 1) * (0.42 + 0.58 * Math.max(0, pop))}` : `${(long ? 1.07 : 1) * (0.78 + 0.22 * inP) * (1 - 0.35 * outP)}`,
          transformOrigin: '50% 86%',
          translate: shot.side === 'phone' ? '0 0' : `0 ${(1 - inP) * 260 + outP * 300}px`,
          filter: `drop-shadow(0 26px 30px rgba(0,0,0,0.36)) drop-shadow(0 4px 8px rgba(0,0,0,0.22))${
            shot.tone === 'cool' ? ' brightness(0.9) contrast(0.95) hue-rotate(-4deg) saturate(0.9)' : ''
          }`,
        }}
      >
        {/* contact shadow under the feet */}
        <div
          style={{
            position: 'absolute',
            left: W / 2 - 130,
            top: H * (long ? 0.83 : 0.86),
            width: 260,
            height: 40,
            borderRadius: '50%',
            background: 'rgba(0,0,0,0.35)',
            filter: 'blur(14px)',
          }}
        />
        {clip ? (
          <Sequence from={shot.from - 2} durationInFrames={shot.to - shot.from + 2} layout="none">
            <Freeze frame={clipFrame}>
              <OffthreadVideo src={staticFile(clip.src)} transparent muted style={{position: 'absolute', width: W, height: H}} />
            </Freeze>
          </Sequence>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};
