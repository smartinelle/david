import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, OffthreadVideo, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {C, F} from './theme.ts';

const ease = Easing.bezier(0.16, 1, 0.3, 1);
const ramp = (t: number, a: number, d = 14) =>
  interpolate(t, [a, a + d], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease});

// ------------------------------------------------------------------ IG·04
const CARD_W = 396;
const CARD_GAP = 32;
const COLS = [
  {n: 1, maker: 'Google DeepMind', name: 'Gemini', line: 'Brain · coach figure · Maps tool calls'},
  {n: 2, maker: 'Voice AI', name: 'Gradium', line: 'Live voice, completely hands-free'},
  {n: 3, maker: 'F13', name: 'Espresso', line: 'Native SVG charts from live data'},
  {n: 4, maker: 'Security', name: 'Aikido', line: 'Code scanned and verified'},
];
const STEP = 60; // frames between columns (2 s = one bar of the pizzicato bed)

export const UnderTheHood: React.FC = () => {
  const t = useCurrentFrame();
  const {fps} = useVideoConfig();
  const zoomIn = spring({frame: t, fps, config: {stiffness: 120, damping: 20}});
  return (
    <AbsoluteFill style={{background: '#fff', fontFamily: F.text, color: C.ink, scale: `${(1.06 - 0.06 * zoomIn) * (1 + 0.03 * interpolate(t, [60, 420], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'}))}`}}>
      <div style={{position: 'absolute', left: 120, top: 92, font: `700 88px/96px ${F.display}`, letterSpacing: '-0.045em', opacity: ramp(t, 0), translate: `0 ${(1 - ramp(t, 0)) * 24}px`}}>
        Under the hood<span style={{color: C.accent}}>.</span>
      </div>
      <div style={{position: 'absolute', right: 120, top: 128, font: `400 26px ${F.text}`, color: C.ink2, opacity: ramp(t, 8)}}>
        Four partners, one live coach
      </div>
      {COLS.map((c, i) => {
        const a = 22 + i * STEP; // card 1 eight frames after the title lands
        const p = spring({frame: t - a, fps, config: {stiffness: 170, damping: 22}});
        // once all four are in: each card lifts in turn (1 s each) so the hold stays alive
        const hl = 22 + 4 * STEP + 6 + i * 30;
        const lift = interpolate(t, [hl, hl + 8, hl + 26, hl + 34], [0, 1, 1, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
        return (
          <div
            key={c.n}
            style={{
              position: 'absolute',
              left: 120 + i * (CARD_W + CARD_GAP),
              top: 214,
              width: CARD_W,
              height: 724,
              borderRadius: 40,
              background: C.fill,
              opacity: Math.min(1, p * 1.5),
              translate: `0 ${(1 - p) * 60 - lift * 8}px`,
              boxShadow: `0 ${18 * lift}px ${40 * lift}px rgba(0,0,0,${0.12 * lift})`,
              overflow: 'hidden',
            }}
          >
            <div style={{position: 'absolute', left: 0, right: 0, top: 10, height: 420}}>
              <Graphic i={i} t={t - a} />
            </div>
            <div style={{position: 'absolute', left: 36, right: 30, top: 446}}>
              <div style={{font: `600 24px ${F.text}`, color: C.accentInk, opacity: ramp(t, a + 6)}}>{c.n}</div>
              <div style={{font: `400 22px ${F.text}`, color: C.ink2, marginTop: 10, opacity: ramp(t, a + 8)}}>{c.maker}</div>
              <div style={{font: `700 60px/68px ${F.display}`, letterSpacing: '-0.04em', marginTop: 6, opacity: ramp(t, a + 10), translate: `0 ${(1 - ramp(t, a + 10)) * 14}px`}}>{c.name}</div>
              <div style={{font: `400 26px/33px ${F.text}`, marginTop: 14, opacity: ramp(t, a + 14)}}>{c.line}</div>
            </div>
          </div>
        );
      })}
      <ContextRow t={t - (22 + 4 * STEP - 14)} />
    </AbsoluteFill>
  );
};

const Graphic: React.FC<{i: number; t: number}> = ({i, t}) => {
  const {fps} = useVideoConfig();
  if (i === 0) {
    // bear photo → arrow → vinyl figure
    const morph = spring({frame: t - 18, fps, config: {stiffness: 160, damping: 16}});
    return (
      <>
        <Img src={staticFile('img/bruno-photo.png')} style={{position: 'absolute', left: 26, top: 232, width: 124, height: 162, objectFit: 'cover', borderRadius: 14, rotate: '-6deg', boxShadow: '0 14px 30px rgba(0,0,0,0.2)', opacity: ramp(t, 2)}} />
        <svg width={44} height={20} style={{position: 'absolute', left: 166, top: 205, opacity: ramp(t, 12, 8)}}>
          <path d="M2 10 H38 M28 2 L38 10 L28 18" stroke={C.accent} strokeWidth={3.5} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={60} strokeDashoffset={60 * (1 - ramp(t, 12, 10))} />
        </svg>
        <Img src={staticFile('img/bruno-cutout.png')} style={{position: 'absolute', left: 206, top: 40, width: 170, height: 360, objectFit: 'contain', objectPosition: 'bottom', scale: `${0.6 + 0.4 * morph}`, opacity: Math.min(1, morph * 1.5), transformOrigin: '50% 100%', filter: 'drop-shadow(0 10px 14px rgba(0,0,0,0.15))'}} />
      </>
    );
  }
  if (i === 1) {
    const bars = (n: number, color: string, phase: number) =>
      Array.from({length: n}).map((_, k) => {
        const env = Math.sin((k / (n - 1)) * Math.PI);
        const h = 12 + 70 * env * (0.45 + 0.55 * Math.abs(Math.sin(t / 3.2 + k * 0.9 + phase)));
        return <div key={k} style={{width: 3.5, height: h * ramp(t, 4, 10), borderRadius: 2, background: color}} />;
      });
    const pulse = 0.5 + 0.5 * Math.sin(t / 6);
    return (
      <div style={{position: 'absolute', left: 0, right: 0, top: 150, height: 130, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22}}>
        <div style={{display: 'flex', gap: 6, alignItems: 'center'}}>{bars(9, '#8E8E93', 0)}</div>
        <div style={{width: 96, height: 96, borderRadius: 48, background: `radial-gradient(circle at 40% 35%, #FF9A5A, ${C.accent} 60%)`, boxShadow: `0 0 0 ${10 + 6 * pulse}px rgba(255,90,31,0.14), 0 0 ${30 + 20 * pulse}px rgba(255,90,31,0.35)`, scale: `${spring({frame: t, fps, config: {stiffness: 200, damping: 14}})}`}} />
        <div style={{display: 'flex', gap: 6, alignItems: 'center'}}>{bars(9, C.accent, 1.7)}</div>
      </div>
    );
  }
  if (i === 2) {
    // push-up line drawing itself with flashing anchor points + bezier handles
    const draw = interpolate(t, [10, 46], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.65, 0, 0.35, 1)});
    const d = 'M20 200 C 70 150, 90 120, 140 108 S 230 80, 270 66 S 310 52, 320 50';
    const anchors = [
      [20, 200],
      [140, 108],
      [270, 66],
      [320, 50],
    ];
    return (
      <>
        <div style={{position: 'absolute', left: 36, top: 74, padding: '10px 18px', borderRadius: 22, background: '#fff', font: `600 22px ${F.text}`, display: 'flex', gap: 8, alignItems: 'center', opacity: ramp(t, 4)}}>
          <span style={{color: C.accent}}>●</span> 380 / 400 push-ups
        </div>
        <svg width={360} height={240} style={{position: 'absolute', left: 18, top: 150, overflow: 'visible'}}>
          <line x1={20} x2={330} y1={36} y2={36} stroke="#AEAEB2" strokeWidth={2} strokeDasharray="7 7" opacity={ramp(t, 6)} />
          <path d={`${d} L320 220 L20 220 Z`} fill={C.accent} opacity={0.12 * draw} />
          <path d={d} fill="none" stroke={C.accent} strokeWidth={5} strokeLinecap="round" strokeDasharray={420} strokeDashoffset={420 * (1 - draw)} />
          {anchors.map(([x, y], k) => {
            const on = draw > k / 3 - 0.02;
            const flash = on ? 0.6 + 0.4 * Math.abs(Math.sin((t + k * 7) / 5)) : 0;
            return (
              <g key={k} opacity={flash}>
                {k === 1 || k === 2 ? <line x1={x - 34} y1={y + 12} x2={x + 34} y2={y - 12} stroke={C.ink} strokeWidth={1.5} /> : null}
                {k === 1 || k === 2 ? (
                  <>
                    <circle cx={x - 34} cy={y + 12} r={4} fill={C.ink} />
                    <circle cx={x + 34} cy={y - 12} r={4} fill={C.ink} />
                  </>
                ) : null}
                <rect x={x - 6} y={y - 6} width={12} height={12} fill="#fff" stroke={C.accent} strokeWidth={2.5} />
              </g>
            );
          })}
        </svg>
      </>
    );
  }
  const sh = spring({frame: t, fps, config: {stiffness: 180, damping: 14}});
  return (
    <>
      <svg width={130} height={150} viewBox="0 0 130 150" style={{position: 'absolute', left: 133, top: 96, scale: `${sh}`}}>
        <path d="M65 4 L122 24 V70 C122 108 98 132 65 146 C32 132 8 108 8 70 V24 Z" fill={C.ink} />
        <path d="M38 76 L58 96 L94 56" stroke="#fff" strokeWidth={13} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={90} strokeDashoffset={90 * (1 - ramp(t, 10, 12))} />
      </svg>
      <div style={{position: 'absolute', left: 0, right: 0, top: 286, display: 'flex', justifyContent: 'center', opacity: ramp(t, 18)}}>
        <div style={{padding: '12px 20px', borderRadius: 24, background: '#fff', font: `500 22px ${F.text}`, color: C.positive}}>✓ 0 critical vulnerabilities</div>
      </div>
    </>
  );
};

