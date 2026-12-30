#!/usr/bin/env bash
set -euo pipefail
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cat research/joint-plans/archive/52803764454.zip.b64.* | base64 --decode > "$work/run.zip"
echo "e5ad98894a1a85712ea7bec401e25cafd317585ee3780e66e6c4be8168109371  $work/run.zip" | sha256sum --check
python research/joint-plans/build.py
python research/support-potential/retain.py "$work/run.zip" "$work/receipt" 52803764454 18261574554 e63d2f9cce6e85c07c3aaeb712503c2785d747a3
node --check research/decision-tools/adapter.mjs
node --test research/{decision-tools,joint-plans,support-potential,actor-dependency,matchup-role-value,purpose-directed-decisions}/test.mjs
node research/joint-plans/verify.mjs "$work/receipt"
node research/joint-plans/lessons.mjs "$work/receipt" > "$work/lessons.json"
cmp "$work/lessons.json" research/joint-plans/lessons.json
node research/decision-tools/replay.mjs "$work/receipt" > "$work/review.json"
cmp "$work/review.json" research/decision-tools/review.json
