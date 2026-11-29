// Big "lift-off" overlays that tell the app's proof beats at a readable size:
// custom coach creation, the Google Maps tool call, the finish stats, and the white
// push into "Under the hood". All in the free left part of the frame (Fynn stays visible).
import React from 'react';
import {AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {create, finish, tool} from './cues.ts';
import {HOOD_START} from './edl.ts';
import {PHONE_A, PHONE_B, C, F} from './theme.ts';

const ease = Easing.bezier(0.2, 0.9, 0.3, 1);
const ramp = (t: number, a: number, d = 10) => interpolate(t, [a, a + d], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease});

const lift = (frame: number, up: number, down: number, fps: number) =>
  spring({frame: frame - up, fps, config: {stiffness: 190, damping: 22}}) - spring({frame: frame - down, fps, config: {stiffness: 220, damping: 26}});

/** fly a card between the phone's screen and its big position */
const flyStyle = (p: number, from: {x: number; y: number; s: number}, to: {x: number; y: number; s: number}): React.CSSProperties => ({
  position: 'absolute',
  left: from.x + (to.x - from.x) * p,
  top: from.y + (to.y - from.y) * p,
  scale: `${from.s + (to.s - from.s) * p}`,
  transformOrigin: '0 0',
  opacity: Math.min(1, p * 4),
});

