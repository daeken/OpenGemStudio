#!/bin/sh
# Publish the already built dist/ tree to origin's gh-pages branch.
# Use an isolated index so the user's checkout and staging area stay intact.
set -eu
cd "$(dirname "$0")/.."
test -s dist/index.html
test -f dist/.nojekyll
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
branch=refs/heads/gh-pages
parent=$(git ls-remote --heads origin "$branch" | cut -f1)
if [ -n "$parent" ]; then
  git fetch --quiet origin "$branch"
  parent=$(git rev-parse FETCH_HEAD)
fi
source=$(git rev-parse --short HEAD)
export GIT_INDEX_FILE="$tmp/index"
export GIT_DIR="$(git rev-parse --absolute-git-dir)"
export GIT_WORK_TREE="$PWD/dist"
cd dist
git read-tree --empty
git add --force -- .
# Keep the custom domain selected in this repository's Pages settings. GitHub
# creates CNAME on the publishing branch. A fork starts with its own settings.
if [ -n "$parent" ] && [ ! -f CNAME ] && git cat-file -e "$parent:CNAME" 2>/dev/null; then
  git update-index --add --cacheinfo "100644,$(git rev-parse "$parent:CNAME"),CNAME"
fi
tree=$(git write-tree)
if [ -n "$parent" ]; then
  if [ "$(git rev-parse "$parent^{tree}")" = "$tree" ]; then
    echo "Pages already has this build."
    exit 0
  fi
  commit=$(git commit-tree "$tree" -p "$parent" -m "Publish OpenGemStudio $source")
else
  commit=$(git commit-tree "$tree" -m "Publish OpenGemStudio $source")
fi
git push origin "$commit:$branch"
