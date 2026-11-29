import {AbsoluteFill, useCurrentFrame} from 'remotion';
import blur from './data/blur.json' with {type: 'json'};

// Tracked privacy boxes per shot (scripts/track.py → src/data/blur.json).
// Each target is a list of per-frame boxes in 1920×1080 shot coordinates.
type Box = {f: number; x: number; y: number; w: number; h: number};
const DATA = blur as Record<string, {name: string; pad?: number; boxes: Box[]}[]>;

const boxAt = (boxes: Box[], f: number): Box | null => {
  if (!boxes.length || f < boxes[0].f || f > boxes[boxes.length - 1].f) return null;
  let lo = 0;
  while (lo < boxes.length - 1 && boxes[lo + 1].f <= f) lo++;
  return boxes[lo];
};

export const PrivacyBlur: React.FC<{shot: string}> = ({shot}) => {
  const frame = useCurrentFrame();
  const targets = DATA[shot];
  if (!targets) return null;
  return (
    <AbsoluteFill style={{pointerEvents: 'none'}}>
      {targets.map((t) => {
        const b = boxAt(t.boxes, frame);
        if (!b) return null;
        // the soft elliptical mask must still fully cover the box: grow by ~1.7 + pad
        const pad = t.pad ?? 10;
        const w = b.w * 1.7 + pad * 2;
        const h = b.h * 1.7 + pad * 2;
        return (
          <div
            key={t.name}
            style={{
              position: 'absolute',
              left: b.x + b.w / 2 - w / 2,
              top: b.y + b.h / 2 - h / 2,
              width: w,
              height: h,
              backdropFilter: 'blur(22px) saturate(0.9)',
              WebkitBackdropFilter: 'blur(22px) saturate(0.9)',
              maskImage: 'radial-gradient(closest-side, #000 86%, transparent 100%)',
              WebkitMaskImage: 'radial-gradient(closest-side, #000 86%, transparent 100%)',
            }}
          />
        );
      })}
    </AbsoluteFill>
  );
};
