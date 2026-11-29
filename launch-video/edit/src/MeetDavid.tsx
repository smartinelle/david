import {AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {C, F} from './theme.ts';

// "Meet David." over the hallway footage. Each letter rises out of a mask with a
// blur-to-sharp settle; the orange period lands last with a small overshoot.
const WORDS = ['Meet', 'David'];
const STAGGER = 1.6; // frames between letters

export const MeetDavid: React.FC<{dur: number}> = ({dur}) => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  let idx = 0;
  const letters = WORDS.map((w) => w.split('').map((ch) => ({ch, i: idx++})));
  const nLetters = idx;
  const periodAt = 6 + nLetters * STAGGER + 4;
  const outStart = dur - 16;

  // exit: the whole line drifts up and blurs out
  const out = interpolate(frame, [outStart, dur], [0, 1], {
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
    easing: Easing.bezier(0.55, 0, 0.75, 0.1),
  });

  const letter = (ch: string, i: number) => {
    const t0 = 6 + i * STAGGER;
    const p = interpolate(frame, [t0, t0 + 16], [0, 1], {
      extrapolateLeft: 'clamp',
      extrapolateRight: 'clamp',
      easing: Easing.bezier(0.16, 1, 0.3, 1),
    });
    return (
      <span key={i} style={{display: 'inline-block', overflow: 'hidden', verticalAlign: 'bottom', padding: '0 0.01em 0.12em', margin: '0 -0.01em -0.12em'}}>
        <span
          style={{
            display: 'inline-block',
            translate: `0 ${(1 - p) * 105}%`,
            filter: `blur(${(1 - p) * 14}px)`,
            opacity: interpolate(p, [0, 0.35], [0, 1], {extrapolateRight: 'clamp'}),
          }}
        >
          {ch}
        </span>
      </span>
    );
  };

  const dot = spring({frame: frame - periodAt, fps, config: {stiffness: 380, damping: 14, mass: 0.8}});
  const dotDrop = interpolate(dot, [0, 1], [-140, 0]);

  return (
    <AbsoluteFill style={{justifyContent: 'center', alignItems: 'center'}}>
      {/* soft local darkening so white type reads over the bright hallway */}
      <AbsoluteFill
        style={{
          background: 'radial-gradient(ellipse 60% 40% at 50% 42%, rgba(0,0,0,0.38), rgba(0,0,0,0) 70%)',
          opacity: interpolate(frame, [0, 10, outStart, dur], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}),
        }}
      />
      <div
        style={{
          fontFamily: F.display,
          fontWeight: 700,
          fontSize: 176,
          letterSpacing: '-0.035em',
          color: '#FFFFFF',
          marginTop: -140,
          textShadow: '0 2px 24px rgba(0,0,0,0.28)',
          whiteSpace: 'nowrap',
          translate: `0 ${out * -40}px`,
          filter: `blur(${out * 18}px)`,
          opacity: 1 - out,
        }}
      >
        {letters.map((w, wi) => (
          <span key={wi} style={{marginRight: wi === 0 ? '0.22em' : 0}}>
            {w.map(({ch, i}) => letter(ch, i))}
          </span>
        ))}
        <span
          style={{
            display: 'inline-block',
            color: C.accent,
            position: 'relative',
            translate: `0 ${dotDrop}px`,
            scale: `${interpolate(dot, [0, 1], [0.4, 1])}`,
            opacity: frame >= periodAt ? 1 : 0,
            textShadow: 'none',
          }}
        >
          .
        </span>
        {/* sub-line: same mask rise, smaller, once the period has landed */}
        <div style={{display: 'flex', justifyContent: 'center', marginTop: 6, font: `500 46px ${F.text}`, letterSpacing: '-0.01em', color: 'rgba(255,255,255,0.92)'}}>
          {'your live AI running coach.'.split(' ').map((w, i) => {
            const a = interpolate(frame, [periodAt + 8 + i * 2.5, periodAt + 22 + i * 2.5], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.16, 1, 0.3, 1)});
            return (
              <span key={i} style={{display: 'inline-block', overflow: 'hidden', padding: '0 0.02em 0.1em', marginRight: '0.24em'}}>
                <span style={{display: 'inline-block', translate: `0 ${(1 - a) * 100}%`, filter: `blur(${(1 - a) * 8}px)`, color: w === 'live' ? C.accent : undefined, fontStyle: w === 'live' ? 'italic' : undefined, fontWeight: w === 'live' ? 600 : undefined}}>
                  {w}
                </span>
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};
