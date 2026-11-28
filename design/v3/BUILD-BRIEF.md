# Shared brief for every V3 screen builder

You are building finished iOS screens in **Paper** (design tool, via the Paper MCP tools) for **David**, a voice-first AI running coach whose identity is a collectible vinyl figurine. V2 was rejected as generic AI slop. V3 must feel like a real, best-in-class native iOS product.

## Setup (do this first)
1. Load the Paper tools in ONE ToolSearch call: `select:mcp__paper__get_guide,mcp__paper__write_html,mcp__paper__get_screenshot,mcp__paper__update_styles,mcp__paper__set_text_content,mcp__paper__duplicate_nodes,mcp__paper__get_children,mcp__paper__get_tree_summary,mcp__paper__delete_nodes,mcp__paper__finish_working_on_nodes,mcp__paper__get_jsx,mcp__paper__move_nodes`
2. Call `get_guide({topic: "paper-mcp-instructions"})` once and follow it, especially the review checkpoints.
3. Read `/Users/fynnvanriessen/Code/david/design/v3/README.md` in full. It is the design system, the per-screen element audit and the character rules. It is binding.
4. Screenshot the system artboard `17N-0` once to see the components you'll clone.

- File id: `01M8HJSMTJZ41P19SBETPER9EB`. Page: `V3 — Native` (`p-2-0`).
- Work ONLY inside the artboard ids you are assigned. Never touch other artboards, the system artboard, tokens or other pages. Several builders work in this file at the same time.
- Keep artboards at 390×844 (a single phone screen). Do not switch them to fit-content. If content doesn't fit, cut content (that is the point).
- When finished, call `finish_working_on_nodes` with ONLY your artboard ids.

## Reusable components on the system artboard (clone them, don't redraw)
Use `<x-paper-clone node-id="..." style="..."/>` inside write_html, or duplicate_nodes with parentId set to your artboard, then edit text via set_text_content.
- `17O-0` Status bar · light (black text) · `1A3-0` Status bar · dark (white text). Always the first child of a screen, except a full-bleed camera.
- `17Z-0` Nav bar (44pt): profile `F` button left, David face + name + chevron centre, ♥ HR chip right.
- `18D-0` Composer · idle (52pt pill, "Ask David", ink voice button)
- `18K-0` Voice dock · listening: 150pt block holding the **voice glow** (orange/amber radial aura rising from the bottom edge), the voice bar (state word + mute-mic + End ✕) and the home indicator. Use this at the bottom of light screens while voice is active.
- `190-0` Messages: `191-0` user bubble (gray fill), `193-0` David reply (plain text, no bubble)
- `195-0` Inline card shell (white, 1px hairline, radius 20)
- `19C-0` Sheet header (grabber, 22/700 title, round close)
- `19M-0` Primary button (54pt ink pill) · `19O-0` Text button
- `19R-0` Grouped list row (60pt, 32pt leading tile, fixed 96pt trailing slot)
- `1AG-0` Voice glow · on black · `1AH-0` Workout capsule (state text, mute mic, stop) for black workout screens
- Home indicator: 134×5 pill, 8pt from the bottom (ink on white, white on black)

## Tokens (CSS variables already in the file)
`--v3-bg #FFFFFF` · `--v3-fill #F2F2F7` · `--v3-hairline #E5E5EA` · `--v3-ink #0A0A0A` · `--v3-ink-2 #6E6E73` · `--v3-ink-3 #AEAEB2` · `--v3-accent #FF5A1F` · `--v3-accent-ink #E04A12` · `--v3-positive #18804A` · `--v3-workout #000000` · `--v3-workout-fill #1C1C1E` · `--v3-workout-ink-2 #98989F`
Fonts: 'SF Pro Display' (≥20px headlines), 'SF Pro Text' (UI/body), 'SF Pro Rounded' (numerals and live metrics, use font-variant-numeric: tabular-nums). Sizes in px, tracking in em, line-height in px.

## Assets (all true alpha, no backgrounds). Use `paper-asset://` + absolute path
Full-body cutouts, cropped to the subject (width×height px):
- `/Users/fynnvanriessen/Code/david/design/v3/assets/david-cutout.png` 372×1018 (standing)
- `.../david-wave-cutout.png` 325×1043 (waving hello) · `.../david-callout-cutout.png` 378×993 (hands cupped, shouting) · `.../david-celebrate-cutout.png` 512×781 (mid-jump, arms up) · `.../david-cheer-cutout.png` 513×848 (landed, arms up) · `.../david-crouch-cutout.png` 360×882
- `.../nia-cutout.png` 370×995 · `.../luca-cutout.png` 370×944 · `.../mei-cutout.png` 361×972
- `.../bruno-cutout.png` (custom coach: a vinyl bear in a black singlet) · `.../bruno-photo.png` 896×1200 (the raw photo: a bronze bear statue by a Berlin canal)
- Faces (transparent, square canvas, for circle avatars): `/Users/fynnvanriessen/Code/david/public/assets/coaches/{david,nia,luca,mei}-face.png`
Always keep the aspect ratio (set width + height from the ratio, or object-fit: contain). Never put a figure in a box, card or colored rectangle.

## Non-negotiable rules
1. **One identity.** David IS the vinyl figure. No orb, blob, sparkle or abstract AI glyph anywhere. Voice activity is shown ONLY by the bottom-edge glow (ambient light) plus a state word.
2. **One David per screen.** Either a face avatar (chat, sheets) or the full cutout (voice, live, picker, reveal, finish), never both. Reaction poses replace the figure in place.
3. **No halo, no box.** Cutouts sit straight on the ground. On white, a soft elliptical contact shadow (rgba(0,0,0,0.08), blurred, ~60% of figure width, ~14px tall) under the shoes. On black, a subtle orange floor glow.
4. **No beige.** Pure white, iOS fill gray, true black. Orange is the one accent: live data (HR, route line), voice glow, and at most one more accent moment per screen.
5. **No plumbing in UI.** Never show F13, Espresso, Gemini, Gradium, API, demo or simulator words.
6. **Mobile conventions.** 20pt side margins, 44pt+ tap targets, one top bar max, primary actions in the thumb zone. No tab bars. No `Chat | Map` switcher.
7. **Pixel audit.** Every element must earn its place in that moment. If it's "just in case", cut it.
8. Real copy, sentence case, no tracked uppercase eyebrows, no emoji. The runner is Fynn, in Berlin (Landwehr Canal, Kreuzberg).
9. Icons: simple 1.8px-stroke SVGs (SF Symbols style). Strava mark = white chevron on a #FC4C02 rounded tile; Apple Watch = white watch glyph on a black rounded tile.

## Definition of done
- Each assigned artboard is a complete, believable iPhone screen with no clipped text and no overlapping elements.
- Screenshot every artboard at scale 1 and once at scale 2 for the detail checks, critique against the guide's checkpoints, and fix issues before finishing.
- Your final message lists for each artboard: (a) every element on screen with a one-line justification, (b) what you deliberately left out, (c) anything you couldn't resolve.
