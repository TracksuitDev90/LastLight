#!/bin/sh
# All six starting pairs at once, one process each. Usage: tools/balance.sh [days] [seeds] [-b] [--lazy]
cd "$(dirname "$0")/.." && seq 0 5 | xargs -P "$(nproc)" -I{} npx tsx tools/balance.ts "$@" --pair={}
