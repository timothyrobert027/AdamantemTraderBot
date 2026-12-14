#!/usr/bin/env bash
# Set desktop a piena risoluzione (1920x1080, nativa delle clip) per il film a scorrimento.
# Sostituisce il vecchio set 1280x720 in assets/film/d.
# Stessa sequenza di build-frames.sh: clip1, bridge12, clip2, ... clip6.
# Uso: bash film/build-hd.sh   (dalla cartella omg-concept)
set -euo pipefail
cd "$(dirname "$0")/.."
FPS=12; PER=$((FPS * 8)); OUT=assets/film/d; Q=${Q:-56}
VF="fps=$FPS,scale=1920:1080:flags=lanczos,unsharp=5:5:0.35:5:5:0"
rm -rf "$OUT" film/tmp/hseq; mkdir -p "$OUT" film/tmp/hseq
n=0
add() { # $1 video, $2 fixed length (0 = all), $3 skip first frame (1/0)
  local dir=film/tmp/hseq/part; rm -rf $dir; mkdir -p $dir
  local lim=(); [ "$2" -gt 0 ] && lim=(-frames:v "$2")
  ffmpeg -v error -y -i "$1" -vf "$VF" "${lim[@]}" $dir/fr_%04d.png
  local got=$(ls $dir | wc -l)
  if [ "$2" -gt 0 ]; then
    for k in $(seq $((got + 1)) "$2"); do cp $(printf "$dir/fr_%04d.png" "$got") $(printf "$dir/fr_%04d.png" "$k"); done; got=$2
  fi
  for k in $(seq $((1 + $3)) "$got"); do
    n=$((n + 1)); mv $(printf "$dir/fr_%04d.png" "$k") $(printf "film/tmp/hseq/s%04d.png" "$n")
  done
}
for i in 1 2 3 4 5 6; do
  add film/clips/clip$i.mp4 $PER 0
  b=film/clips/bridge$i$((i + 1)).mp4
  if [ $i -lt 6 ] && [ -f "$b" ]; then add "$b" 0 1; fi
done
for k in $(seq 1 $n); do printf "film/tmp/hseq/s%04d.png $OUT/f%04d.webp\n" "$k" "$k"; done > film/tmp/hlist.txt
xargs -P 8 -n 2 sh -c "ffmpeg -v error -y -i \"\$0\" -c:v libwebp -quality $Q \"\$1\"" < film/tmp/hlist.txt
rm -rf film/tmp/hseq
echo "frames: $n  desktop: $(du -sh $OUT | cut -f1)"
