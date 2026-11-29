import {AbsoluteFill, OffthreadVideo, Sequence, staticFile} from 'remotion';
import {SHOTS, SHOT_START, shotFrames} from './edl.ts';
import {PrivacyBlur} from './PrivacyBlur.tsx';

// Graded, conformed shots (scripts/conform.mjs) back to back. Audio comes from the mix.
export const Footage: React.FC = () => (
  <AbsoluteFill style={{backgroundColor: '#000'}}>
    {SHOTS.map((s) => (
      <Sequence key={s.id} name={`shot ${s.id}`} from={SHOT_START[s.id]} durationInFrames={shotFrames(s)} premountFor={30}>
        <OffthreadVideo src={staticFile(`shots/${s.id}.mp4`)} muted style={{width: 1920, height: 1080}} />
        <PrivacyBlur shot={s.id} />
      </Sequence>
    ))}
  </AbsoluteFill>
);
