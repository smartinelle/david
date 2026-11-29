import {Composition} from 'remotion';
import {FPS, TOTAL_FRAMES} from './edl.ts';
import {Main} from './Main.tsx';

export const RemotionRoot: React.FC = () => (
  <Composition id="DavidLaunch" component={Main} durationInFrames={TOTAL_FRAMES} fps={FPS} width={1920} height={1080} />
);
