#!/bin/bash
# Seamless looping GIF from a review MP4: crossfades the last 0.5 s into the first frame, palette in diff mode.
# usage: tools/loop_gif.sh <in.mp4> <startSec> <lenSec> <width> <fps> <out.gif> [colors=160] [dither=bayer:bayer_scale=4]
X=0.5; L=$3; OFF=$(python3 -c "print($L-2*$X)")
ffmpeg -v error -y -ss $2 -t $L -i $1 -filter_complex "[0:v]fps=$5,scale=$4:-2:flags=lanczos,split[a][b];[a]trim=$X:$L,setpts=PTS-STARTPTS[A];[b]trim=0:$X,setpts=PTS-STARTPTS[B];[A][B]xfade=transition=fade:duration=$X:offset=$OFF,split[c][d];[c]palettegen=max_colors=${7:-160}:stats_mode=diff[p];[d][p]paletteuse=dither=${8:-bayer:bayer_scale=4}:diff_mode=rectangle" -loop 0 $6
ls -la $6 | awk '{print $5}'
