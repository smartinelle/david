import React from 'react';
import {AbsoluteFill, Easing, interpolate, Sequence, spring, staticFile, useCurrentFrame, useVideoConfig} from 'remotion';
import {Audio} from '@remotion/media';
import assets from './data/assets.json' with {type: 'json'};
import {BrunoBig, type BrunoShot} from './Bruno.tsx';
import {Captions} from './Captions.tsx';
import {at, atSrc, END_FRAMES, END_START, HOOD_FRAMES, HOOD_START, shotFrames, SHOTS} from './edl.ts';
import {Footage} from './Footage.tsx';
import {HRCapsule} from './HRCapsule.tsx';
import {INAPP, BRUNO_PLAN, chartDown, chartUp, sprintAt, PHONE_KEYS as PHONE_KEYS_PLAN, SCREEN_PLAN, shotEnd, sprintPeak} from './cues.ts';
import {MeetDavid} from './MeetDavid.tsx';
import {line} from './lines.ts';
import {EndCard, UnderTheHood} from './Outro.tsx';
import {Phone, usePhoneGeo, type PhoneKey} from './Phone.tsx';
import {PushChart, Screen} from './Screens.tsx';
import {PHONE_A} from './theme.ts';
import {EspressoPushChart, hasEspresso} from './EspressoChart.tsx';
import {CreateLift, FinishLift, ToolLift, WhitePush} from './Lifts.tsx';

const PHONE_KEYS: PhoneKey[] = PHONE_KEYS_PLAN;
const SCREENS = SCREEN_PLAN;

const PhoneTrack: React.FC = () => {
  const frame = useCurrentFrame();
  const geo = usePhoneGeo(PHONE_KEYS);
  const scr = SCREENS.find((x) => frame >= x.from && frame < x.to);
  // the chart card lifts off the phone: phone dims while it is up
  const win = (a: number, b: number) => interpolate(frame, [a, a + 10, b, b + 10], [0, 0.45, 0.45, 0], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
  void win; // no veil on the phone while a card is lifted (Bruno stays full strength)
  const dim = 0;
  if (!scr) return null;
  return (
    <Phone geo={geo} dim={dim}>
      <Screen id={scr.id} t0={scr.t0} cues={scr.cues} map={scr.map} />
    </Phone>
  );
};

// chart card lifting off the phone (IG·02 style), line draws itself once big
const ChartLift: React.FC = () => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  if (frame < chartUp - 2 || frame > chartDown + 24) return null;
  const up = spring({frame: frame - chartUp, fps, config: {stiffness: 200, damping: 24}});
  const down = spring({frame: frame - chartDown, fps, config: {stiffness: 220, damping: 26}});
  const p = up - down; // 0 = in the phone, 1 = lifted
  // from the card's spot inside phone A to big, left of the phone
  const from = {x: PHONE_A.x + 30, y: PHONE_A.y + 300, s: 0.42};
  const to = {x: 80, y: 190, s: 0.85}; // left, clear of Fynn
  const x = from.x + (to.x - from.x) * p;
  const y = from.y + (to.y - from.y) * p;
  const sc = from.s + (to.s - from.s) * p;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: 780,
        padding: '40px 44px 34px',
        borderRadius: 36,
        background: '#fff',
        transformOrigin: '0 0',
        scale: `${sc}`,
        opacity: Math.min(1, p * 3),
        boxShadow: `0 ${30 * p}px ${60 * p}px rgba(0,0,0,${0.28 * p}), 0 4px 12px rgba(0,0,0,0.08)`,
      }}
    >
      {hasEspresso ? <EspressoPushChart t={frame - chartUp - 6} /> : <PushChart t={frame - chartUp - 6} big />}
    </div>
  );
};

const BRUNO: BrunoShot[] = BRUNO_PLAN;

// ---------------------------------------------------------------- audio
const MIX = (assets as {mix: boolean}).mix;

export const Main: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill style={{backgroundColor: '#000'}}>
      <Footage />

      <Sequence name="Meet David." from={at('hall', 0.35)} durationInFrames={shotFrames(SHOTS[1]) - 11} layout="absolute-fill">
        <MeetDavid dur={shotFrames(SHOTS[1]) - 11} />
      </Sequence>

      <HRCapsule
        hide={INAPP.map((x) => [x.start, x.end] as [number, number])}
        from={atSrc('f1', 2.95)}
        to={line('F2').from - 6}
        keys={[{at: atSrc('f1', 2.95), bpm: 158, pace: '5:12', delta: '−8 s'}]}
      />
      <HRCapsule
        hide={INAPP.map((x) => [x.start, x.end] as [number, number])}
        from={at('spr1', 0.3)}
        to={shotEnd('home1') - 4}
        keys={[
          {at: at('spr1', 0.3), bpm: 166, pace: '4:40'}, // held until he answers "Okay."
          {at: sprintAt + 4, bpm: 171, pace: '4:12'},
          {at: sprintPeak, bpm: 176, pace: '4:05', peak: true},
        ]}
      />


      <PhoneTrack />
      {/* Bruno only leaves the app for the reveal: drawn above the phone he pops out of */}
      {BRUNO.map((b, i) => (
        <BrunoBig key={i} shot={b} />
      ))}
      <ChartLift />
      <CreateLift />
      <ToolLift />
      <FinishLift />

      {frame < HOOD_START ? <Captions /> : null}
      <WhitePush />

      <Sequence name="Under the hood" from={HOOD_START} durationInFrames={HOOD_FRAMES} layout="absolute-fill">
        <UnderTheHood />
      </Sequence>
      <Sequence name="End card" from={END_START} durationInFrames={END_FRAMES} layout="absolute-fill">
        <EndCard />
        <AbsoluteFill
          style={{
            background: '#fff',
            opacity: interpolate(frame - END_START, [END_FRAMES - 12, END_FRAMES], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.in(Easing.quad)}),
          }}
        />
      </Sequence>

      {MIX ? <Audio src={staticFile('mix/mix.wav')} /> : null}
    </AbsoluteFill>
  );
};
