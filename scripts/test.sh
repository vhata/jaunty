#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Import the suites directly. Node's --test counts an empty file as a pass.
node --test-reporter=tap --input-type=module -e '
  import { globSync } from "node:fs";
  for (const file of globSync("test/*.test.js")) await import("./" + file);
' | awk '
  { print }
  /^# pass [1-9]/ { passed = 1 }
  END { if (!passed) { print "No passing tests" > "/dev/stderr"; exit 1 } }
'
