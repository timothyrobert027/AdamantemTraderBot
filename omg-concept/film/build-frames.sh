#!/usr/bin/env bash
# Trasforma scene e passaggi in un'unica sequenza di fotogrammi per lo scorrimento.
# Ordine: clip1, bridge12, clip2, bridge23, ... clip6 (film/clips/clipN.mp4, film/clips/bridgeNM.mp4)
# Uso: bash film/build-frames.sh   (dalla cartella omg-concept)
set -euo pipefail
cd "$(dirname "$0")/.."
FPS=12; PER=$((FPS * 8)); OUT=assets/film
rm -rf "$OUT/d" "$OUT/m" film/tmp/seq; mkdir -p "$OUT/d" "$OUT/m" film/tmp/seq
n=0; segs=""
add() { # $1 video, $2 fixed length in frames (0 = all), $3 skip first frame (1/0)
  local dir=film/tmp/seq/part; rm -rf $dir; mkdir -p $dir
  local lim=(); [ "$2" -gt 0 ] && lim=(-frames:v "$2")
  ffmpeg -v error -y -i "$1" -vf "fps=$FPS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720" "${lim[@]}" $dir/fr_%04d.png
  local got=$(ls $dir | wc -l)
  if [ "$2" -gt 0 ]; then
    for k in $(seq $((got + 1)) "$2"); do cp $(printf "$dir/fr_%04d.png" "$got") $(printf "$dir/fr_%04d.png" "$k"); done; got=$2
  fi
  local c=0
  for k in $(seq $((1 + $3)) "$got"); do
    n=$((n + 1)); c=$((c + 1)); cp $(printf "$dir/fr_%04d.png" "$k") $(printf "film/tmp/seq/s%04d.png" "$n")
  done
  ADDED=$c
}
for i in 1 2 3 4 5 6; do
  src=film/clips/clip$i.mp4; [ -f "$src" ] || src=film/tmp/ph$i.mp4
  start=$n; add "$src" $PER 0; clip=$ADDED; bridge=0
  b=film/clips/bridge$i$((i + 1)).mp4
  if [ $i -lt 6 ] && [ -f "$b" ]; then add "$b" 0 1; bridge=$ADDED; fi
  segs+="{\"start\":$start,\"clip\":$clip,\"bridge\":$bridge},"
done
for k in $(seq 1 $n); do
  f=$(printf "film/tmp/seq/s%04d.png" "$k"); o=$(printf "f%04d.webp" "$k"); echo "$f $OUT/d/$o $OUT/m/$o"
done > film/tmp/list.txt
cat film/tmp/list.txt | xargs -P 8 -n 3 sh -c 'ffmpeg -v error -y -i "$0" -c:v libwebp -quality 46 "$1" && ffmpeg -v error -y -i "$0" -vf scale=854:480 -c:v libwebp -quality 40 "$2"' 2>/dev/null || true
ffmpeg -v error -y -i "$OUT/d/f0001.webp" -q:v 3 "$OUT/poster.jpg"
cat > "$OUT/film.json" <<J
{ "clips": 6, "perClip": $PER, "fps": $FPS, "total": $n,
  "segments": [${segs%,}],
  "sets": { "d": { "dir": "assets/film/d", "w": 1920, "h": 1080 }, "m": { "dir": "assets/film/m", "w": 854, "h": 480 }, "p": { "dir": "assets/film/p", "w": 540, "h": 960 } } }
J
rm -rf film/tmp/seq
echo "frames: $n  desktop: $(du -sh $OUT/d | cut -f1)  mobile: $(du -sh $OUT/m | cut -f1)"
