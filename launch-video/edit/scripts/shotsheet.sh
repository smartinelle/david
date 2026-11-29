#!/bin/bash
# sheet of a conformed shot (or any video): N fps, 6 per row. usage: shotsheet.sh file [fps]
f=$1; r=${2:-4}; b=$(basename $f .mp4)
d=$(ffprobe -v error -show_entries format=duration -of csv=p=0 $f)
n=$(python3 -c "print(int($d*$r)+1)"); rows=$(( (n+5)/6 ))
ffmpeg -v error -y -i $f -vf "fps=$r,scale=400:225,tile=6x${rows}:padding=4:color=white" -frames:v 1 -q:v 3 /Users/fynnvanriessen/Code/david/launch-video/edit/media/sheets/shot_$b.jpg
echo /Users/fynnvanriessen/Code/david/launch-video/edit/media/sheets/shot_$b.jpg
