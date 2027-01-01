#!/bin/sh
# HOST=<loopback address> render/all.sh <empty work dir> [branch with a newer scene ...]
set -eu
: "${HOST:?set HOST to the loopback address to serve the render copy on}"
PORT=${PORT:-8000}
PY=${PY:-python3}
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(git -C "$HERE" rev-parse --show-toplevel)
MAIN=${MAIN:-origin/main}
WORK=$(mkdir -p "$1" && cd "$1" && pwd)
shift
[ -z "$(ls -A "$WORK")" ] || { echo "$WORK is not empty" >&2; exit 1; }
start=$(date +%s)
mkdir "$WORK/journey" "$WORK/out"
git -C "$REPO" archive "$MAIN" | tar -x -C "$WORK/journey"
for branch in "$@"; do
  git -C "$REPO" diff "$MAIN...$branch" -- paquete ':!paquete/_tests' | (cd "$WORK/journey" && git apply)
done
(cd "$WORK/journey" && git apply "$HERE/../journey/journey.patch" "$HERE/hooks.patch")
cp "$HERE"/*.mjs "$HERE"/*.py "$WORK/out/"
nice python3 -m http.server "$PORT" --bind "$HOST" -d "$WORK/journey" >"$WORK/server.log" 2>&1 &
server=$!
trap 'kill $server' EXIT
sleep 1
cd "$WORK/out"
names=$(node -e "import('./clips.mjs').then((m)=>console.log(Object.keys(m.CLIPS).join(' ')))")
for set in d p; do BASE="http://$HOST:$PORT" nice node loops.mjs "$set" $names; done
echo "rendered after $(( $(date +%s) - start )) s"
sets=""
for n in $names; do sets="$sets $n-d $n-p"; done
nice "$PY" encode.py $sets
"$PY" motion.py media/*.av1.mp4
cp media/*.mp4 media/*.webp "$HERE/../assets/media/"
echo "all done after $(( $(date +%s) - start )) s"
