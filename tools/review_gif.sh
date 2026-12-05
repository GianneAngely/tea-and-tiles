#!/bin/bash
# Split an MP4 into HD GIF parts. usage: tools/review_gif.sh <in.mp4> <outPrefix> <width> <fps> <partSecs>
in=$1; out=$2; w=$3; fps=$4; part=$5
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$in")
n=$(python3 -c "import math;print(math.ceil($dur/$part - 0.15))")
for ((i=0;i<n;i++)); do
  ss=$(python3 -c "print($i*$part)")
  ffmpeg -loglevel error -y -ss $ss -t $part -i "$in" -vf "fps=$fps,scale=$w:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128[p];[b][p]paletteuse=dither=bayer:bayer_scale=4" "${out}_part$((i+1)).gif"
  ls -la "${out}_part$((i+1)).gif" | awk '{print $5, $9}'
done
