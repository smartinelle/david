import React from 'react';
import {Easing, Freeze, Img, interpolate, OffthreadVideo, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import assets from './data/assets.json' with {type: 'json'};
import {C, F} from './theme.ts';

// One app screen inside the phone. Uses the app agent's recording when it exists
// (media/screens/<S-id>.mp4), otherwise a V3-style stand-in so timing can be judged.
// `t0` = timeline frame where the screen's own clock is 0. `cues` = timeline frames.
const SCREENS = assets.screens as Record<string, {src: string; dur: number}>;

export type Cues = Record<string, number>;

/** piecewise-linear timeline frame → recording seconds (clamped to the clip) */
const remap = (map: [number, number][], f: number, dur: number) => {
  let v = map[0][1];
  if (f >= map[map.length - 1][0]) v = map[map.length - 1][1];
  else {
    for (let i = 0; i < map.length - 1; i++) {
      const [a, sa] = map[i];
      const [b, sb] = map[i + 1];
      if (f >= a && f < b) v = sa + ((sb - sa) * (f - a)) / (b - a);
    }
  }
  return Math.max(0, Math.min(dur - 1 / 30, v));
};

export const Screen: React.FC<{id: string; t0: number; cues?: Cues; map?: [number, number][]}> = ({id, t0, cues = {}, map}) => {
  const frame = useCurrentFrame();
  const real = SCREENS[id];
  if (real) {
    const sec = map ? remap(map, frame, real.dur) : Math.max(0, Math.min(real.dur - 1 / 30, (frame - t0) / 30));
    return (
      <Freeze frame={Math.round(sec * 30)}>
        <OffthreadVideo src={staticFile(real.src)} muted style={{width: 390, height: 844}} />
      </Freeze>
    );
  }
  const t = frame - t0;
  const P = PLACEHOLDERS[id];
  return (
    <div style={{position: 'absolute', inset: 0}}>
      {P ? <P t={t} cues={Object.fromEntries(Object.entries(cues).map(([k, v]) => [k, k.endsWith('Per') ? v : v - t0]))} /> : null}
      <StatusBar dark={id === 'S05' || id === 'S09'} />
      <div
        style={{
          position: 'absolute',
          left: 12,
          bottom: 40,
          padding: '3px 8px',
          borderRadius: 6,
          background: 'rgba(255,90,31,0.14)',
          color: C.accentInk,
          font: `600 11px ${F.text}`,
          letterSpacing: '0.04em',
        }}
      >
        PLACEHOLDER {id}
      </div>
    </div>
  );
};

const StatusBar: React.FC<{dark?: boolean}> = ({dark}) => (
  <div
    style={{
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      height: 54,
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '0 34px 0 46px',
      font: `600 17px ${F.text}`,
      color: dark ? '#fff' : C.ink,
    }}
  >
    <span>9:41</span>
    <span style={{display: 'flex', gap: 6, alignItems: 'center'}}>
      <span style={{width: 18, height: 11, borderRadius: 2, background: 'currentColor', opacity: 0.9}} />
      <span style={{width: 26, height: 12, borderRadius: 4, border: '1.5px solid currentColor', padding: 1.5, opacity: 0.9}}>
        <span style={{display: 'block', width: '80%', height: '100%', borderRadius: 2, background: 'currentColor'}} />
      </span>
    </span>
  </div>
);

const ease = Easing.bezier(0.2, 0.9, 0.3, 1);
const ramp = (t: number, a: number, d = 10) =>
  interpolate(t, [a, a + d], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: ease});

const Nav: React.FC<{name: string; face: string; hr?: string}> = ({name, face, hr}) => (
  <div style={{position: 'absolute', top: 58, left: 20, right: 20, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'space-between'}}>
    <div style={{width: 36, height: 36, borderRadius: 18, background: C.fill, display: 'grid', placeItems: 'center', font: `600 15px ${F.text}`}}>F</div>
    <div style={{display: 'flex', alignItems: 'center', gap: 8, font: `600 17px ${F.text}`, color: C.ink}}>
      <div style={{width: 26, height: 26, borderRadius: 13, background: C.fill, overflow: 'hidden'}}>
        <Img src={staticFile(face)} style={{width: 26, height: 40, objectFit: 'cover', objectPosition: 'top'}} />
      </div>
      {name} <span style={{fontSize: 12, color: C.ink2}}>⌄</span>
    </div>
    <div style={{height: 32, minWidth: 36, padding: '0 10px', borderRadius: 16, background: hr ? C.fill : 'transparent', display: 'grid', placeItems: 'center', font: `600 15px ${F.text}`, color: C.ink}}>
      {hr ? <span><span style={{color: C.accent}}>♥</span> {hr}</span> : null}
    </div>
  </div>
);