const ContextRow: React.FC<{t: number}> = ({t}) => {
  const items = [
    {icon: '⌖', label: 'Google Maps'},
    {icon: '⌚︎', label: 'Wahoo ELEMNT'},
    {icon: '✓', label: 'Strava', color: C.positive},
    {icon: '♥', label: 'Apple Watch', color: C.accent},
  ];
  return (
    <div style={{position: 'absolute', left: 120, top: 978, display: 'flex', alignItems: 'center', gap: 40, font: `600 26px ${F.text}`}}>
      <span style={{fontWeight: 400, color: C.ink2, opacity: ramp(t, 0)}}>Grounded in</span>
      {items.map((it, k) => (
        <span key={it.label} style={{display: 'flex', gap: 10, alignItems: 'center', opacity: ramp(t, 4 + k * 4), translate: `0 ${(1 - ramp(t, 4 + k * 4)) * 10}px`}}>
          <span style={{color: it.color ?? C.ink, fontSize: 24}}>{it.icon}</span>
          {it.label}
        </span>
      ))}
    </div>
  );
};

// ------------------------------------------------------------------ IG·05
export const EndCard: React.FC = () => {
  const t = useCurrentFrame();
  const words: {w: React.ReactNode; k: string}[] = [
    {w: 'David', k: 'a'},
    {w: 'is', k: 'b'},
    {w: 'your', k: 'c'},
    {w: <span style={{fontStyle: 'italic', color: C.accent, fontWeight: 700}}>live</span>, k: 'd'},
    {w: 'coach.', k: 'e'},
  ];
  return (
    <AbsoluteFill style={{background: '#fff'}}>
      <div style={{position: 'absolute', left: 960 - 245 - 150, top: 40, width: 490, height: 871}}>
        <OffthreadVideo src={staticFile('img/david-celebrate.webm')} transparent muted style={{width: 490, height: 871}} />
      </div>
      {/* Bruno, the coach of this run, hops along — a bit smaller and a beat later */}
      <div style={{position: 'absolute', left: 960 + 40, top: 200, width: 330, height: 587}}>
        <Sequence from={6} layout="none">
          <OffthreadVideo src={staticFile('bruno/bruno-celebrate-prores.mov')} transparent muted style={{width: 330, height: 587}} />
        </Sequence>
      </div>
      <div style={{position: 'absolute', left: 0, right: 0, top: 820, textAlign: 'center', font: `700 136px/150px ${F.display}`, letterSpacing: '-0.045em', color: C.ink}}>
        {words.map((x, i) => {
          const p = ramp(t, 10 + i * 4, 18);
          return (
            <span key={x.k} style={{display: 'inline-block', marginRight: '0.22em', opacity: p, translate: `0 ${(1 - p) * 30}px`, filter: `blur(${(1 - p) * 8}px)`}}>
              {x.w}
            </span>
          );
        })}
      </div>
    </AbsoluteFill>
  );
};
