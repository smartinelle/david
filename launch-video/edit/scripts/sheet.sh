#!/bin/bash
# contact sheet: 4 fps, 8 per row (= 2 s per row), 320x180 tiles. usage: sheet.sh CLIP [start] [dur]
E=/Users/fynnvanriessen/Code/david/launch-video/edit/media
c=$1; ss=${2:-0}; t=${3:-30}
n=$(python3 -c "print(int(min($t, $(ffprobe -v error -show_entries format=duration -of csv=p=0 $E/footage/$c.mp4)-$ss)*4)+1)")
rows=$(( (n+7)/8 ))
ffmpeg -v error -y -ss $ss -t $t -i $E/footage/$c.mp4 -vf "fps=4,scale=320:180,tile=8x${rows}:padding=4:color=white" -frames:v 1 -q:v 3 $E/sheets/${c}_${ss}.jpg
echo $E/sheets/${c}_${ss}.jpg
