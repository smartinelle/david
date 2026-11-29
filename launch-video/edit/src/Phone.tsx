import React from 'react';
import {interpolate, spring, useCurrentFrame, useVideoConfig} from 'remotion';
import {PHONE_A, PHONE_B} from './theme.ts';

export type Geo = {x: number; y: number; w: number; h: number; o: number; r: number; ty?: number};
export type PhoneKey = {at: number; size: 'A' | 'B' | 'H' | 'HL' | 'off' | 'offB'; cut?: boolean};

const SIZES = {
  A: {...PHONE_A, o: 1, r: 0},
  B: {...PHONE_B, o: 1, r: 0},
  // hero: ~90 % of the frame height with a slight 3D turn toward Fynn (Bruno-in-app scenes)
  H: {w: 451, h: 972, x: 1920 - 150 - 451, y: 54, o: 1, r: 0, ty: -9},
  HL: {w: 451, h: 972, x: 90, y: 54, o: 1, r: 0, ty: 9},
  // off-screen states slide out to the right with a slight tilt
  off: {...PHONE_A, x: PHONE_A.x + 560, o: 0, r: 6},
  offB: {...PHONE_B, x: PHONE_B.x + 360, y: PHONE_B.y + 80, o: 0, r: 6},
};

const lerp = (a: Geo, b: Geo, p: number): Geo => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
  w: a.w + (b.w - a.w) * p,
  h: a.h + (b.h - a.h) * p,
  o: a.o + (b.o - a.o) * p,
  r: a.r + (b.r - a.r) * p,
  ty: (a.ty ?? 0) + ((b.ty ?? 0) - (a.ty ?? 0)) * p,
});

/** spring between consecutive size keys */
export const usePhoneGeo = (keys: PhoneKey[]): Geo => {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  let i = -1;
  for (let k = 0; k < keys.length; k++) if (keys[k].at <= frame) i = k;
  if (i < 0) return SIZES[keys[0]?.size === 'B' ? 'offB' : 'off'];
  const cur = SIZES[keys[i].size];
  const prev = i > 0 ? SIZES[keys[i - 1].size] : SIZES[keys[i].size === 'B' ? 'offB' : 'off'];
  // a key on a picture cut jumps there with the cut (no slide across the frame)
  const p = keys[i].cut ? 1 : spring({frame: frame - keys[i].at, fps, config: {stiffness: 170, damping: 22, mass: 1}});
  return lerp(prev, cur, p);
};

// iPhone-style frame: thin black bezel, titanium edge, dynamic island, soft shadow.
// Children are laid out in native 390×844 pt and scaled to the screen.
export const Phone: React.FC<{geo: Geo; children: React.ReactNode; dim?: number}> = ({geo, children, dim = 0}) => {
  const {x, y, w, h, o, r, ty = 0} = geo;
  if (o <= 0.001) return null;
  const bezel = w * 0.03;
  const radius = w * 0.165;
  const sw = w - bezel * 2;
  const sh = h - bezel * 2;
  const scale = sw / 390;
  return (
    <div
      style={{
        position: 'absolute',
        left: x,
        top: y,
        width: w,
        height: h,
        opacity: o,
        rotate: `${r}deg`,
        transform: ty ? `perspective(1800px) rotateY(${ty}deg)` : undefined,
        borderRadius: radius,
        background: 'linear-gradient(145deg, #3a3a3c 0%, #1c1c1e 30%, #0b0b0c 70%, #2c2c2e 100%)',
        boxShadow:
          '0 40px 80px rgba(0,0,0,0.38), 0 12px 28px rgba(0,0,0,0.28), inset 0 0 0 1.5px rgba(255,255,255,0.16)',
      }}
    >
      <div
        style={{
          position: 'absolute',
          left: bezel,
          top: bezel,
          width: sw,
          height: sh,
          borderRadius: radius - bezel,
          overflow: 'hidden',
          background: '#fff',
        }}
      >
        <div style={{position: 'absolute', left: 0, top: 0, width: 390, height: 844, scale: `${scale}`, transformOrigin: '0 0'}}>
          {children}
          {/* dynamic island */}
          <div
            style={{position: 'absolute', left: 195 - 62, top: 11, width: 124, height: 36, borderRadius: 18, background: '#000'}}
          />
        </div>
        {dim > 0 ? <div style={{position: 'absolute', inset: 0, background: `rgba(0,0,0,${dim})`}} /> : null}
        {/* glass sheen */}
        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(115deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0) 32%)',
            pointerEvents: 'none',
          }}
        />
      </div>
    </div>
  );
};

export const fadeIn = (f: number, a: number, d = 8) =>
  interpolate(f, [a, a + d], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp'});
