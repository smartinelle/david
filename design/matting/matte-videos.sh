#!/usr/bin/env bash
# Mattes every coach reaction clip to a true alpha channel so no clip ever shows a
# studio box. For each public/assets/coaches/<clip>.mp4 it writes:
#   <clip>.webm  VP9 with alpha (Chrome, Firefox, Android)
#   <clip>.mov   HEVC with alpha (Safari, iOS, the TestFlight build)
# Requires macOS 14+ (Vision), Xcode command line tools and ffmpeg.
# Usage, from the repository root: design/matting/matte-videos.sh [clip ...]
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
coaches="$root/public/assets/coaches"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
swiftc -O "$root/design/matting/matte.swift" -o "$work/matte"

clips=("$@")
if [ ${#clips[@]} -eq 0 ]; then
  for f in "$coaches"/*.mp4; do clips+=("$(basename "$f" .mp4)"); done
fi

for clip in "${clips[@]}"; do
  src="$coaches/$clip.mp4"
  fps="$(ffprobe -v error -select_streams v -show_entries stream=r_frame_rate -of csv=p=0 "$src")"
  mkdir -p "$work/$clip/in" "$work/$clip/out"
  ffmpeg -loglevel error -i "$src" "$work/$clip/in/%04d.png"
  "$work/matte" "$work/$clip/out" "$work/$clip/in"/*.png > /dev/null
  ffmpeg -loglevel error -y -framerate "$fps" -i "$work/$clip/out/%04d.png" \
    -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 32 -row-mt 1 -an "$coaches/$clip.webm"
  ffmpeg -loglevel error -y -framerate "$fps" -i "$work/$clip/out/%04d.png" \
    -c:v hevc_videotoolbox -alpha_quality 0.9 -q:v 60 -tag:v hvc1 -pix_fmt bgra -an "$coaches/$clip.mov"
  echo "matted $clip"
done
