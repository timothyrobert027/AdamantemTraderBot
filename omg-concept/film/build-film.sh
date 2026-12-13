#!/usr/bin/env bash
# Classic film as one take: clip1 → bridge12 → clip2 → … → clip6, no cuts,
# chapter cards over each scene, end card, original music.
# Run from omg-concept: bash film/build-film.sh
set -euo pipefail
cd film
dur() { ffprobe -v error -show_entries format=duration -of csv=p=0 "$1"; }
V="scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=25,format=yuv420p,setsar=1"
in=(); f=""; parts=""; idx=0; t=0; starts=()
for i in 1 2 3 4 5 6; do
  c=clips/clip$i.mp4; [ -f "$c" ] || c=tmp/ph$i.mp4
  in+=(-i "$c"); f+="[$idx:v]trim=0:8,setpts=PTS-STARTPTS,$V[p$idx];"; parts+="[p$idx]"
  starts+=("$t"); t=$(echo "$t+8" | bc); idx=$((idx+1))
  b=clips/bridge$i$((i+1)).mp4
  if [ $i -lt 6 ] && [ -f "$b" ]; then
    d=$(dur "$b"); in+=(-i "$b")
    # drop the first frame: it repeats the scene's last frame
    f+="[$idx:v]trim=start=0.04,setpts=PTS-STARTPTS,$V[p$idx];"; parts+="[p$idx]"
    t=$(echo "$t+$d-0.04" | bc); idx=$((idx+1))
  fi
done
f+="${parts}concat=n=$idx:v=1:a=0[film];"
prev=film
for i in 1 2 3 4 5 6; do
  in+=(-loop 1 -t 6.2 -i cards/c$i.png)
  s=$(echo "${starts[$((i-1))]}+1.2" | bc)
  f+="[$idx:v]format=rgba,fade=in:st=0:d=0.8:alpha=1,fade=out:st=5.4:d=0.8:alpha=1,setpts=PTS-STARTPTS+$s/TB[k$i];[$prev][k$i]overlay=eof_action=pass:format=auto[o$i];"
  prev=o$i; idx=$((idx+1))
done
in+=(-loop 1 -t 4.5 -i cards/end.png -i music.wav)
f+="[$idx:v]fps=25,settb=1/25,format=yuv420p,setsar=1[e];[$prev]fps=25,settb=1/25,format=yuv420p[fv];"
off=$(echo "$t-1" | bc)
f+="[fv][e]xfade=transition=fadeblack:duration=1:offset=$off,format=yuv420p[v];"
TOT=$(echo "$off+4.5" | bc)
f+="[$((idx+1)):a]atrim=0:$TOT,afade=t=out:st=$(echo "$TOT-3" | bc):d=3,aformat=sample_rates=48000[a]"
ffmpeg -v error -y "${in[@]}" -filter_complex "$f" -map "[v]" -map "[a]" -c:v libx264 -preset slow -crf 23 -pix_fmt yuv420p -movflags +faststart -c:a aac -b:a 160k ../assets/film/omg-film.mp4
echo "film: $(dur ../assets/film/omg-film.mp4)s  $(du -h ../assets/film/omg-film.mp4 | cut -f1)"
