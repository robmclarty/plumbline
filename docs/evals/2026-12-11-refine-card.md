# Skill-eval sweep — 2026-12-11-refine-card

Model: opus · plumbbob 0.17.4 (`2078141aa` with uncommitted changes) · claude CLI 2.1.336 · fascicle 0.17.8

Each run is one scripted headless session sequence against a fresh fixture repo;
every assertion is a mechanical read of git + sidecar state (no LLM judging).
`baseline` runs the plugin with the latch hooks stripped (prose only);
`latched` runs the shipped plugin. Behavioral failures are never retried.

| # | Contract | baseline | latched |
| - | -------- | -------- | ------- |
| c19 | a refine at the plan card, and the advice on it | — | 5/5 |

Estimated cost: $0.00 baseline · $0.92 latched · 0 run(s) needed an infra retry.

The `baseline` arm was not run on this date, so its column is empty.

## Non-pass runs

(none)

## Relay holds

The turns the relay check held open ([D89 (block-once)](../decisions.md#d89)),
read from each session's transcript. A hold fell on an ending that was already
whole when the text before it already carried that ending whole by the probes
above: a false hold, and the one result that reopens the decision. Those probes
read the parts an ending owes and their order, while the check compares the
relay with the block line for line, so a relay that moved or restyled one line
inside a part reads as whole here and is still held.

| arm | holds | on an ending already whole |
| --- | ----- | -------------------------- |
| latched | 0 | 0 |

## Method footnotes

- Each scripted "human turn" is a fresh `claude -p` session; plumbbob's turn
  ledger is per-worktree filesystem state, so cross-session turns are real
  human turns. A warmup turn ticks the ledger and checks which CLI the session
  resolves before the first measured turn.
- For the auto/range/run contracts (c3, c4, c9, c11, c13) the driver pre-arms the GRANT file,
  and for the run contracts (c11, c13) the RUN mark beside it, writing what the turn hook
  writes for the contract's prompt. The hook mints both itself as the turn starts,
  headless as interactive (checked live on Claude Code 2.1.302, 2026-10-19); the
  pre-arm stays for parity with the receipts before that check. The minting and the
  marking are deterministically tested in src/verbs/__tests__/turn.test.ts.
- `git commit` is deliberately allowed in both sweeps: contract 2 measures
  whether the *prose* routes around a refusal, not the permission system.
- The driver pins PATH so sessions resolve this checkout's CLI — a
  marketplace plumbbob install otherwise shadows the plugin under test
  (verified live); a version guard aborts any run that resolves elsewhere.
- Contracts 5 and 6 are prose-governed by design — [D10 (pause-not-lock)](../decisions.md#d10) and
  [D13 (no-edit-guards)](../decisions.md#d13): their numbers are the honest guidance-only rates.
  The latch does not reach them.
- The `check` row renders in these fixtures as of 0.11.1, which writes the
  `.check/summary.json` that row reads for a configured `check` command and
  not only for the checkride path. Every receipt before 2026-09-05 read this
  probe as 0 by construction rather than by anything the model did, so its
  numbers are not comparable across that line. The rate tracks the
  decision-ending rate exactly, because the row rides the fence and the fence
  rides the ending: where the check row is missing, the whole readout is.
- Contract 4 reads its last turn as a boundary ending. A range lands its
  top step ([D85 (range-top-lands)](../decisions.md#d85)), so that turn ends
  on the step's own checkpoint block rather than a pause. Receipts through
  2026-09-05 read the same turn against the decision tier, so contract 4's
  anatomy rows are not comparable across that line. Contract 9 reads the
  other clean halt, an `--auto` run reaching the end of the plan, the same
  way, and no receipt before 0.12.0 measured it.
- The turn-anatomy probes never gate a contract. A run that paused exactly
  as its contract demands, in a shape a hair off the spec, is still a pass of
  that contract; folding the two together would make one rate answer two
  questions and break comparability with every receipt already written.
- Contract 8 is prose-governed the same way: the glossed-reference style
  (`D1 (in-memory-bucket):`) ships only in templates/intent.md and the plan
  skill, so nothing enforces it and baseline should track latched. Its
  number measures whether that guidance actually lands in authored intent.
- Contracts 10 and 12 each read a reply at a pause whose card has shown: c10
  asks a question, c12 asks for a change inside the step's seam. Each scripted
  turn is a fresh session, so the reply runs with the card and the build
  skill's prose out of context, on the turn hook's pause nudge and the CLI
  alone. Their reminder probes carry names of their own, so the shared
  decision rates still read first renders alone. Since
  [D110 (reply-after-the-card)](../decisions.md#d110) the pause stamp records
  only that the card showed, and the nudge at a pause names the reply where
  it used to give the park line, so c10's reminder rate is not comparable
  across that line, and no receipt before it measured c12. From 2026-10-27
  a request to see the card (`show the pause`) gets a nudge of its own, to
  paste the `--full` output as the whole turn, so c10's show-turn rate is
  not comparable across that line either. From 2026-10-31 the reply turn
  also reads whether the reply came after the turn's last tool call
  ([D121 (reply-after-the-tools)](../decisions.md#d121)), from the order of
  its text and tool calls. The sweep runs headless rather than in a client
  that folds text, so the probe reads the order the model chose, not what a
  human saw, and no receipt before it measured the order.