// ------------------------------------------------------------- create your own coach
export const CreateLift: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < create.photo - 2 || frame > create.reveal + 8) return null;
  const up = spring({frame: frame - create.photo, fps, config: {stiffness: 170, damping: 20}});
  // the sculpted card flies back into the (now hero-size) phone, where the app reveals Bruno
  const fly = interpolate(frame, [create.reveal - 14, create.reveal], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
  const morph = interpolate(fly, [0.6, 1], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const flash = interpolate(frame, [create.reveal - 6, create.reveal - 2, create.reveal + 6], [0, 0.8, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const from = {x: PHONE_B.x + 20, y: PHONE_B.y + 80, s: 0.25};
  const to = {x: 110, y: 120, s: 1};
  const words = 'Gruff Berlin bear. Short sentences. Zero excuses.'.split(' ');
  const per = Math.max(3, Math.floor((create.sculpt - create.dictate - 6) / words.length));
  const sculpting = frame >= create.sculpt;
  const prog = interpolate(frame, [create.sculpt, create.reveal - 4], [0.06, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  const sweep = ((frame - create.sculpt) % 36) / 36;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      <div style={{...flyStyle(up, from, to), width: 460, opacity: Math.min(1, up * 4) * (1 - morph), translate: `${fly * (1545 - 230 - to.x)}px ${fly * (300 - to.y)}px`, scale: `${(0.25 + 0.75 * up) * (1 - 0.6 * fly)}`}}>
        <div
          style={{
            position: 'relative',
            width: 460,
            height: 560,
            borderRadius: sculpting ? 230 * Math.min(1, (frame - create.sculpt) / 10) + 28 : 28,
            overflow: 'hidden',
            boxShadow: '0 30px 70px rgba(0,0,0,0.45), 0 6px 16px rgba(0,0,0,0.3)',
            transformOrigin: '50% 60%',
          }}
        >
          <Img src={staticFile('img/bruno-photo.png')} style={{width: 460, height: 560, objectFit: 'cover'}} />
          {sculpting ? (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: `linear-gradient(105deg, transparent ${sweep * 160 - 50}%, rgba(255,255,255,0.55) ${sweep * 160 - 30}%, transparent ${sweep * 160 - 10}%)`,
              }}
            />
          ) : null}
          <div style={{position: 'absolute', inset: 0, background: '#fff', opacity: flash}} />
        </div>
        {sculpting ? (
          <svg width={520} height={620} style={{position: 'absolute', left: -30, top: -30, overflow: 'visible', opacity: 1 - morph}}>
            <ellipse cx={260} cy={310} rx={248} ry={298} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth={8} />
            <ellipse
              cx={260}
              cy={310}
              rx={248}
              ry={298}
              fill="none"
              stroke={C.accent}
              strokeWidth={8}
              strokeLinecap="round"
              strokeDasharray={1730}
              strokeDashoffset={1730 * (1 - prog)}
              transform="rotate(-90 260 310)"
            />
          </svg>
        ) : null}
        {/* name chip */}
        <div
          style={{
            position: 'absolute',
            left: 24,
            top: 24,
            padding: '10px 20px',
            borderRadius: 26,
            background: 'rgba(255,255,255,0.94)',
            font: `700 34px ${F.display}`,
            letterSpacing: '-0.02em',
            color: C.ink,
            opacity: ramp(frame, create.name, 8) * (sculpting ? 0 : 1),
            scale: `${0.85 + 0.15 * ramp(frame, create.name, 8)}`,
          }}
        >
          {'Bruno'.slice(0, Math.max(0, Math.min(5, Math.floor((frame - create.name) / 2))))}
        </div>
      </div>
      {/* dictated voice, next to the card */}
      <div
        style={{
          position: 'absolute',
          left: 110,
          top: 712,
          width: 560,
          opacity: ramp(frame, create.dictate - 4, 8) * (1 - morph),
          textShadow: '0 2px 18px rgba(0,0,0,0.55)',
        }}
      >
        <div style={{font: `600 24px ${F.text}`, color: 'rgba(255,255,255,0.8)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 10}}>
          <span style={{width: 12, height: 12, borderRadius: 6, background: C.accent, opacity: 0.5 + 0.5 * Math.abs(Math.sin(frame / 5))}} />
          {sculpting ? 'Sculpting Bruno…' : 'How should he talk?'}
        </div>
        <div style={{font: `700 46px/54px ${F.display}`, letterSpacing: '-0.02em', color: '#fff'}}>
          {words.map((w, i) => {
            const a = ramp(frame, create.dictate + i * per, 5);
            return (
              <span key={i} style={{display: 'inline-block', marginRight: '0.24em', opacity: 0.15 + 0.85 * a, translate: `0 ${(1 - a) * 6}px`}}>
                {w}
              </span>
            );
          })}
        </div>
      </div>
    </AbsoluteFill>
  );
};

// ------------------------------------------------------------- Google Maps tool call
export const ToolLift: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < tool.start - 2 || frame > tool.down + 24) return null;
  const p = lift(frame, tool.start, tool.down, fps);
  const from = {x: PHONE_A.x + 30, y: PHONE_A.y + 560, s: 0.42};
  const to = {x: 110, y: 380, s: 1};
  const done = frame >= tool.done;
  const check = ramp(frame, tool.done, 8);
  return (
    <div
      style={{
        ...flyStyle(p, from, to),
        width: 780,
        padding: '30px 36px',
        borderRadius: 32,
        background: '#fff',
        boxShadow: `0 ${30 * p}px ${60 * p}px rgba(0,0,0,${0.3 * p}), 0 4px 12px rgba(0,0,0,0.08)`,
        display: 'flex',
        alignItems: 'center',
        gap: 26,
      }}
    >
      <div style={{width: 84, height: 84, borderRadius: 22, border: `2px solid ${C.hairline}`, display: 'grid', placeItems: 'center', flexShrink: 0}}>
        <svg width={44} height={56} viewBox="0 0 24 32">
          <path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="#EA4335" />
          <circle cx={12} cy={12} r={4.6} fill="#fff" />
        </svg>
      </div>
      <div style={{flex: 1}}>
        <div style={{font: `600 22px ${F.text}`, color: C.ink2, letterSpacing: '0.01em'}}>Gemini calls a tool</div>
        <div style={{font: `700 40px/48px ${F.display}`, letterSpacing: '-0.02em', color: C.ink}}>Google Maps · Directions</div>
        <div style={{font: `600 34px ${F.rounded}`, color: done ? C.ink : C.ink3, marginTop: 6, fontVariantNumeric: 'tabular-nums'}}>
          {done ? (
            <span style={{opacity: check}}>
              350 m <span style={{color: C.ink3}}>·</span> 2 min
            </span>
          ) : (
            'Finding the way home…'
          )}
        </div>
      </div>
      <div style={{width: 60, height: 60, flexShrink: 0, display: 'grid', placeItems: 'center'}}>
        {done ? (
          <svg width={60} height={60} viewBox="0 0 60 60" style={{scale: `${0.6 + 0.4 * spring({frame: frame - tool.done, fps, config: {stiffness: 400, damping: 18}})}`}}>
            <circle cx={30} cy={30} r={28} fill={C.positive} />
            <path d="M17 31 L26 40 L44 21" stroke="#fff" strokeWidth={6} fill="none" strokeLinecap="round" strokeLinejoin="round" strokeDasharray={45} strokeDashoffset={45 * (1 - check)} />
          </svg>
        ) : (
          <div style={{width: 48, height: 48, borderRadius: 24, border: `6px solid ${C.hairline}`, borderTopColor: C.ink, rotate: `${(frame * 14) % 360}deg`}} />
        )}
      </div>
    </div>
  );
};

// ------------------------------------------------------------- finish stats
export const FinishLift: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < finish.up - 2 || frame > finish.down + 24) return null;
  const p = lift(frame, finish.up, finish.down, fps);
  const from = {x: PHONE_A.x + 20, y: PHONE_A.y + 560, s: 0.45};
  const to = {x: 110, y: 230, s: 1};
  const count = (v: number, i: number) => v * interpolate(frame, [finish.up + 6 + i * 3, finish.up + 18 + i * 3], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)});
  const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`;
  const stats = [
    {v: count(3.2, 0).toFixed(1), u: 'km', l: 'Distance'},
    {v: mmss(count(1060, 1)), u: '', l: 'Time'},
    {v: mmss(count(331, 2)), u: '/km', l: 'Avg pace'},
    {v: String(Math.round(count(176, 3))), u: 'bpm', l: 'Peak heart rate', hot: true},
  ];
  return (
    <div
      style={{
        ...flyStyle(p, from, to),
        width: 780,
        padding: '40px 46px 44px',
        borderRadius: 36,
        background: '#fff',
        boxShadow: `0 ${30 * p}px ${60 * p}px rgba(0,0,0,${0.3 * p}), 0 4px 12px rgba(0,0,0,0.08)`,
      }}
    >
      <div style={{font: `700 52px ${F.display}`, letterSpacing: '-0.03em', color: C.ink}}>
        Run done<span style={{color: C.accent}}>.</span>
      </div>
      <div style={{display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 34, columnGap: 30, marginTop: 30}}>
        {stats.map((st) => (
          <div key={st.l}>
            <div style={{font: `700 76px/80px ${F.rounded}`, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', color: st.hot ? C.accent : C.ink}}>
              {st.v}
              <span style={{font: `600 28px ${F.text}`, color: C.ink2, marginLeft: 8}}>{st.u}</span>
            </div>
            <div style={{font: `500 24px ${F.text}`, color: C.ink2, marginTop: 4}}>{st.l}</div>
          </div>
        ))}
      </div>
    </div>
  );
};

// ------------------------------------------------------------- white push into "Under the hood"
export const WhitePush: React.FC = () => {
  const frame = useCurrentFrame();
  const a = HOOD_START - 10;
  if (frame < a || frame >= HOOD_START + 2) return null;
  const p = interpolate(frame, [a, HOOD_START], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.inOut(Easing.cubic)});
  return <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: 1080 * p, background: '#fff', boxShadow: '0 -20px 60px rgba(0,0,0,0.25)'}} />;
};
