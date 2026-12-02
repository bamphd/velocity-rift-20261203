#!/usr/bin/env bash
# bench.sh — standard local benchmark harness (PROTOKOL ZERO-FLAG, locked 2026-12-03)
# One run = (a) grade-local, (b) 200+ fuzz/extreme cases (zero crash/timeout),
# (c) tie-breaker measurement (runtime + bundle/file size), (d) zero-flag sensor.
# Per bounty: set ENTRY_CMD, GRADE_CMD, FUZZ_CMD, SIZE_PATHS below. Mirror
# results are LOCAL SIMULATION — final scores only come from the server.
set -u
cd "$(dirname "$0")"

ENTRY_CMD="${ENTRY_CMD:-}"        # e.g. "node main.mjs" or "python3 main.py"
GRADE_CMD="${GRADE_CMD:-}"        # kit grade-local command, if any
FUZZ_CMD="${FUZZ_CMD:-}"          # per-case fuzz runner; receives seed as $1
FUZZ_CASES="${FUZZ_CASES:-200}"
SIZE_PATHS="${SIZE_PATHS:-.}"     # files/dirs counted for the tie-breaker
TIMEOUT_S="${TIMEOUT_S:-60}"

fail=0
echo "== bench.sh $(date '+%Y-%m-%d %H:%M:%S %Z') =="

# (a) grade-local
if [ -n "$GRADE_CMD" ]; then
  echo "-- grade-local: $GRADE_CMD"
  timeout "$TIMEOUT_S" bash -c "$GRADE_CMD" > /tmp/bench-grade.log 2>&1
  code=$?
  echo "grade-local exit=$code (log: /tmp/bench-grade.log)"
  [ "$code" -ne 0 ] && fail=1
else
  echo "-- grade-local: SKIPPED (GRADE_CMD unset)"
fi

# (b) fuzzing: FUZZ_CASES random/extreme cases, zero crash/timeout allowed
if [ -n "$FUZZ_CMD" ]; then
  echo "-- fuzz: $FUZZ_CASES cases"
  crashes=0
  for seed in $(seq 1 "$FUZZ_CASES"); do
    timeout "$TIMEOUT_S" bash -c "$FUZZ_CMD $seed" > /tmp/bench-fuzz-$seed.log 2>&1
    [ $? -ne 0 ] && crashes=$((crashes + 1))
  done
  echo "fuzz crashes/timeouts: $crashes / $FUZZ_CASES"
  [ "$crashes" -ne 0 ] && fail=1
else
  echo "-- fuzz: SKIPPED (FUZZ_CMD unset)"
fi

# (c) tie-breaker: runtime of one entry run + counted size
if [ -n "$ENTRY_CMD" ]; then
  start=$(date +%s%N)
  timeout "$TIMEOUT_S" bash -c "$ENTRY_CMD" > /tmp/bench-run.log 2>&1
  code=$?
  end=$(date +%s%N)
  ms=$(( (end - start) / 1000000 ))
  echo "entry exit=$code runtime=${ms}ms"
  [ "$code" -ne 0 ] && fail=1
fi
total_bytes=0
for p in $SIZE_PATHS; do
  b=$(du -sb "$p" 2>/dev/null | cut -f1)
  total_bytes=$((total_bytes + ${b:-0}))
done
echo "tie-breaker size: ${total_bytes} bytes (paths: $SIZE_PATHS)"

# (d) zero-flag sensor: no exec/eval/base64/zlib packing, no >200-char
# spaceless lines, no credential patterns, LICENSE present.
echo "-- zero-flag sensor"
hits=$(grep -rnE '\b(exec|eval)\s*\(|fromBase64|atob\(|zlib|deflate|inflate' \
  --include='*.py' --include='*.js' --include='*.mjs' --include='*.ts' . 2>/dev/null | grep -v bench.sh | head -5)
[ -n "$hits" ] && { echo "SENSOR HIT (exec/eval/packing):"; echo "$hits"; fail=1; }
long=$(awk 'length($0) > 200 && $0 !~ / / {print FILENAME": "length($0)" chars"}' \
  $(find . -name '*.py' -o -name '*.js' -o -name '*.mjs' -o -name '*.ts' 2>/dev/null) 2>/dev/null | head -5)
[ -n "$long" ] && { echo "SENSOR HIT (long spaceless line):"; echo "$long"; fail=1; }
secret=$(grep -rniE '(api[_-]?key|secret|password|private[_-]?key|bearer [a-z0-9])' \
  --include='*.py' --include='*.js' --include='*.mjs' --include='*.ts' --include='*.json' . 2>/dev/null | grep -v bench.sh | head -5)
[ -n "$secret" ] && { echo "SENSOR HIT (credential pattern):"; echo "$secret"; fail=1; }
[ -f LICENSE ] || { echo "SENSOR HIT: LICENSE missing at repo root"; fail=1; }

echo "== bench result: $([ "$fail" -eq 0 ] && echo PASS || echo FAIL) =="
exit "$fail"
