#!/usr/bin/env bash
# Trasforma le 6 clip del film in sequenze di fotogrammi per lo scorrimento.
# Uso: bash film/build-frames.sh   (dalla cartella omg-concept)
set -euo pipefail
cd "$(dirname "$0")/.."
FPS=12; PER=$((FPS * 8)); OUT=assets/film
rm -rf "$OUT/d" "$OUT/m"; mkdir -p "$OUT/d" "$OUT/m" film/tmp
n=0
for i in 1 2 3 4 5 6; do
  src=film/clips/clip$i.mp4; [ -f "$src" ] || src=film/tmp/ph$i.mp4
  rm -rf film/tmp/c$i; mkdir -p film/tmp/c$i
  ffmpeg -v error -y -i "$src" -vf "fps=$FPS,scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720" -frames:v $PER film/tmp/c$i/fr_%04d.png
  got=$(ls film/tmp/c$i/fr_*.png | wc -l)
  # se la clip è più corta, ripeti l'ultimo fotogramma
  last=$(printf "film/tmp/c$i/fr_%04d.png" "$got")
  for k in $(seq $((got + 1)) $PER); do cp "$last" "$(printf "film/tmp/c$i/fr_%04d.png" "$k")"; done
  for k in $(seq 1 $PER); do
    n=$((n + 1)); f=$(printf "film/tmp/c$i/fr_%04d.png" "$k"); o=$(printf "f%04d.webp" "$n")
    echo "$f $OUT/d/$o $OUT/m/$o"
  done
done > film/tmp/list.txt
# conversione in parallelo
cat film/tmp/list.txt | xargs -P 8 -n 3 sh -c 'ffmpeg -v error -y -i "$0" -c:v libwebp -quality 46 "$1" && ffmpeg -v error -y -i "$0" -vf scale=854:480 -c:v libwebp -quality 40 "$2"' 2>/dev/null || true
ffmpeg -v error -y -i "$OUT/d/f0001.webp" -q:v 3 "$OUT/poster.jpg"
cat > "$OUT/film.json" <<J
{ "clips": 6, "perClip": $PER, "fps": $FPS,
  "sets": { "d": { "dir": "assets/film/d", "w": 1280, "h": 720 }, "m": { "dir": "assets/film/m", "w": 854, "h": 480 } } }
J
echo "frames: $(ls $OUT/d | wc -l)  desktop: $(du -sh $OUT/d | cut -f1)  mobile: $(du -sh $OUT/m | cut -f1)"
