const glyphs = {
  brand: '<path d="m4 16 5-8h4l-5 8zm8 0 5-8h3l-5 8z" fill="currentColor" stroke="none"/>',
  overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-13 5h2m4 0h2"/>',
  pulse: '<path d="M2 12h5l3-8 4 16 3-8h5"/>',
  chart: '<path d="M4 4v16h16M8 15l4-4 4 2 4-6"/>',
  settings: '<path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="2" fill="var(--icon-surface, white)"/><circle cx="15" cy="17" r="2" fill="var(--icon-surface, white)"/>',
  wave: '<path d="M4 11v2m4-5v8m4-12v16m4-13v10m4-6v2"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  user: '<circle cx="12" cy="8" r="3"/><path d="M5 20v-2a4 4 0 0 1 4-4h6a4 4 0 0 1 4 4v2"/>',
  play: '<path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none"/>',
  start: '<path d="m8 5 12 7-12 7z"/>',
  pause: '<path d="M9 5v14m6-14v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  headphones: '<path d="M3 14v-2a9 9 0 0 1 18 0v2M3 15a2 2 0 0 1 2-2h1a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H5a2 2 0 0 1-2-2zm18 0a2 2 0 0 0-2-2h-1a1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h1a2 2 0 0 0 2-2z"/>',
  route: '<circle cx="6" cy="17" r="2"/><circle cx="18" cy="7" r="2"/><path d="M8 17h9a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  gauge: '<path d="M4 18a9 9 0 1 1 16 0M12 14l4-4M4 18h16"/><circle cx="12" cy="14" r="1"/>',
  heart: '<path d="M20.8 5.5a5 5 0 0 0-7 0L12 7.3l-1.8-1.8a5 5 0 0 0-7 7L12 21l8.8-8.5a5 5 0 0 0 0-7z"/>',
  check: '<path d="m5 12 4 4 10-10"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M5 16v4h14v-4"/>',
  strava: '<path d="m10 3 6 10h-4l-2-4-2 4H4zm6 10 2 4 2-4h3l-5 8-5-8z" stroke="none" fill="currentColor"/>',
  image: '<rect x="4" y="4" width="16" height="16" rx="2"/><circle cx="9" cy="9" r="1"/><path d="m4 16 5-4 4 4 3-3 4 4"/>',
};

function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${glyphs[name]}</svg>`;
}

const pages = { overview: 'Overview', plan: 'Plan', live: 'Live Coach', debrief: 'Debrief', settings: 'Settings' };
const personalities = {
  Balanced: { description: 'Calm encouragement with clear pace reminders.', rate: 0.96, pitch: 1, greeting: 'Keep it comfortable today. Let the first few minutes come to you.' },
  Focused: { description: 'Short cues and more attention to the numbers.', rate: 1.05, pitch: 0.92, greeting: 'Start easy. Check your pace after the warm-up and build gradually.' },
  Energetic: { description: 'Upbeat encouragement when you need a lift.', rate: 1.1, pitch: 1.08, greeting: 'Let’s get moving! Loose shoulders, easy steps. You’ve got this.' },
};
const options = {
  steady: { name: 'Steady aerobic run', duration: 40, pace: '5:45–6:15', target: 360, description: 'Keep it conversational and settle into a pace you can hold.', phases: [['Warm-up', 8, 'Start easy'], ['Steady effort', 26, 'Conversational effort'], ['Cool-down', 6, 'Ease off gradually']] },
  easy: { name: 'Easy recovery run', duration: 25, pace: '6:15–6:45', target: 390, description: 'Give yourself an easy day with relaxed strides and no pace pressure.', phases: [['Warm-up', 5, 'Start easy'], ['Easy effort', 15, 'Keep your shoulders relaxed'], ['Cool-down', 5, 'Slow to a relaxed jog']] },
  tempo: { name: 'Tempo session', duration: 35, pace: '5:10–5:30', target: 320, description: 'Build into a comfortably hard effort and finish with an easy jog.', phases: [['Warm-up', 10, 'Build gradually'], ['Tempo effort', 15, 'Strong and controlled'], ['Cool-down', 10, 'Return to an easy jog']] },
};
const history = [5.2, 0, 7.4, 3.9, 0, 8.3, 0];
const sampleReview = { duration: 49 * 60 + 6, distance: 8.3, heartRate: 148, title: 'Tempelhofer Feld loop', pace: '5:55', samples: [{ pace: 379, heartRate: 132 }, { pace: 366, heartRate: 145 }, { pace: 362, heartRate: 147 }, { pace: 351, heartRate: 150 }, { pace: 347, heartRate: 157 }, { pace: 358, heartRate: 153 }, { pace: 353, heartRate: 151 }, { pace: 334, heartRate: 149 }] };
const getPreference = (key, fallback) => {
  try { return localStorage.getItem(`david-${key}`) || fallback; } catch { return fallback; }
};
function setPreference(key, value) {
  try { localStorage.setItem(`david-${key}`, value); } catch { /* Session still works without storage. */ }
}

const savedPlan = getPreference('plan', 'steady');
const savedVoice = getPreference('voice', 'Balanced');
const state = {
  page: '', plan: Object.hasOwn(options, savedPlan) ? savedPlan : 'steady',
  voice: Object.hasOwn(personalities, savedVoice) ? savedVoice : 'Balanced',
  voicesEnabled: getPreference('announcements', 'off') === 'on',
  review: null, chart: 'pace', run: null,
};
const main = document.querySelector('#main');
const toastElement = document.querySelector('#toast');
let toastTimeout;

const getPlan = () => options[state.plan];
const chosenReview = () => state.review || sampleReview;
const time = (seconds) => `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
const pace = (seconds) => time(seconds).replace(/^0/, '');
const waveform = () => `<span class="waveform" aria-hidden="true">${[10, 20, 13, 29, 42, 24, 36, 51, 32, 19, 43, 28, 36, 14, 21, 9].map((height) => `<i style="--wave-height:${height}px"></i>`).join('')}</span>`;

