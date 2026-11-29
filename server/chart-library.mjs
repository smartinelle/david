// A saved chart is an immutable snapshot in its coach turn. A revision is saved
// in the next turn, so athletes can return to either version.
import {sanitizeSvg} from './espresso.mjs';

const colors = {orange:'#ff5a1f',blue:'#365fc9',green:'#28805b',purple:'#7854b3'};
export const chartColors = Object.keys(colors);

// Plot area inside each chart's SVG viewBox, so clients can place a playhead
// or overlay without reverse-engineering the drawing.
export const LINE_PLOT = Object.freeze({left: 42, right: 287, top: 21, bottom: 94});
export const PLAN_PLOT = Object.freeze({left: 8, right: 312, top: 12, bottom: 62});
const PLAN_HEIGHTS = {easy: 16, steady: 33, hard: 50};

// Shape every chart the same way before it leaves the server, including
// snapshots stored by older builds (which may carry an internal art prompt).
export function publicChart(chart) {
  if (!chart || typeof chart !== 'object') return null;
  const {artPrompt, summary, ...rest} = chart;
  return {...rest, plot: rest.plot || {...(rest.metric === 'session_plan' ? PLAN_PLOT : LINE_PLOT)}};
}

function recolorSvg(raw, previous, next) {
  const clean = sanitizeSvg(raw);
  if (!clean) return null;
  if (previous === next) return clean;
  const targets = previous === 'orange'
    ? ['#ff5a1f', '#ea4b0a', '#f97316', '#ff6b35', '#e85d04', '#d9480f']
    : [colors[previous]];
  const pattern = new RegExp('((?:stroke|fill)=")(?:' + targets.join('|') + ')"', 'gi');
  return clean.replace(pattern, '$1' + colors[next] + '"');
}

export function reviseChart(original, parentTurnId, {color, title} = {}) {
  const {illustrationTurnId, series, ...chart} = publicChart(original);
  const previous = Object.hasOwn(colors, chart.color) ? chart.color : 'orange';
  const next = Object.hasOwn(colors, color) ? color : previous;
  const svg = recolorSvg(chart.svg, previous, next);
  if (!svg) return null;
  const illustration = chart.illustration ? recolorSvg(chart.illustration, previous, next) : null;
  // Change only the data series' presentation attributes; geometry, axis
  // labels, sample ranges, and the original artwork stay with this snapshot.
  return {...chart, svg, ...(illustration ? {illustration} : {}), parentTurnId, color:next,
    title:typeof title === 'string' && title.trim() ? title.trim().slice(0,80) : chart.title};
}

// Read supported time-based plans, including the step strings already stored
// by older builds. A distance or an ambiguous duration stays in text form.
function legacyBlocks(steps) {
  if (!Array.isArray(steps)) return null;
  const blocks = [];
  for (const step of steps) {
    if (typeof step !== 'string' || /\d\s*[-–]\s*\d|\d\s*(?:km|mi\b|meters|reps?\b)/i.test(step)) return null;
    const times = [...step.matchAll(/(\d+(?:\.\d+)?)\s*[- ]?\s*(minutes?|mins?|min\b|m\b|seconds?|secs?|s\b)\b/gi)];
    if (!times.length) return null;
    const repeat = step.match(/^\s*(\d+)\s*(?:x|×|sets?\b|rounds?\b|repeats?\b)/i);
    const count = repeat ? Number(repeat[1]) : 1;
    if (count < 1 || count*times.length+blocks.length > 160) return null;
    const cycle = times.map((m,i) => {
      const label = step.slice(m.index+m[0].length, times[i+1]?.index).trim() || (times.length===1 ? step : '');
      const seconds = Number(m[1]) * (/^m/i.test(m[2]) ? 60 : 1);
      const effort = /sprint|stride|fast|hard|accelerat|threshold/i.test(label) ? 'hard'
        : /tempo|steady|moderate/i.test(label) ? 'steady'
        : /jog|easy|recover|warm|cool|walk|rest/i.test(label) ? 'easy' : null;
      return {seconds,effort};
    });
    if(cycle.some(b=>!b.effort || !Number.isInteger(b.seconds) || b.seconds<=0)) return null;
    for(let n=0;n<count;n++) blocks.push(...cycle);
  }
  return blocks;
}

