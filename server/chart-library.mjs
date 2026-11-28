// A saved chart is an immutable snapshot in its coach turn. A revision is saved
// in the next turn, so athletes can return to either version.
import {sanitizeSvg} from './espresso.mjs';

const colors = {orange:'#ff5a1f',blue:'#365fc9',green:'#28805b',purple:'#7854b3'};
export const chartColors = Object.keys(colors);

export function reviseChart(original, parentTurnId, {color, title} = {}) {
  const {artPrompt, illustrationTurnId, ...chart} = original;
  const previous = Object.hasOwn(colors, chart.color) ? chart.color : 'orange';
  const next = Object.hasOwn(colors, color) ? color : previous;
  const svg = sanitizeSvg(chart.svg);
  if (!svg) return null;
  // Change only the data series' presentation attributes; geometry, axis
  // labels, sample ranges, and the original artwork stay with this snapshot.
  const swatch = new RegExp('((?:stroke|fill)=")' + colors[previous] + '"', 'gi');
  return {...chart, svg:svg.replace(swatch, '$1'+colors[next]+'"'), parentTurnId, color:next,
    title:typeof title === 'string' && title.trim() ? title.trim().slice(0,80) : chart.title};
}

// Read supported time-based plans, including the step strings already stored
// by older builds. A distance or an ambiguous duration stays in text form.
export function planTimeline(plan) {
  if (!Number.isInteger(plan?.minutes) || !Array.isArray(plan.steps)) return null;
  const blocks = [];
  for (const step of plan.steps) {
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
  const total=blocks.reduce((sum,b)=>sum+b.seconds,0);
  if(total<=0 || total!==plan.minutes*60) return null;
  let elapsed=0;
  const marks=blocks.map(({seconds,effort})=>{
    const height={easy:16,steady:33,hard:50}[effort];
    const x=8+304*elapsed/total;
    elapsed+=seconds;
    return '<rect x="'+x.toFixed(2)+'" y="'+(62-height)+'" width="'+(304*seconds/total).toFixed(2)+'" height="'+height+'" fill="'+(effort==='easy'?'#c2bcb1':'#ff5a1f')+'"/>';
  }).join('');
  return {title:'Session plan',metric:'session_plan',source:'plan',subtitle:plan.steps.join(' · '),
    svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 84">'+marks+'<text x="8" y="80" font-size="11">0</text><text x="312" y="80" text-anchor="end" font-size="11">'+plan.minutes+' min</text></svg>',
    illustration:null};
}