function pageHeading(title, description) {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${description}</p></div></div>`;
}

function metric(symbol, label, value, unit, detail = '') {
  return `<article class="card metric"><span class="metric-icon">${icon(symbol)}</span><div class="metric-content"><div class="metric-label">${label}</div><div class="metric-value">${value} <span>${unit}</span></div>${detail ? `<div class="metric-detail">${detail}</div>` : ''}</div></article>`;
}

function overview() {
  const plan = getPlan();
  return `
    <div class="page-heading overview-heading">
      <div><p class="eyebrow">SATURDAY, NOVEMBER 28</p><h1>Training overview</h1><p>Plan your run, get coached live, and see how it went.</p></div>
    </div>
    <section class="hero" aria-labelledby="hero-heading">
      <div class="hero-content">
        <p class="hero-label"><span></span> Today's workout</p>
        <h2 id="hero-heading">${plan.name}</h2>
        <div class="hero-stats"><span>${icon('clock')} ${plan.duration} min</span><span>${icon('gauge')} ${plan.pace} /km</span></div>
        <div class="hero-actions"><button class="button primary" data-action="start">${icon('play')} Start demo run</button><a class="button hero-secondary" href="#plan">View plan</a></div>
      </div>
    </section>
    <section class="week" aria-labelledby="week-heading">
      <div class="section-heading"><h2 id="week-heading">This week</h2><span>Nov 23–29</span></div>
      <div class="metrics-grid">
        ${metric('route', 'Distance', '24.8', 'km')}
        ${metric('clock', 'Moving time', '2h 18m', '')}
        ${metric('gauge', 'Average pace', '5:34', '/km')}
      </div>
    </section>
    <div class="overview-grid">
      <section class="card chart-card" aria-labelledby="weekly-title">
        <div class="card-head"><div><h2 id="weekly-title">Weekly distance</h2><p>Daily running volume</p></div><span class="chart-key"><i></i> Kilometers</span></div>
        <div class="distance-chart" role="img" aria-label="Distance by day. Monday 5.2, Tuesday 0, Wednesday 7.4, Thursday 3.9, Friday 0, Saturday 8.3, Sunday 0 kilometers.">
          <div class="chart-scale" aria-hidden="true"><span>9</span><span>6</span><span>3</span><span>0</span></div>
          <div class="plot" aria-hidden="true">${history.map((km, index) => `<div class="day"><div class="bar-track"><div class="bar ${index === 5 ? 'current' : ''} ${km ? '' : 'rest'}" style="--height:${km / 9 * 100}%" title="${km} km"></div></div><span>${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][index]}</span></div>`).join('')}</div>
        </div>
      </section>
      <section class="card coach-card" aria-labelledby="brief-title">
        <div class="card-head"><div class="coach-card-title"><span class="coach-avatar">${icon('wave')}</span><div><h2 id="brief-title">Coach briefing</h2><p>${state.voice} voice</p></div></div></div>
        <blockquote>“${personalities[state.voice].greeting}”</blockquote>
        <button class="button listen-button" data-action="brief">${icon('headphones')} Listen to briefing</button>
      </section>
    </div>`;
}

function planPage() {
  const plan = getPlan();
  return `${pageHeading('Plan your run', 'Choose a workout that fits how you feel today.')}
    <div class="split-grid">
      <section class="card content-card"><div class="card-head"><div><h2>How are you feeling?</h2><p>Pick an effort and see the session update.</p></div></div>
        <div class="choice-list" aria-label="Choose effort">${[['easy', 'Taking it easy', '25 min · Recovery'], ['steady', 'Ready to run', '40 min · Aerobic'], ['tempo', 'Up for a challenge', '35 min · Tempo']].map(([key, label, detail]) => `<button class="choice${key === state.plan ? ' selected' : ''}" data-action="plan" data-value="${key}" aria-pressed="${key === state.plan}"><span class="choice-indicator"></span><span><strong>${label}</strong><small>${detail}</small></span></button>`).join('')}</div>
      </section>
      <section class="card content-card"><div class="card-head"><div><h2>${plan.name}</h2><p>${plan.description}</p></div><span class="metric-icon">${icon('route')}</span></div>
        <ol class="phases">${plan.phases.map(([label, minutes, detail]) => `<li><div><strong>${label}</strong><small>${detail}</small></div><span>${minutes} min</span></li>`).join('')}</ol>
        <div class="action-row"><button class="button primary" data-action="start">${icon('play')} Start demo run</button><button class="button secondary" data-action="brief">${icon('headphones')} Hear coach</button></div>
      </section>
    </div>`;
}

function telemetry(run) {
  const plan = options[run.plan];
  const warmup = plan.phases[0][1] * 60;
  const cooldown = (plan.phases[0][1] + plan.phases[1][1]) * 60;
  const phase = run.seconds < warmup ? 0 : run.seconds < cooldown ? 1 : 2;
  const variation = Math.round(9 * Math.sin(run.seconds / 16));
  return { phase, pace: plan.target + [35, -5, 50][phase] + variation, heartRate: [122, 151, 131][phase] + Math.round(5 * Math.sin(run.seconds / 42)) };
}

function livePage() {
  const run = state.run;
  if (!run) return `${pageHeading('Live Coach', 'Try pace, heart-rate updates, and voice cues with a simulated run.')}
    <section class="card content-card empty-card"><span class="coach-avatar">${icon('wave')}</span><h2>Ready when you are</h2><p>${getPlan().name} · ${getPlan().duration} min</p><div class="action-row"><button class="button primary" data-action="start">${icon('play')} Start demo run</button><a class="button secondary" href="#plan">View plan</a></div></section>`;
  return `${pageHeading('Live Coach', 'Simulated telemetry for your demo run.')}
    <div class="split-grid live-grid">
      <section class="card content-card live-card"><div class="card-head"><div><h2>${options[run.plan].name}</h2><p id="run-phase"></p></div><span class="mode run-mode"><i></i> ${run.paused ? 'Paused' : 'Running'}</span></div>
        <div class="live-timer" id="run-time"></div><p class="timer-label">Elapsed time</p>
        <div class="live-numbers"><div><span id="run-pace"></span><small>Pace /km</small></div><div><span id="run-distance"></span><small>Distance km</small></div><div><span id="run-heart"></span><small>Heart rate bpm</small></div></div>
        <div class="action-row"><button class="button primary" data-action="pause">${icon(run.paused ? 'play' : 'pause')} ${run.paused ? 'Resume' : 'Pause'}</button><button class="button secondary" data-action="next" ${telemetry(run).phase === 2 ? 'disabled' : ''}>Next phase</button><button class="button secondary end-button" data-action="finish">${icon('stop')} Finish run</button></div>
      </section>
      <section class="card content-card live-coach"><div class="card-head"><div class="coach-card-title"><span class="coach-avatar">${icon('wave')}</span><div><h2>Coach David</h2><p>${state.voice} voice</p></div></div></div>
        <div class="live-wave">${waveform()}</div>
        <p id="live-cue" class="live-cue" aria-live="polite"></p>
        <div class="action-row"><button class="button listen-button" data-action="pace">${icon('headphones')} How’s my pace?</button></div>
        <label class="toggle-label"><input type="checkbox" data-setting="announcements" ${state.voicesEnabled ? 'checked' : ''}> Automatic voice cues</label>
      </section>
    </div>`;
}

function reviewChart(review) {
  const showingPace = state.chart === 'pace';
  const values = review.samples.map((sample) => sample[state.chart]);
  const padding = showingPace ? 10 : 5;
  const low = Math.min(...values) - padding;
  const high = Math.max(...values) + padding;
  const chartValues = values.map((value) => (showingPace ? high - value : value - low) / (high - low));
  const unitLabel = showingPace ? 'Pace in minutes per kilometer' : 'Heart rate in beats per minute';
  const valuesLabel = values.map((value) => showingPace ? pace(value) : value).join(', ');
  return `<div class="review-chart" role="img" aria-label="${unitLabel}, from start to finish. ${valuesLabel}.">${chartValues.map((value, index) => `<div class="review-bar" style="--height:${value * 100}%" title="${showingPace ? pace(values[index]) + ' /km' : values[index] + ' bpm'}"></div>`).join('')}</div><div class="review-axis"><span>Start</span><span>Finish</span></div>`;
}

function debriefCue(review) {
  if (!review.duration) return 'Start a demo run to collect pace and heart rate for your debrief.';
  const spokenPace = review.pace.replace(':', ' minutes ') + ' seconds per kilometer';
  return `You covered ${review.distance.toFixed(2)} kilometers at ${spokenPace}. Your average heart rate was ${review.heartRate} beats per minute.`;
}

function debrief() {
  const review = chosenReview();
  return `${pageHeading('Run debrief', state.review ? `Simulated session · ${review.title}` : `Sample activity · ${review.title}`)}
    <div class="metrics-grid debrief-metrics">${metric('route', 'Distance', review.distance.toFixed(2), 'km')}${metric('clock', 'Elapsed time', time(review.duration), '')}${metric('gauge', 'Average pace', review.pace, '/km')}</div>
    <div class="split-grid review-grid">
      <section class="card content-card"><div class="card-head"><div><h2>Effort breakdown</h2><p>${state.chart === 'pace' ? 'Taller bars represent a faster pace.' : `Average heart rate · ${review.heartRate} bpm`}</p></div><div class="segmented" aria-label="Chart metric"><button data-action="chart" data-value="pace" aria-pressed="${state.chart === 'pace'}">Pace</button><button data-action="chart" data-value="heartRate" aria-pressed="${state.chart === 'heartRate'}">Heart rate</button></div></div>${reviewChart(review)}</section>
      <section class="card content-card share-card"><div class="card-head"><div><h2>Share your run</h2><p>Download an image with your session totals.</p></div><span class="metric-icon">${icon('image')}</span></div>
        <div class="share-preview"><span class="share-logo">${icon('brand')} DAVID.</span><strong>${review.distance.toFixed(2)} km</strong><small>${time(review.duration)} · ${review.pace} /km</small></div>
        <button class="button secondary" data-action="download">${icon('download')} Download run card</button>
      </section>
    </div>
    <section class="card content-card debrief-coach" aria-labelledby="debrief-coach-heading"><div class="coach-card-title"><span class="coach-avatar">${icon('wave')}</span><div><h2 id="debrief-coach-heading">Coach recap</h2><p>${debriefCue(review)}</p></div></div><button class="button listen-button" data-action="recap">${icon('headphones')} Hear recap</button></section>`;
}

function settings() {
  return `${pageHeading('Settings', 'Choose a coaching style and see the prototype’s data sources.')}
    <div class="split-grid"><section class="card content-card"><div class="card-head"><div><h2>Coaching personality</h2><p>Applies to the briefing and during-run cues.</p></div><span class="coach-avatar">${icon('wave')}</span></div>
      <div class="choice-list" aria-label="Choose coaching personality">${Object.entries(personalities).map(([name, voice]) => `<button class="choice${name === state.voice ? ' selected' : ''}" data-action="voice" data-value="${name}" aria-pressed="${name === state.voice}"><span class="choice-indicator"></span><span><strong>${name}</strong><small>${voice.description}</small></span></button>`).join('')}</div>
      <div class="action-row"><button class="button listen-button" data-action="brief">${icon('headphones')} Preview voice</button></div>
    </section><section class="card content-card"><div class="card-head"><div><h2>Integrations</h2><p>The current demo runs locally with sample data.</p></div></div>
      <ul class="integrations">
        <li><span class="metric-icon strava">${icon('strava')}</span><div><strong>Strava</strong><small>Activity history and segments</small></div><span class="integration-status">Sample data</span></li>
        <li><span class="metric-icon">${icon('headphones')}</span><div><strong>Gradium</strong><small>Real-time speech</small></div><span class="integration-status">Browser voice</span></li>
        <li><span class="metric-icon">${icon('image')}</span><div><strong>F13 Espresso</strong><small>Vector graphics for the debrief</small></div><span class="integration-status">Local preview</span></li>
      </ul>
    </section></div>`;
}

const templates = { overview, plan: planPage, live: livePage, debrief, settings };

function render({ focus = false } = {}) {
  const route = location.hash.slice(1);
  state.page = Object.hasOwn(templates, route) ? route : 'overview';
  document.title = `${pages[state.page]} | DAVID`;
  document.querySelector('#breadcrumb').textContent = pages[state.page];
  document.querySelector('#rail-personality').textContent = `${state.voice} voice`;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === state.page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  main.innerHTML = templates[state.page]();
  if (state.page === 'live' && state.run) updateLive();
  if (focus) main.focus({ preventScroll: true });
}

function showToast(message) {
  clearTimeout(toastTimeout);
  toastElement.textContent = message;
  toastElement.hidden = false;
  toastTimeout = setTimeout(() => { toastElement.hidden = true; }, 2900);
}

function speak(message) {
  if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
    showToast('Audio is unavailable in this browser. The cue is shown on screen.');
    return;
  }
  const voice = personalities[state.voice];
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = 'en-US';
  utterance.rate = voice.rate;
  utterance.pitch = voice.pitch;
  utterance.onerror = ({ error }) => {
    if (!['interrupted', 'canceled'].includes(error)) showToast('Audio playback is unavailable.');
  };
  window.speechSynthesis.cancel();
  window.speechSynthesis.speak(utterance);
}

function cueFor(run) {
  const { pace: currentPace, phase } = telemetry(run);
  const currentPlan = options[run.plan];
  if (state.voice === 'Focused') return `${currentPlan.phases[phase][0]}. You’re at ${pace(currentPace).replace(':', ' minutes ')} seconds per kilometer.`;
  if (state.voice === 'Energetic') return ['Nice start! Find a rhythm and let your shoulders drop.', 'Strong work! Keep those steps light and steady.', 'You did the work! Let your breathing settle.'][phase];
  return ['Start gently. Give yourself a few minutes to settle in.', 'That’s a steady effort. Keep your breathing conversational.', 'Ease off and let your breathing slow down.'][phase];
}

function updateLive() {
  if (state.page !== 'live' || !state.run) return;
  const run = state.run;
  const current = telemetry(run);
  document.querySelector('#run-phase').textContent = options[run.plan].phases[current.phase][0];
  document.querySelector('#run-time').textContent = time(run.seconds);
  document.querySelector('#run-pace').textContent = pace(current.pace);
  document.querySelector('#run-distance').textContent = run.distance.toFixed(2);
  document.querySelector('#run-heart').textContent = current.heartRate;
  const cue = document.querySelector('#live-cue');
  if (cue.textContent !== run.cue) cue.textContent = run.cue;
  main.querySelector('[data-action="next"]').disabled = current.phase === 2;
}

function startRun() {
  if (!state.run) {
    state.run = { plan: state.plan, seconds: 0, distance: 0, heartTotal: 0, samples: [], paused: false, cue: personalities[state.voice].greeting };
    if (state.voicesEnabled) speak(state.run.cue);
  }
  if (location.hash === '#live') render({ focus: true });
  else location.hash = 'live';
}

function advanceRun(seconds) {
  const run = state.run;
  if (!run) return;
  const plan = options[run.plan];
  const previousPhase = telemetry(run).phase;
  const end = Math.min(run.seconds + seconds, plan.duration * 60);
  for (; run.seconds < end; run.seconds += 1) {
    const sample = telemetry(run);
    run.distance += 1 / sample.pace;
    run.heartTotal += sample.heartRate;
    if (run.seconds % 60 === 0) run.samples.push(sample);
  }
  if (run.seconds === plan.duration * 60) {
    finishRun();
    return;
  }
  if (telemetry(run).phase !== previousPhase) {
    run.cue = cueFor(run);
    if (state.voicesEnabled) speak(run.cue);
  }
  updateLive();
}

function finishRun() {
  const run = state.run;
  if (!run) return;
  const current = telemetry(run);
  state.review = {
    title: options[run.plan].name,
    distance: run.distance,
    duration: run.seconds,
    pace: run.distance ? pace(Math.round(run.seconds / run.distance)) : '–',
    heartRate: run.seconds ? Math.round(run.heartTotal / run.seconds) : current.heartRate,
    samples: [...run.samples, current],
  };
  state.run = null;
  state.chart = 'pace';
  window.speechSynthesis?.cancel();
  if (location.hash === '#debrief') render({ focus: true });
  else location.hash = 'debrief';
}

function downloadCard() {
  const review = chosenReview();
  const canvas = document.createElement('canvas');
  canvas.width = 1200;
  canvas.height = 660;
  const ctx = canvas.getContext('2d');
  if (!ctx) { showToast('Image export is unavailable in this browser.'); return; }
  const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
  gradient.addColorStop(0, '#131c41');
  gradient.addColorStop(1, '#414df0');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 32px system-ui';
  ctx.fillText('DAVID.', 72, 109);
  ctx.font = 'bold 44px system-ui';
  ctx.fillText(review.title, 72, 233);
  ctx.font = 'bold 142px system-ui';
  ctx.fillText(`${review.distance.toFixed(2)} km`, 70, 411);
  ctx.font = '40px system-ui';
  ctx.fillText(`${time(review.duration)}  ·  ${review.pace} /km`, 75, 494);
  ctx.fillStyle = '#dce0ff';
  ctx.font = '25px system-ui';
  ctx.fillText('DEMO RUN', 75, 577);
  canvas.toBlob((blob) => {
    if (!blob) { showToast("Couldn’t export the run card."); return; }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'david-run-card.png';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  });
}

const actions = {
  start: startRun,
  brief: () => speak(personalities[state.voice].greeting),
  recap: () => speak(debriefCue(chosenReview())),
  plan: (value) => { if (!Object.hasOwn(options, value)) return; state.plan = value; setPreference('plan', value); render(); },
  voice: (value) => { if (!Object.hasOwn(personalities, value)) return; state.voice = value; setPreference('voice', value); render(); },
  chart: (value) => { if (!['pace', 'heartRate'].includes(value)) return; state.chart = value; render(); },
  pause: () => { if (state.run) { state.run.paused = !state.run.paused; if (state.run.paused) window.speechSynthesis?.cancel(); render(); } },
  next: () => {
    if (!state.run) return;
    const phase = telemetry(state.run).phase;
    if (phase === 2) return;
    const phases = options[state.run.plan].phases;
    const nextStart = phases.slice(0, phase + 1).reduce((total, [, minutes]) => total + minutes * 60, 0);
    advanceRun(nextStart - state.run.seconds);
  },
  pace: () => {
    if (!state.run) return;
    const current = telemetry(state.run);
    state.run.cue = `Current pace is ${pace(current.pace).replace(':', ' minutes ')} seconds per kilometer. Heart rate is ${current.heartRate} beats per minute. ${cueFor(state.run)}`;
    updateLive();
    speak(state.run.cue);
  },
  finish: finishRun,
  download: downloadCard,
};

main.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button || button.disabled) return;
  const { action, value } = button.dataset;
  if (Object.hasOwn(actions, action)) actions[action](value);
  if (!button.isConnected) {
    for (const replacement of main.querySelectorAll('button[data-action]')) {
      if (replacement.dataset.action === action && replacement.dataset.value === value) replacement.focus();
    }
  }
});
main.addEventListener('change', (event) => {
  if (event.target.dataset.setting !== 'announcements') return;
  state.voicesEnabled = event.target.checked;
  setPreference('announcements', state.voicesEnabled ? 'on' : 'off');
  if (state.voicesEnabled && state.run) speak(state.run.cue);
  else window.speechSynthesis?.cancel();
});
document.querySelector('.skip-link').addEventListener('click', (event) => {
  event.preventDefault();
  main.focus();
});
window.addEventListener('hashchange', () => {
  window.scrollTo(0, 0);
  render({ focus: true });
});
setInterval(() => { if (state.run && !state.run.paused) advanceRun(1); }, 1000);

for (const element of document.querySelectorAll('[data-icon]')) {
  const iconName = element.dataset.icon;
  if (Object.hasOwn(glyphs, iconName)) element.innerHTML = icon(iconName);
}
render();
