#!/bin/sh
# HOST=<loopback address> render/all.sh <empty work dir> [branch with a newer scene ...]
# ONLY="atos tape" draws those clips alone (names in clips.mjs); MAIN=<commit> pins the journey.
set -eu
: "${HOST:?set HOST to the loopback address to serve the render copy on}"
PORT=${PORT:-8000}
PY=${PY:-python3}
HERE=$(cd "$(dirname "$0")" && pwd)
REPO=$(git -C "$HERE" rev-parse --show-toplevel)
# The journey the page enters: main, or the branch that joins the polished scenes while it is ahead.
if [ -z "${MAIN:-}" ]; then
  MAIN=origin/feature/paquete-phase-7
  if ! git -C "$REPO" rev-parse -q --verify "$MAIN" >/dev/null || git -C "$REPO" merge-base --is-ancestor "$MAIN" origin/main; then MAIN=origin/main; fi
fi
echo "journey: $MAIN $(git -C "$REPO" rev-parse --short "$MAIN")"
WORK=$(mkdir -p "$1" && cd "$1" && pwd)
shift
[ -z "$(ls -A "$WORK")" ] || { echo "$WORK is not empty" >&2; exit 1; }
start=$(date +%s)
mkdir "$WORK/journey" "$WORK/out"
git -C "$REPO" archive "$MAIN" | tar -x -C "$WORK/journey"
for branch in "$@"; do
  git -C "$REPO" diff "$MAIN...$branch" -- paquete ':!paquete/_tests' | (cd "$WORK/journey" && git apply)
done
# after the move this folder is _cv/ and the assets are at the root
ASSETS=$HERE/../assets
[ "$(basename "$(dirname "$HERE")")" != _cv ] || ASSETS=$HERE/../../assets
(
  cd "$WORK/journey"
  # a journey that already carries the CV's changes (moved and merged) is left as it is
  git apply --reverse --check "$HERE/../journey/journey.patch" 2>/dev/null || git apply "$HERE/../journey/journey.patch"
  git apply "$HERE/hooks.patch"
  # the patched sheet asks for the CV's fonts
  mkdir -p cv-build-2/assets && cp -r "$ASSETS/fonts" cv-build-2/assets/
)
cp "$HERE"/*.mjs "$HERE"/*.py "$WORK/out/"
nice python3 -m http.server "$PORT" --bind "$HOST" -d "$WORK/journey" >"$WORK/server.log" 2>&1 &
server=$!
trap 'kill $server' EXIT
sleep 1
cd "$WORK/out"
names=$(node -e "import('./clips.mjs').then((m)=>{const all=Object.keys(m.CLIPS),only=(process.env.ONLY||'').split(' ').filter(Boolean),bad=only.filter((n)=>!all.includes(n));if(bad.length){console.error('no such clip: '+bad+'; there are: '+all);process.exit(1)}console.log((only.length?only:all).join(' '))})")
for set in d p; do BASE="http://$HOST:$PORT" nice node loops.mjs "$set" $names; done
echo "rendered after $(( $(date +%s) - start )) s"
sets=""
for n in $names; do sets="$sets $n-d $n-p"; done
nice "$PY" encode.py $sets
# the closing picture is a still: alone, there is no video to measure
if ls media/*.av1.mp4 >/dev/null 2>&1; then "$PY" motion.py media/*.av1.mp4; fi
cp media/* "$ASSETS/media/"
echo "all done after $(( $(date +%s) - start )) s"
