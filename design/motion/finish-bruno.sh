#!/usr/bin/env bash
# Mattes Bruno takes to true alpha, checks every frame, and exports the chosen take.
# Requires macOS 14+ (Vision), Xcode command line tools and ffmpeg.
#
#   design/motion/finish-bruno.sh check talk-3 callout-2 ...   # matte + per-frame bbox report
#   design/motion/finish-bruno.sh export talk talk-3 [still-seconds] [trim-seconds]
#
# check: mattes launch-video/edit/media/bruno/takes/<take>.mp4 into
#   media/bruno/work/<take>/ (frames kept for reuse) and prints the alpha bounding
#   box range over all frames. A box that touches a frame edge means the figure is
#   clipped or the backdrop leaked into the matte (a "box").
# export: writes
#   public/assets/coaches/bruno-<pose>.mp4   (ivory source, no audio)
#   public/assets/coaches/bruno-<pose>.webm  (VP9 alpha)  .mov (HEVC alpha)
#   public/assets/coaches/bruno-<pose>-cutout.png (cropped still at still-seconds)
#   launch-video/edit/media/bruno/bruno-<pose>.{webm,mov} copies
#   launch-video/edit/media/bruno/bruno-<pose>-prores.mov (ProRes 4444 + alpha, for Remotion)
# trim-seconds (optional) cuts the clip to that length from the start.
set -euo pipefail
root="$(cd "$(dirname "$0")/../.." && pwd)"
media="$root/launch-video/edit/media/bruno"
takes="$media/takes"
work="$media/work"
coaches="$root/public/assets/coaches"
bin="$work/.bin"
mkdir -p "$work" "$bin"
if [ ! -x "$bin/matte" ] || [ "$root/design/matting/matte.swift" -nt "$bin/matte" ]; then
  swiftc -O "$root/design/matting/matte.swift" -o "$bin/matte"
fi

matte_take() {
  local take="$1" dir="$work/$1"
  if [ -f "$dir/.done" ]; then return; fi
  rm -rf "$dir"; mkdir -p "$dir/in" "$dir/out"
  ffmpeg -loglevel error -i "$takes/$take.mp4" "$dir/in/%04d.png"
  "$bin/matte" "$dir/out" "$dir/in"/*.png > /dev/null
  touch "$dir/.done"
}

bbox_report() {
  local take="$1" dir="$work/$1"
  local n w h
  n=$(ls "$dir/out" | wc -l | tr -d ' ')
  w=$(ffprobe -v error -show_entries stream=width -of csv=p=0 "$dir/out/0001.png")
  h=$(ffprobe -v error -show_entries stream=height -of csv=p=0 "$dir/out/0001.png")
  ffmpeg -loglevel info -i "$dir/out/%04d.png" -vf "alphaextract,cropdetect=limit=0.06:round=1:reset=1" -f null - 2>&1 \
    | grep -o 'x1:[0-9]* x2:[0-9]* y1:[0-9]* y2:[0-9]*' \
    | awk -v n="$n" -v W="$w" -v H="$h" -v t="$take" '
      { split($1,a,":"); split($2,b,":"); split($3,c,":"); split($4,d,":");
        x1=a[2]; x2=b[2]; y1=c[2]; y2=d[2]; hh=y2-y1;
        if (NR==1 || x1<mnx1) mnx1=x1; if (NR==1 || x2>mxx2) mxx2=x2;
        if (NR==1 || y1<mny1) mny1=y1; if (NR==1 || y2>mxy2) mxy2=y2;
        if (NR==1 || hh<mnh) mnh=hh; if (NR==1 || hh>mxh) mxh=hh;
        if (x1<=1 || y1<=1 || x2>=W-2 || y2>=H-2) edge++ }
      END { printf "%-14s frames=%s  x %d..%d  y %d..%d  height %d..%d  edge-touching frames=%d\n", t, n, mnx1, mxx2, mny1, mxy2, mnh, mxh, edge+0 }'
}

mode="$1"; shift
if [ "$mode" = "check" ]; then
  for take in "$@"; do matte_take "$take"; bbox_report "$take"; done
  exit 0
fi

if [ "$mode" = "export" ]; then
  pose="$1" take="$2" still="${3:-0}" trim="${4:-}"
  matte_take "$take"
  dir="$work/$take"
  fps="$(ffprobe -v error -select_streams v -show_entries stream=r_frame_rate -of csv=p=0 "$takes/$take.mp4")"
  limit=()
  if [ -n "$trim" ]; then limit=(-t "$trim"); fi
  ffmpeg -loglevel error -y -i "$takes/$take.mp4" ${limit[@]+"${limit[@]}"} -an -c:v copy "$coaches/bruno-$pose.mp4"
  frames=(-framerate "$fps" -i "$dir/out/%04d.png" ${limit[@]+"${limit[@]}"})
  ffmpeg -loglevel error -y "${frames[@]}" -c:v libvpx-vp9 -pix_fmt yuva420p -b:v 0 -crf 30 -row-mt 1 -an "$coaches/bruno-$pose.webm"
  ffmpeg -loglevel error -y "${frames[@]}" -c:v hevc_videotoolbox -alpha_quality 0.9 -q:v 60 -tag:v hvc1 -pix_fmt bgra -an "$coaches/bruno-$pose.mov"
  ffmpeg -loglevel error -y "${frames[@]}" -c:v prores_ks -profile:v 4 -pix_fmt yuva444p10le -alpha_bits 16 -vendor apl0 -an "$media/bruno-$pose-prores.mov"
  cp "$coaches/bruno-$pose.webm" "$coaches/bruno-$pose.mov" "$coaches/bruno-$pose.mp4" "$media/"
  # Cropped cutout still from the matted source frame at <still> seconds.
  idx=$(awk -v s="$still" -v f="$fps" 'BEGIN { split(f, r, "/"); printf "%04d", int(s * r[1] / (r[2] ? r[2] : 1)) + 1 }')
  tmp="$(mktemp -d)"; cp "$dir/in/$idx.png" "$tmp/bruno-$pose-cutout.png"
  "$bin/matte" "$coaches" --crop "$tmp/bruno-$pose-cutout.png" > /dev/null
  rm -rf "$tmp"
  cp "$coaches/bruno-$pose-cutout.png" "$media/"
  echo "exported bruno-$pose from $take (still frame $idx)"
  exit 0
fi
echo "usage: finish-bruno.sh check <take>... | export <pose> <take> [still-s] [trim-s]" >&2
exit 2
