// V3 design tokens (design/v3/README.md)
export const C = {
  bg: '#FFFFFF',
  fill: '#F2F2F7',
  hairline: '#E5E5EA',
  ink: '#0A0A0A',
  ink2: '#6E6E73',
  ink3: '#AEAEB2',
  accent: '#FF5A1F',
  accentInk: '#E04A12',
  positive: '#18804A',
  workout: '#000000',
  workoutFill: '#1C1C1E',
  workoutInk2: '#98989F',
};

export const F = {
  display: '"SF Pro Display", -apple-system, system-ui, "Helvetica Neue", sans-serif',
  text: '"SF Pro Text", -apple-system, system-ui, "Helvetica Neue", sans-serif',
  rounded: '"SF Pro Rounded", "SF Pro Display", -apple-system, system-ui, sans-serif',
};

// Phone PiP (demo-video.md: Framing A / B), outer frame incl. bezel
export const PHONE_A = {w: 414, h: 892, x: 1920 - 96 - 414, y: (1080 - 892) / 2};
export const PHONE_B = {w: 236, h: 492, x: 1920 - 64 - 236, y: 1080 - 64 - 492};
