# Balance notes

## Harness

- Smoke: `npm run test:balance` (4 matches, writes `tests/output/balance_stats.json`)
- Full gates: `BALANCE_FULL=1 npm run test:balance` (≥20 matches; ≥2 schemes at ≥20% win rate; no scheme ≥60%)

## Tuning levers

- Athlete costs / ratings in `src/data/athletes.ts`
- Scheme breakpoints in `src/data/schemes.ts`
- Play-call modifiers in `src/data/playCalls.ts`
- HP chips in `src/data/rules.fixture.ts` (`baseChip`, `tieChip`, margin bonus)

## Observations

Initial AI focus tags are diversified across eight scheme pairs so early batches do not collapse to a single archetype. Re-run the full harness after content changes and paste win-rate tables here.
