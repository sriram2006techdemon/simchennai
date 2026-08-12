#!/usr/bin/env bash
# One-step publish for SimChennai.
#
#   bash push-to-github.sh
#
# It logs you in if needed, creates the public repo, pushes, and prints your
# repository URL and profile link at the end.

set -e
cd "$(dirname "$0")"

echo "=============================================="
echo " SimChennai  ->  GitHub"
echo "=============================================="
echo

# 1. make sure we are logged in
if ! gh auth status >/dev/null 2>&1; then
  echo "You are not logged into GitHub yet."
  echo "A browser window will open. Choose:"
  echo "    GitHub.com  ->  HTTPS  ->  Login with a web browser"
  echo
  gh auth login
  echo
fi

USER=$(gh api user --jq .login)
echo "Signed in as: $USER"
echo

# 2. create the repository if it does not exist yet
if gh repo view "$USER/simchennai" >/dev/null 2>&1; then
  echo "Repository already exists — pushing the latest commits."
  git remote get-url origin >/dev/null 2>&1 || \
    git remote add origin "https://github.com/$USER/simchennai.git"
  git push -u origin main
else
  echo "Creating the public repository…"
  gh repo create simchennai \
    --public \
    --source=. \
    --remote=origin \
    --push \
    --description "A climate strategy game on the real map of Chennai — real NASA and OpenStreetMap data, real physics, and a printable policy proposal at the end."
fi

# 3. add the topics that help people find it
gh repo edit "$USER/simchennai" \
  --add-topic chennai \
  --add-topic climate \
  --add-topic open-data \
  --add-topic nasa \
  --add-topic openstreetmap \
  --add-topic maplibre \
  --add-topic civic-tech \
  --add-topic serious-game >/dev/null 2>&1 || true

echo
echo "=============================================="
echo " DONE"
echo "=============================================="
echo "Repository:  https://github.com/$USER/simchennai"
echo "Your profile: https://github.com/$USER"
echo
