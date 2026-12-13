#!/usr/bin/env bash
# Classic film: 6 clips (7.5s each, 1s crossfades) + chapter cards + end card + original music
# Run from omg-concept: bash film/build-film.sh
set -euo pipefail
cd film
L=7.5; X=1; STEP=$(echo "$L-$X" | bc)
in=(); f=""
for i in 1 2 3 4 5 6; do
  c=clips/clip$i.mp4; [ -f "$c" ] || c=tmp/ph$i.mp4
  in+=(-i "$c")
  f+="[$((i-1)):v]trim=0.3:$(echo "0.3+$L"|bc),setpts=PTS-STARTPTS,scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=25,format=yuv420p,setsar=1[v$i];"
done
for i in 1 2 3 4 5 6; do in+=(-loop 1 -t $L -i cards/c$i.png); done
in+=(-loop 1 -t 4.5 -i cards/end.png -i music.wav)
# cards over each clip: fade in at 1.2s, out at 6.2s
for i in 1 2 3 4 5 6; do
  f+="[$((i+5)):v]format=rgba,fade=in:st=1.2:d=0.8:alpha=1,fade=out:st=5.9:d=0.7:alpha=1[t$i];[v$i][t$i]overlay=format=auto,format=yuv420p[w$i];"
done
f+="[12:v]fps=25,format=yuv420p,setsar=1[e];"
prev=w1; off=$STEP
for i in 2 3 4 5 6; do f+="[$prev][w$i]xfade=transition=fade:duration=$X:offset=$off[x$i];"; prev=x$i; off=$(echo "$off+$STEP"|bc); done
f+="[$prev][e]xfade=transition=fadeblack:duration=$X:offset=$off,format=yuv420p[v]"
TOT=$(echo "$off+4.5"|bc)
f+=";[13:a]atrim=0:$TOT,afade=t=out:st=$(echo "$TOT-2.5"|bc):d=2.5,aformat=sample_rates=48000[a]"
ffmpeg -v error -y "${in[@]}" -filter_complex "$f" -map "[v]" -map "[a]" -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k ../assets/film/omg-film.mp4
ls -la ../assets/film/omg-film.mp4
