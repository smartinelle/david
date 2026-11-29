// The push-up chart exactly as F13 Espresso returned it (public/assets/demo/pushups-espresso.svg,
// embedded by scripts/sync-assets.mjs), themed the way the app does it (public/coach.css
// data-role hooks) and cropped to the plot like public/demo.js. Only the line draw-on is ours.
import {Easing, interpolate} from 'remotion';
import assets from './data/assets.json' with {type: 'json'};
import {C, F} from './theme.ts';

const RAW = (assets as {espresso?: string | null}).espresso ?? '';
const SVG = RAW
  // crop to the plot (demo.js: Espresso's footnote sits below it) and let CSS size it
  .replace(/viewBox="[^"]*"/, 'viewBox="14 34 620 330"')
  .replace(/ width="640" height="400"/, ' width="100%" height="100%"')
  // draw-on hooks on Espresso's own series paths (the file itself stays untouched)
  .replace(/(<g data-role="series">[\s\S]*?<\/g>)/, (g) => g.replace(/<path /g, '<path pathLength="1" '));

const THEME = `
.esp svg text { font-size: 21px; fill: ${C.ink2}; font-family: ${F.text}; }
.esp [data-role="background"] { fill: transparent; }
.esp [data-role="title"], .esp [data-role="caption"], .esp [data-role="axis-title"] { display: none; }
.esp [data-role="axis"] line { stroke: ${C.hairline}; stroke-width: 2; }
.esp g[data-role="axis"] ~ g[data-role="axis"] text { display: none; }
.esp [data-role="grid"] line { stroke: ${C.hairline}; stroke-width: 1.5; stroke-dasharray: none; }
.esp [data-role="series"] path { stroke: ${C.accent}; stroke-dasharray: 1; stroke-dashoffset: calc(1 - var(--draw)); }
.esp [data-role="series"] path + path { stroke-width: 6; }
.esp [data-role="point"] { r: calc(9px * var(--dot)); fill: ${C.accent}; stroke: #fff; stroke-width: 4; }
.esp [data-role="mark"] line, .esp line[data-role="mark"] { stroke: ${C.ink3}; stroke-width: 2.5; }
.esp text[data-role="label"] { stroke: none; fill: ${C.ink2}; }
`;

export const hasEspresso = RAW.length > 0;

/** t = frames since the card appeared */
export const EspressoPushChart: React.FC<{t: number}> = ({t}) => {
  const draw = interpolate(t, [4, 40], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.bezier(0.65, 0, 0.35, 1)});
  const dot = interpolate(t, [38, 46], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.back(2))});
  const count = Math.round(380 * interpolate(t, [4, 40], [0, 1], {extrapolateLeft: 'clamp', extrapolateRight: 'clamp', easing: Easing.out(Easing.cubic)}));
  return (
    <div style={{fontFamily: F.text}}>
      <style>{THEME}</style>
      <div style={{font: `600 28px ${F.text}`, color: C.ink}}>Push-ups this month</div>
      <div style={{display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 6}}>
        <span style={{font: `700 80px ${F.rounded}`, letterSpacing: '-0.02em', fontVariantNumeric: 'tabular-nums', color: C.ink}}>{count}</span>
        <span style={{font: `600 32px ${F.text}`, color: C.ink2}}>/ 400</span>
        <span style={{marginLeft: 'auto', font: `600 26px ${F.text}`, color: C.accentInk}}>20 to go</span>
      </div>
      <div
        className="esp"
        style={{width: 690, height: 367, marginTop: 14, ['--draw' as string]: String(draw), ['--dot' as string]: String(dot)}}
        dangerouslySetInnerHTML={{__html: SVG}}
      />
      <div style={{marginTop: 12, font: `500 18px ${F.text}`, color: C.ink2}}>F13 Espresso</div>
    </div>
  );
};
