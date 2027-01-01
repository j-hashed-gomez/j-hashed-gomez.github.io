#!/bin/sh
# sh cv-build-2/move/move.sh
# Puts the CV at / and /es/ in the working tree it is run in. Nothing is committed or pushed.
# Run it on a branch, after the joined journey is in main. Check with linkcheck.mjs.
set -eu
cd "$(dirname "$0")/../.."
[ -f cv-build-2/build.mjs ] && [ -f paquete.html ] || { echo 'run it in a checkout that still has cv-build-2/' >&2; exit 1; }
[ ! -e _cv ] && [ ! -e assets ] && [ ! -e es ] || { echo '_cv/, assets/ or es/ already exist' >&2; exit 1; }

# the journey's changes, with the CV's new addresses
sed -e 's#cv-build-2/es/#es/#g' -e 's#cv-build-2/assets/#assets/#g' -e 's#cv-build-2/#./#g' \
  cv-build-2/journey/journey.patch > cv-build-2/journey/journey.root.patch
git apply cv-build-2/journey/journey.root.patch
mv cv-build-2/journey/journey.root.patch cv-build-2/journey/journey.patch

mv cv-build-2/assets assets
mv cv-build-2/resume.html resume.html
sed -i '/<meta name="robots" content="noindex">/d' resume.html
# a folder that starts with _ is not published by GitHub Pages (Jekyll): sources, tests, READMEs
mkdir _cv
for f in build.mjs README.md render test journey move; do mv "cv-build-2/$f" "_cv/$f"; done
rm cv-build-2/index.html cv-build-2/es/index.html
rmdir cv-build-2/es cv-build-2
rm -f index.html
node _cv/build.mjs
[ ! -e .nojekyll ] || echo 'WARNING: .nojekyll exists, _cv/ would be published' >&2

echo 'Files of the old site that nothing refers to any more (left in place):'
node _cv/move/linkcheck.mjs --unused