const Composer: React.FC<{label?: string}> = ({label = 'Ask David'}) => (
  <div style={{position: 'absolute', left: 20, right: 20, bottom: 42, height: 52, borderRadius: 26, background: C.fill, display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 6px 0 20px'}}>
    <span style={{font: `400 17px ${F.text}`, color: C.ink3}}>{label}</span>
    <div style={{width: 40, height: 40, borderRadius: 20, background: C.ink, display: 'grid', placeItems: 'center'}}>
      <Wave color="#fff" />
    </div>
  </div>
);

const Wave: React.FC<{color: string; t?: number; playing?: boolean}> = ({color, t = 0, playing}) => (
  <div style={{display: 'flex', gap: 3, alignItems: 'center', height: 18}}>
    {[0, 1, 2, 3].map((i) => (
      <div key={i} style={{width: 3, borderRadius: 2, background: color, height: playing ? 6 + 10 * (0.5 + 0.5 * Math.sin(t / 4.3 + i * 1.3)) : [8, 14, 10, 6][i]}} />
    ))}
  </div>
);

const VoiceGlow: React.FC<{level: number; dark?: boolean}> = ({level, dark}) => (
  <div
    style={{
      position: 'absolute',
      left: -60,
      right: -60,
      bottom: -40,
      height: 180 + 90 * level,
      background: 'radial-gradient(ellipse at 50% 100%, #FF5A1F 0%, #FF9A3D 35%, rgba(255,184,77,0.35) 60%, transparent 75%)',
      opacity: dark ? 0.8 : 0.55,
      filter: 'blur(18px)',
    }}
  />
);

const VoiceBar: React.FC<{label: string; dark?: boolean}> = ({label, dark}) => (
  <div style={{position: 'absolute', left: 20, right: 20, bottom: 42, height: 52, borderRadius: 26, background: dark ? C.workoutFill : '#fff', boxShadow: dark ? 'none' : '0 8px 24px rgba(0,0,0,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 6px 0 20px'}}>
    <span style={{font: `500 15px ${F.text}`, color: dark ? '#fff' : C.ink}}>{label}</span>
    <div style={{display: 'flex', gap: 8}}>
      <div style={{width: 40, height: 40, borderRadius: 20, background: dark ? '#2c2c2e' : C.fill}} />
      <div style={{width: 40, height: 40, borderRadius: 20, background: dark ? '#fff' : C.ink, color: dark ? C.ink : '#fff', display: 'grid', placeItems: 'center', font: `600 16px ${F.text}`}}>✕</div>
    </div>
  </div>
);

const Words: React.FC<{text: string; t: number; from: number; perWord?: number; style?: React.CSSProperties}> = ({text, t, from, perWord = 5, style}) => (
  <div style={style}>
    {text.split(' ').map((w, i) => {
      const a = ramp(t, from + i * perWord, 5);
      return (
        <span key={i} style={{opacity: a, display: 'inline-block', translate: `0 ${(1 - a) * 4}px`, marginRight: '0.25em'}}>
          {w}
        </span>
      );
    })}
  </div>
);

// ---------------------------------------------------------------- S01–S10 stand-ins
type PProps = {t: number; cues: Cues};

const S01: React.FC<PProps> = ({t}) => {
  const {fps} = useVideoConfig();
  const up = spring({frame: t - 4, fps, config: {stiffness: 160, damping: 16}});
  return (
    <div style={{position: 'absolute', inset: 0, background: '#fff', opacity: ramp(t, 0, 12)}}>
      <Nav name="David" face="img/david-cutout.png" />
      <Img src={staticFile('img/david-wave-cutout.png')} style={{position: 'absolute', left: 95, top: 170, width: 200, scale: `${0.7 + 0.3 * up}`, translate: `0 ${(1 - up) * 40}px`, transformOrigin: '50% 100%'}} />
      <div style={{position: 'absolute', left: 20, right: 20, top: 560, textAlign: 'center', font: `700 34px/40px ${F.display}`, letterSpacing: '-0.02em', color: C.ink, opacity: ramp(t, 14)}}>Hey Fynn.</div>
      <div style={{position: 'absolute', left: 20, right: 20, top: 608, textAlign: 'center', font: `400 15px ${F.text}`, color: C.ink2, opacity: ramp(t, 20)}}>Last run yesterday · 5:20 /km</div>
      <Composer />
    </div>
  );
};

const S02: React.FC<PProps> = ({t}) => {
  const {fps} = useVideoConfig();
  const state = t < 14 ? 0 : t < 40 ? 1 : t < 56 ? 2 : 3;
  const pop = spring({frame: t - 40, fps, config: {stiffness: 400, damping: 22}});
  const beat = 0.5 + 0.5 * Math.cos(((t % 25) / 25) * Math.PI * 2);
  return (
    <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
      <div style={{position: 'absolute', left: 20, top: 120, font: `700 34px/40px ${F.display}`, letterSpacing: '-0.02em'}}>Connect your watch</div>
      <div style={{position: 'absolute', left: 20, right: 20, top: 176, font: `400 17px/24px ${F.text}`, color: C.ink2}}>David coaches from your live heart rate.</div>
      <div style={{position: 'absolute', left: 20, right: 20, top: 250, borderRadius: 20, border: `1px solid ${C.hairline}`}}>
        {[
          {n: 'Wahoo ELEMNT', tile: '#0A0A0A', live: true},
          {n: 'Strava', tile: '#FC4C02', live: false},
        ].map((r, i) => (
          <div key={r.n} style={{height: 64, display: 'flex', alignItems: 'center', padding: '0 16px', gap: 12, borderTop: i ? `1px solid ${C.hairline}` : 'none'}}>
            <div style={{width: 32, height: 32, borderRadius: 10, background: r.tile}} />
            <div style={{flex: 1, font: `500 17px ${F.text}`}}>{r.n}</div>
            {r.live ? (
              state === 0 ? (
                <Pill>Connect</Pill>
              ) : state === 1 ? (
                <span style={{font: `500 15px ${F.text}`, color: C.ink2}}>Connecting…</span>
              ) : state === 2 ? (
                <span style={{font: `600 15px ${F.text}`, color: C.positive, scale: `${0.6 + 0.4 * pop}`}}>✓ Connected</span>
              ) : (
                <span style={{font: `600 17px ${F.text}`, color: C.ink, display: 'flex', alignItems: 'center', gap: 6}}>
                  <span style={{color: C.accent, scale: `${1 + 0.18 * beat}`, display: 'inline-block'}}>♥</span> 72 bpm
                </span>
              )
            ) : (
              <Pill>Sign in</Pill>
            )}
          </div>
        ))}
      </div>
      <div style={{position: 'absolute', left: 20, right: 20, bottom: 42, height: 54, borderRadius: 27, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', font: `600 17px ${F.text}`}}>Continue</div>
    </div>
  );
};

const Pill: React.FC<{children: React.ReactNode}> = ({children}) => (
  <span style={{padding: '7px 14px', borderRadius: 16, background: C.fill, font: `600 15px ${F.text}`}}>{children}</span>
);

const S03: React.FC<PProps> = ({t, cues}) => {
  const {fps} = useVideoConfig();
  const sw = spring({frame: t - (cues.swipe ?? 1e9), fps, config: {stiffness: 260, damping: 30}});
  const coaches = [
    {n: 'David', role: 'Warm, direct, always on your side', img: 'img/david-cutout.png', line: 'Hey Fynn! Ready when you are.', speak: cues.l1 ?? 0},
    {n: 'Gavid Doggins', role: 'Drill sergeant. No mercy.', img: 'img/gavid-cutout.png', line: "Who's gonna carry the boats?!", speak: cues.l2 ?? 1e9},
  ];
  const cur = sw > 0.5 ? 1 : 0;
  const c = coaches[cur];
  const createTap = ramp(t, cues.create ?? 1e9, 4);
  return (
    <div style={{position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.32)'}}>
      <div style={{position: 'absolute', left: 0, right: 0, top: 54, bottom: 0, background: '#fff', borderRadius: '28px 28px 0 0'}}>
        <div style={{width: 36, height: 5, borderRadius: 3, background: '#D1D1D6', margin: '8px auto 0'}} />
        <div style={{position: 'absolute', left: 20, top: 26, font: `700 22px ${F.display}`}}>Choose your coach</div>
        <div style={{position: 'absolute', left: 0, top: 80, width: 390, height: 360, overflow: 'hidden'}}>
          {coaches.map((k, i) => {
            const pos = i - sw; // 0 = centre
            const isCur = Math.abs(pos) < 0.5;
            return (
              <Img
                key={k.n}
                src={staticFile(k.img)}
                style={{
                  position: 'absolute',
                  left: 195 - 110 + pos * 215,
                  bottom: 0,
                  width: 220,
                  height: 340,
                  objectFit: 'contain',
                  objectPosition: 'bottom',
                  opacity: isCur ? 1 : 0.35,
                  scale: `${isCur ? 1 : 0.82}`,
                  transformOrigin: '50% 100%',
                  translate: `0 ${t > k.speak && t < k.speak + 60 ? -4 * Math.abs(Math.sin(t / 4.5)) : 0}px`,
                }}
              />
            );
          })}
        </div>
        <div style={{position: 'absolute', left: 20, right: 20, top: 456, textAlign: 'center'}}>
          <div style={{font: `700 22px ${F.display}`}}>{c.n}</div>
          <div style={{font: `400 15px ${F.text}`, color: C.ink2, marginTop: 4}}>{c.role}</div>
          <div style={{margin: '14px auto 0', display: 'inline-flex', gap: 10, alignItems: 'center', padding: '10px 14px', borderRadius: 18, background: C.fill, font: `400 15px/20px ${F.text}`, opacity: ramp(t, c.speak, 6)}}>
            <Wave color={C.accent} t={t} playing={t > c.speak && t < c.speak + 55} />
            “{c.line}”
          </div>
        </div>
        <div style={{position: 'absolute', left: 20, right: 20, bottom: 96, height: 54, borderRadius: 27, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', font: `600 17px ${F.text}`}}>
          Coach with {c.n.split(' ')[0]}
        </div>
        <div style={{position: 'absolute', left: 0, right: 0, bottom: 52, textAlign: 'center', font: `500 17px ${F.text}`}}>
          <span style={{padding: '6px 14px', borderRadius: 16, background: createTap > 0 ? C.fill : 'transparent', scale: `${1 - 0.03 * createTap}`, display: 'inline-block'}}>📷 Create your own</span>
        </div>
      </div>
    </div>
  );
};

const S04: React.FC<PProps> = ({t, cues}) => {
  const {fps} = useVideoConfig();
  const name = cues.name ?? 40;
  const sculpt = cues.sculpt ?? 90;
  const reveal = cues.reveal ?? 130;
  const lift = spring({frame: t - 10, fps, config: {stiffness: 300, damping: 28}});
  if (t < name) {
    // photo library, bear tile lifts out
    return (
      <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
        <div style={{position: 'absolute', left: 20, top: 66, font: `600 17px ${F.text}`}}>Photos</div>
        <div style={{position: 'absolute', left: 0, top: 104, display: 'grid', gridTemplateColumns: 'repeat(3, 129px)', gap: 1.5}}>
          {Array.from({length: 15}).map((_, i) => (
            <div key={i} style={{width: 129, height: 129, background: ['#c9c2b8', '#9aa3a8', '#b7a99a', '#8f9b86', '#d6d0c4'][i % 5], opacity: i === 4 ? 1 : 1 - 0.45 * lift}}>
              {i === 4 ? (
                <Img src={staticFile('img/bruno-photo.png')} style={{width: 129, height: 129, objectFit: 'cover', scale: `${1 + 0.08 * lift}`, borderRadius: 12 * lift, boxShadow: `0 18px 40px rgba(0,0,0,${0.28 * lift})`}} />
              ) : null}
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (t < sculpt) {
    const lt = t - name;
    return (
      <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
        <div style={{position: 'absolute', left: 20, top: 70, font: `700 22px ${F.display}`}}>Your coach</div>
        <Img src={staticFile('img/bruno-photo.png')} style={{position: 'absolute', left: 139, top: 116, width: 112, height: 112, borderRadius: 56, objectFit: 'cover'}} />
        <Field label="Name" value={'Bruno'.slice(0, Math.max(0, Math.floor((lt - 4) / 2)))} top={262} />
        <div style={{position: 'absolute', left: 20, right: 20, top: 352}}>
          <div style={{font: `500 13px ${F.text}`, color: C.ink2, marginBottom: 6}}>How should he talk?</div>
          <div style={{minHeight: 80, borderRadius: 14, background: C.fill, padding: '12px 14px'}}>
            <Words text="Gruff Berlin bear. Short sentences. Zero excuses." t={lt} from={14} perWord={2.6} style={{font: `400 17px/24px ${F.text}`}} />
          </div>
        </div>
        <div style={{position: 'absolute', left: 20, right: 20, bottom: 42, height: 54, borderRadius: 27, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', font: `600 17px ${F.text}`}}>Sculpt my coach</div>
      </div>
    );
  }
  if (t < reveal) {
    const lt = t - sculpt;
    const prog = interpolate(lt, [0, reveal - sculpt], [0.08, 1], {extrapolateRight: 'clamp'});
    const sh = ((lt % 40) / 40) * 2 - 0.5;
    return (
      <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
        <div style={{position: 'absolute', left: 95, top: 220, width: 200, height: 200, borderRadius: 100, background: `conic-gradient(${C.accent} ${prog * 360}deg, ${C.fill} 0deg)`}} />
        <div style={{position: 'absolute', left: 103, top: 228, width: 184, height: 184, borderRadius: 92, overflow: 'hidden'}}>
          <Img src={staticFile('img/bruno-photo.png')} style={{width: 184, height: 184, objectFit: 'cover'}} />
          <div style={{position: 'absolute', inset: 0, background: `linear-gradient(105deg, transparent ${sh * 100 - 20}%, rgba(255,255,255,0.55) ${sh * 100}%, transparent ${sh * 100 + 20}%)`}} />
        </div>
        <div style={{position: 'absolute', left: 0, right: 0, top: 460, textAlign: 'center', font: `700 22px ${F.display}`}}>Sculpting Bruno…</div>
        <div style={{position: 'absolute', left: 0, right: 0, top: 494, textAlign: 'center', font: `400 15px ${F.text}`, color: C.ink2}}>Turning your photo into a coach</div>
      </div>
    );
  }
  const rv = spring({frame: t - reveal, fps, config: {stiffness: 220, damping: 16}});
  return (
    <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
      <div style={{position: 'absolute', left: 105, top: 452, width: 180, height: 22, borderRadius: '50%', background: 'rgba(0,0,0,0.08)', scale: `${0.4 + 0.6 * rv} 1`}} />
      <Img src={staticFile('img/bruno-cutout.png')} style={{position: 'absolute', left: 65, top: 110, width: 260, height: 360, objectFit: 'contain', objectPosition: 'bottom', scale: `${0.6 + 0.4 * rv}`, translate: `0 ${(1 - rv) * 24}px`, opacity: Math.min(1, rv * 2), transformOrigin: '50% 100%'}} />
      <div style={{position: 'absolute', left: 0, right: 0, top: 500, textAlign: 'center', font: `700 34px ${F.display}`, letterSpacing: '-0.02em', opacity: ramp(t, reveal + 5, 12), translate: `0 ${(1 - ramp(t, reveal + 5, 12)) * 12}px`}}>Meet Bruno.</div>
      <div style={{position: 'absolute', left: 30, right: 30, top: 560, textAlign: 'center', opacity: ramp(t, reveal + 10, 8)}}>
        <span style={{display: 'inline-flex', gap: 10, alignItems: 'center', padding: '10px 14px', borderRadius: 18, background: C.fill, font: `400 15px/20px ${F.text}`}}>
          <Wave color={C.accent} t={t} playing={t > (cues.l3 ?? 0) && t < (cues.l3 ?? 0) + 90} />“I'm Bruno. Less talking. More running.”
        </span>
      </div>
      <div style={{position: 'absolute', left: 20, right: 20, bottom: 42, height: 54, borderRadius: 27, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', font: `600 17px ${F.text}`, opacity: ramp(t, reveal + 15, 10)}}>Start running with Bruno</div>
    </div>
  );
};

const Field: React.FC<{label: string; value: string; top: number}> = ({label, value, top}) => (
  <div style={{position: 'absolute', left: 20, right: 20, top}}>
    <div style={{font: `500 13px ${F.text}`, color: C.ink2, marginBottom: 6}}>{label}</div>
    <div style={{height: 48, borderRadius: 14, background: C.fill, padding: '0 14px', display: 'flex', alignItems: 'center', font: `400 17px ${F.text}`}}>{value}</div>
  </div>
);

const LiveRun: React.FC<PProps & {user: string; reply: string; replyAt: number}> = ({t, cues, user, reply, replyAt}) => (
  <div style={{position: 'absolute', inset: 0, background: '#000', color: '#fff'}}>
    <div style={{position: 'absolute', left: 24, top: 66, font: `500 17px ${F.text}`, color: C.workoutInk2, fontVariantNumeric: 'tabular-nums'}}>08:46 · Bruno</div>
    <div style={{position: 'absolute', left: 24, top: 120, font: `700 96px/96px ${F.rounded}`, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums'}}>5:12</div>
    <div style={{position: 'absolute', left: 26, top: 222, font: `500 13px ${F.text}`, color: C.workoutInk2}}>
      Pace /km · <span style={{color: C.accent}}>−8 s vs. yesterday</span>
    </div>
    <div style={{position: 'absolute', left: 24, top: 262, display: 'flex', gap: 40}}>
      <Metric v="158" l="Heart rate" />
      <Metric v="1.6" l="km" />
    </div>
    <div style={{position: 'absolute', left: 20, right: 20, top: 400, borderRadius: 20, background: C.workoutFill, padding: '14px 16px'}}>
      <Words text={user} t={t} from={cues.user ?? 0} perWord={cues.userPer ?? 5} style={{font: `400 16px/22px ${F.text}`, color: C.workoutInk2}} />
      {t > replyAt ? <Words text={reply} t={t} from={replyAt} perWord={11} style={{font: `500 17px/24px ${F.text}`, color: '#fff', marginTop: 10}} /> : null}
    </div>
    <VoiceGlow level={t > replyAt ? 0.6 + 0.4 * Math.abs(Math.sin(t / 3)) : 0.2} dark />
    <VoiceBar label={t > replyAt ? 'Bruno is speaking' : 'Listening'} dark />
  </div>
);

const Metric: React.FC<{v: string; l: string}> = ({v, l}) => (
  <div>
    <div style={{font: `700 34px/38px ${F.rounded}`, fontVariantNumeric: 'tabular-nums'}}>{v}</div>
    <div style={{font: `500 13px ${F.text}`, color: C.workoutInk2}}>{l}</div>
  </div>
);

const S05: React.FC<PProps> = ({t, cues}) => (
  <LiveRun t={t} cues={cues} user="Bruno, am I faster than yesterday?" reply="Eight seconds faster than yesterday. Heart rate's fine. Don't drop it now." replyAt={cues.reply ?? 70} />
);

const Chat: React.FC<{t: number; user: string; userAt?: number; userPer?: number; children?: React.ReactNode; hr?: string; speaking?: boolean}> = ({t, user, userAt = 0, userPer = 4, children, hr = '158', speaking}) => (
  <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
    <Nav name="Bruno" face="img/bruno-cutout.png" hr={hr} />
    <div style={{position: 'absolute', right: 20, top: 128, maxWidth: 280, padding: '10px 14px', borderRadius: 20, background: C.fill, font: `400 16px/22px ${F.text}`}}>
      <Words text={user} t={t} from={userAt} perWord={userPer} />
    </div>
    {children}
    <VoiceGlow level={speaking ? 0.6 + 0.4 * Math.abs(Math.sin(t / 3)) : 0.15} />
    <VoiceBar label={speaking ? 'Bruno is speaking' : 'Listening'} />
  </div>
);

export const PushChart: React.FC<{t: number; big?: boolean}> = ({t, big}) => {
  // cumulative push-ups over the month (day 1 → today, day 28) vs. the 400 goal
  const pts = [0, 20, 35, 35, 60, 80, 95, 95, 120, 140, 150, 170, 170, 190, 210, 225, 240, 240, 260, 280, 295, 310, 310, 330, 345, 360, 370, 380];
  const W = big ? 680 : 310;
  const H = big ? 300 : 140;
  const x = (i: number) => (i / 30) * W;
  const y = (v: number) => H - (v / 440) * H;
  const d = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const draw = interpolate(t, [4, 40], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.65, 0, 0.35, 1)});
  const count = Math.round(380 * interpolate(t, [4, 40], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)}));
  const len = W * 1.6;
  const end = pts.length - 1;
  return (
    <div style={{fontFamily: F.text}}>
      <div style={{font: `600 ${big ? 26 : 15}px ${F.text}`, color: C.ink}}>Push-ups this month</div>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 8, marginTop: big ? 6 : 2}}>
        <span style={{font: `700 ${big ? 72 : 34}px ${F.rounded}`, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', color: C.ink}}>{count}</span>
        <span style={{font: `600 ${big ? 30 : 15}px ${F.text}`, color: C.ink2}}>/ 400</span>
        <span style={{marginLeft: 'auto', font: `600 ${big ? 22 : 13}px ${F.text}`, color: C.accentInk}}>20 to go</span>
      </div>
      <svg width={W + 16} height={H + (big ? 40 : 24)} style={{marginTop: big ? 16 : 8, overflow: 'visible'}}>
        <line x1={0} x2={W} y1={y(400)} y2={y(400)} stroke={C.ink3} strokeWidth={big ? 2 : 1.2} strokeDasharray={big ? '8 8' : '4 4'} />
        <text x={W} y={y(400) - 8} textAnchor="end" fontSize={big ? 18 : 10} fill={C.ink2} fontFamily={F.text}>Goal 400</text>
        <path d={`${d} L${x(end)},${H} L0,${H} Z`} fill={C.accent} opacity={0.1 * draw} />
        <path d={d} fill="none" stroke={C.accent} strokeWidth={big ? 5 : 2.5} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={len} strokeDashoffset={len * (1 - draw)} />
        <circle cx={x(end)} cy={y(380)} r={(big ? 8 : 4) * ramp(t, 38, 6)} fill={C.accent} />
        <line x1={0} x2={W} y1={H} y2={H} stroke={C.hairline} strokeWidth={1} />
        {[1, 8, 15, 22, 29].map((dd) => (
          <text key={dd} x={x(dd - 1)} y={H + (big ? 28 : 16)} fontSize={big ? 16 : 10} fill={C.ink2} fontFamily={F.text}>
            Nov {dd}
          </text>
        ))}
      </svg>
      <div style={{marginTop: big ? 10 : 4, font: `500 ${big ? 16 : 11}px ${F.text}`, color: C.ink2}}>F13 Espresso</div>
    </div>
  );
};

const S06: React.FC<PProps> = ({t, cues}) => {
  const r = cues.reply ?? 50;
  return (
    <Chat t={t} user="Bruno, what's my push-up count this month?" userAt={cues.user} userPer={cues.userPer} speaking={t > r && t < r + 110}>
      {t > r ? (
        <div style={{position: 'absolute', left: 20, right: 20, top: 196}}>
          <Words text="Three hundred eighty. Twenty short of four hundred. Get down." t={t} from={r} perWord={9} style={{font: `400 17px/24px ${F.text}`}} />
          <div style={{marginTop: 14, borderRadius: 20, border: `1px solid ${C.hairline}`, padding: 16, opacity: ramp(t, r + 4, 12), translate: `0 ${(1 - ramp(t, r + 4, 12)) * 16}px`}}>
            <PushChart t={t - r - 4} />
          </div>
        </div>
      ) : null}
    </Chat>
  );
};

const S07: React.FC<PProps> = ({t, cues}) => {
  const tool = cues.tool ?? 30;
  const done = cues.done ?? 58;
  const r = cues.reply ?? 62;
  const spin = (t * 13) % 360;
  return (
    <Chat t={t} user="How many meters home?" userAt={cues.user} userPer={cues.userPer} speaking={t > r && t < r + 90}>
      <div style={{position: 'absolute', left: 20, right: 20, top: 190, opacity: ramp(t, tool, 8), translate: `0 ${(1 - ramp(t, tool, 8)) * 8}px`}}>
        <div style={{display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', borderRadius: 16, border: `1px solid ${C.hairline}`}}>
          <div style={{width: 28, height: 28, borderRadius: 8, background: '#fff', border: `1px solid ${C.hairline}`, display: 'grid', placeItems: 'center', font: `700 14px ${F.text}`, color: '#4285F4'}}>G</div>
          <div style={{flex: 1}}>
            <div style={{font: `600 15px ${F.text}`}}>Google Maps · Directions</div>
            <div style={{font: `400 13px ${F.text}`, color: C.ink2}}>{t < done ? 'Finding the way home…' : '350 m · 2 min'}</div>
          </div>
          {t < done ? (
            <div style={{width: 20, height: 20, borderRadius: 10, border: `2.5px solid ${C.hairline}`, borderTopColor: C.ink, rotate: `${spin}deg`}} />
          ) : (
            <div style={{width: 22, height: 22, borderRadius: 11, background: C.positive, color: '#fff', display: 'grid', placeItems: 'center', font: `700 13px ${F.text}`, scale: `${0.6 + 0.4 * ramp(t, done, 6)}`}}>✓</div>
          )}
        </div>
        {t > r ? <Words text="Three hundred fifty metres. Two minutes at this pace." t={t} from={r} perWord={9} style={{font: `400 17px/24px ${F.text}`, marginTop: 16}} /> : null}
      </div>
    </Chat>
  );
};

const S09: React.FC<PProps> = ({t}) => {
  const {fps} = useVideoConfig();
  const jump = spring({frame: t - 6, fps, config: {stiffness: 200, damping: 10}});
  return (
    <div style={{position: 'absolute', inset: 0, background: '#000', color: '#fff'}}>
      <div style={{position: 'absolute', left: 45, right: 45, top: 360, height: 60, background: 'radial-gradient(ellipse at 50% 50%, rgba(255,90,31,0.55), transparent 70%)', filter: 'blur(10px)'}} />
      <Img src={staticFile('bruno/bruno-celebrate-cutout.png')} style={{position: 'absolute', left: 75, top: 70, width: 240, height: 330, objectFit: 'contain', objectPosition: 'bottom', translate: `0 ${-30 * Math.sin(Math.min(1, jump) * Math.PI)}px`}} />
      <div style={{position: 'absolute', left: 0, right: 0, bottom: 0, height: 420, background: '#fff', color: C.ink, borderRadius: '28px 28px 0 0', translate: `0 ${(1 - ramp(t, 8, 14)) * 420}px`}}>
        <div style={{position: 'absolute', left: 24, top: 26, font: `700 28px ${F.display}`, letterSpacing: '-0.02em'}}>That's how it's done.</div>
        <div style={{position: 'absolute', left: 24, right: 24, top: 86, display: 'grid', gridTemplateColumns: '1fr 1fr', rowGap: 22}}>
          {[
            ['3.2', 'km'],
            ['17:40', 'Time'],
            ['5:31', 'Avg pace /km'],
            ['176', 'Peak bpm'],
          ].map(([v, l], i) => (
            <div key={l} style={{opacity: ramp(t, 16 + i * 3, 8)}}>
              <div style={{font: `700 34px ${F.rounded}`, fontVariantNumeric: 'tabular-nums', color: l === 'Peak bpm' ? C.accentInk : C.ink}}>{v}</div>
              <div style={{font: `500 13px ${F.text}`, color: C.ink2}}>{l}</div>
            </div>
          ))}
        </div>
        <div style={{position: 'absolute', left: 24, right: 24, bottom: 42, height: 54, borderRadius: 27, background: C.ink, color: '#fff', display: 'grid', placeItems: 'center', font: `600 17px ${F.text}`}}>Done</div>
      </div>
    </div>
  );
};

const S10: React.FC<PProps> = ({t, cues}) => {
  const s = cues.speak ?? 10;
  const level = t > s ? 0.5 + 0.5 * Math.abs(Math.sin(t / 2.6)) : ramp(t, 0, 15) * 0.25;
  return (
    <div style={{position: 'absolute', inset: 0, background: '#fff'}}>
      <Nav name="Bruno" face="img/bruno-cutout.png" />
      <div style={{position: 'absolute', left: 20, right: 20, top: 300, textAlign: 'center', font: `500 22px/30px ${F.display}`, color: C.ink, opacity: ramp(t, s, 10)}}>
        <Words text="Solid work, Fynn. Same time tomorrow. Seven sharp." t={t} from={s} perWord={10} />
      </div>
      <VoiceGlow level={level} />
      <VoiceBar label={t > s ? 'Bruno is speaking' : 'Listening'} />
    </div>
  );
};

const PLACEHOLDERS: Record<string, React.FC<PProps>> = {S01, S02, S03, S04, S05, S06, S07, S09, S10};