function timedBlocks(groups) {
  if (!Array.isArray(groups) || !groups.length) return null;
  const blocks = [];
  for (const group of groups) {
    if (!Number.isInteger(group?.repeat) || group.repeat < 1 || !Array.isArray(group.phases)
      || !group.phases.length || blocks.length + group.repeat * group.phases.length > 160) return null;
    if (!group.phases.every(p => Number.isInteger(p?.seconds) && p.seconds > 0
      && ['easy', 'steady', 'hard'].includes(p.effort))) return null;
    for (let i = 0; i < group.repeat; i++) blocks.push(...group.phases);
  }
  return blocks;
}

export function updatedPlan(turn, sport = null) {
  const steps = Array.isArray(turn.planSteps) ? turn.planSteps.filter(s => typeof s === 'string' && s.trim()).slice(0,20).map(s => s.slice(0,250)) : [];
  const timed = timedBlocks(turn.planGroups);
  const groups = timed ? turn.planGroups : null;
  const blocks = timed || legacyBlocks(steps);
  const seconds = blocks?.reduce((sum, block) => sum + block.seconds, 0);
  const minutes = seconds ? Math.max(1, Math.round(seconds / 60)) : turn.planMinutes;
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180 || seconds > 10800) return null;
  return {minutes, steps, ...(groups ? {groups} : {}), ...(sport === 'ride' ? {sport: 'ride'} : {})};
}

export function samePlan(a, b) {
  if (!a || !b || a.minutes !== b.minutes) return false;
  const phases = plan => plan.groups ? timedBlocks(plan.groups) : legacyBlocks(plan.steps);
  const left = phases(a), right = phases(b);
  if (!left || !right) return JSON.stringify(a.steps) === JSON.stringify(b.steps);
  return left.length === right.length && left.every((p,i) => p.seconds === right[i].seconds && p.effort === right[i].effort);
}

export function planTimeline(plan) {
  if (!Number.isInteger(plan?.minutes)) return null;
  const blocks = plan.groups ? timedBlocks(plan.groups) : legacyBlocks(plan.steps);
  if (!blocks) return null;
  const total=blocks.reduce((sum,b)=>sum+b.seconds,0);
  if(total<=0 || (plan.groups ? Math.max(1,Math.round(total/60))!==plan.minutes : total!==plan.minutes*60)) return null;
  const endLabel = total % 60 ? Math.floor(total / 60) + ':' + String(total % 60).padStart(2, '0') : plan.minutes + ' min';
  let elapsed=0;
  const marks=blocks.map(({seconds,effort})=>{
    const {left, right, bottom} = PLAN_PLOT, width = right - left;
    const height=PLAN_HEIGHTS[effort];
    const x=left+width*elapsed/total;
    elapsed+=seconds;
    return '<rect x="'+x.toFixed(2)+'" y="'+(bottom-height)+'" width="'+(width*seconds/total).toFixed(2)+'" height="'+height+'" fill="'+(effort==='easy'?'#c2bcb1':'#ff5a1f')+'"/>';
  }).join('');
  return {title:'Session plan',metric:'session_plan',source:'plan',totalSeconds:total,
    ...(plan.sport ? {sport: plan.sport} : {}),
    phases:blocks.map(({seconds, effort}) => ({seconds, effort})),subtitle:plan.steps.join(' · '),
    svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 84">'+marks+'<text x="8" y="80" font-size="11">0</text><text x="312" y="80" text-anchor="end" font-size="11">'+endLabel+'</text></svg>',
    plot:{...PLAN_PLOT}, illustration:null};
}
