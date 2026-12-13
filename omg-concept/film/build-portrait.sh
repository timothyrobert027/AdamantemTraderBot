#!/usr/bin/env bash
# Set di fotogrammi verticale per i telefoni: ritaglio centrale 9:16 dalle clip a 1080p,
# così sul telefono la pietra resta nitida (prima si ingrandiva un fotogramma 854x480).
# Stessa sequenza di build-frames.sh: clip1, bridge12, clip2, ... clip6.
# Uso: bash film/build-portrait.sh   (dalla cartella omg-concept)
set -euo pipefail
cd "$(dirname "$0")/.."
FPS=12; PER=$((FPS * 8)); OUT=assets/film/p; Q=${Q:-68}
VF="fps=$FPS,crop=ih*9/16:ih,scale=540:960:flags=lanczos,unsharp=5:5:0.55:5:5:0"
rm -rf "$OUT" film/tmp/pseq; mkdir -p "$OUT" film/tmp/pseq
n=0
add() { # $1 video, $2 fixed length (0 = all), $3 skip first frame (1/0)
  local dir=film/tmp/pseq/part; rm -rf $dir; mkdir -p $dir
  local lim=(); [ "$2" -gt 0 ] && lim=(-frames:v "$2")
  ffmpeg -v error -y -i "$1" -vf "$VF" "${lim[@]}" $dir/fr_%04d.png
  local got=$(ls $dir | wc -l)
  if [ "$2" -gt 0 ]; then
    for k in $(seq $((got + 1)) "$2"); do cp $(printf "$dir/fr_%04d.png" "$got") $(printf "$dir/fr_%04d.png" "$k"); done; got=$2
  fi
  for k in $(seq $((1 + $3)) "$got"); do
    n=$((n + 1)); mv $(printf "$dir/fr_%04d.png" "$k") $(printf "film/tmp/pseq/s%04d.png" "$n")
  done
}
for i in 1 2 3 4 5 6; do
  add film/clips/clip$i.mp4 $PER 0
  b=film/clips/bridge$i$((i + 1)).mp4
  if [ $i -lt 6 ] && [ -f "$b" ]; then add "$b" 0 1; fi
done
for k in $(seq 1 $n); do printf "film/tmp/pseq/s%04d.png $OUT/f%04d.webp\n" "$k" "$k"; done > film/tmp/plist.txt
xargs -P 8 -n 2 sh -c "ffmpeg -v error -y -i \"\$0\" -c:v libwebp -quality $Q \"\$1\"" < film/tmp/plist.txt
rm -rf film/tmp/pseq
echo "frames: $n  portrait: $(du -sh $OUT | cut -f1)"
