# Architecture

> **Status: in progress.** This page sketches the broad strokes for contributors and
> executor authors. The parts marked *(research)* are direction, not contract; they
> track the working notes in [`research/`](../research/) and will firm up as those
> decisions land. The settled design record is [`decisions.md`](decisions.md).

## The three layers

PlumbBob splits judgment from mechanics from state, and the boundary between the
layers is the product:

```text
  plumbbob skills        judgment — compose, propose, pause; the model reads and writes
       │                 prose, and every convergence waits for the human
       ▼  (shell out)
  plumbbob CLI           mechanics — deterministic verbs: parse, refuse, commit,
       │                 record; no model, no network, exit codes as the contract
       ▼  (read/write)
  .plumbbob/ sidecar     state — plain markdown + flat text files in your repo;
                         everything inspectable and hand-editable
```

Anything that must be *reliable* lives in the CLI (a checkpoint that refuses on red, a
revert that only targets recorded SHAs). Anything that requires *judgment* lives in a
skill (composing a park line, classifying a harvest, self-reviewing a diff). The state
between them is never hidden: the sidecar is the whole memory.

## The CLI (`src/`)

- `cli.ts`: the executable shell; the **only** `process.exit` in the codebase
  (enforced by `rules/no-process-exit.yml`), so everything below it is importable by
  tests.
- `cli-core.ts`: verb routing and the help table.
- `verbs/`: one file per verb, each a `(cwd, args) → exit code` function; six of them
  (`acp`, `agent`, `check`, `checkpoint`, `doctor`, `start`) are async and return a promise of the code.
- `lib/`: the shared mechanics: `git.ts` (additive-only git, [C5 (additive-git)](decisions.md#c5)), `sidecar.ts` (paths,
  planes, excludes, the detail file), `intent.ts` (step/seam parsing), `orient.ts` (the dashboard, the build
  order and the build ranges, and the run a prompt names, [D95 (run-verb)](decisions.md#d95)),
  `steplist.ts` (the one grammar a typed range and a run's grant are read in, [D91 (step-list-grants)](decisions.md#d91)),
  `settings.ts` (the ladder, [D27 (settings-ladder)](decisions.md#d27)), `check.ts` (the gate), `reentry.ts` (the
  marker that keeps a gate from re-entering itself through its own test suite), `latch.ts` (the approval
  latch, [D64 (approval-latch)](decisions.md#d64), and the stop's, [D103 (stop-latched)](decisions.md#d103)), `notice.ts` (the one formatter for every line the CLI says and the
  order an ending stacks in), `commitmsg.ts` and `commitbody.ts` (Conventional subjects, [D68 (conventional-subjects)](decisions.md#d68),
  and the `--body` reader), `buildlog.ts` and `buildlogsync.ts` (the ledger and its CLI-owned mirror), `agents.ts`
  (the doorway), `acp.ts` (the proxy between an ACP editor and the agent, pure over the effects passed to it,
  [D172 (click-is-a-turn)](decisions.md#d172)) and `acp-agent.ts` (the one spawn of the agent it proxies),
  `plugins.ts` (install detection), `templates.ts` (the scaffold templates `start` and
  `spike` stamp), `links.ts` (the one place a detail file's relative links are re-aimed when its text
  is copied into the build log, [D116 (links-re-rooted)](decisions.md#d116)).

Structural invariants are machine-enforced by the ast-grep rules in `rules/`:
functional/procedural only ([C1 (functional-only)](decisions.md#c1)), node builtins plus the dependency allowlist ([C2 (few-deliberate-deps)](decisions.md#c2)),
subprocess spawning centralized, output through `process.stdout`/`stderr` only,
deletions confined to their sanctioned files ([C4 (never-destroy)](decisions.md#c4)), no history-rewriting git token and
`resetHard` importable only by `revert.ts` ([C5 (additive-git)](decisions.md#c5)), and no loop-advancing import in the
agent path ([C6 (no-advance-verb)](decisions.md#c6)).

## The turn: the CLI renders, the model relays

Every turn ends in the same shape, and the split above decides who renders which part
([the turn anatomy](presentation.md); [D80 (cli-renders-model-relays)](decisions.md#d80)). The model writes its judgment (the summary, the
highlights, the three judgment rows, the recommendation) into `.plumbbob/detail.md`;
`plumbbob handoff` measures the rest (the check row from the gate's summary, the seam and
diff rows and the changed files from git, the `spent` row from `stats.json` and the turn
ledger, the state table's Verdict and pointers), folds the two into one block, and the
skill pastes that block as the whole turn. The highlights stay in the file, one link away
from the card. A card shows once: a later turn at it is the model's reply, closed by one
line ([D110 (reply-after-the-card)](decisions.md#d110)). A transition verb
(`checkpoint`, `park`, `harvest`, `order`, `defer`, `revert`, `abandon`, `spike`, `use`, `finish`)
prints its own ending the same way, through the one formatter in `lib/notice.ts`, so a
boundary or a driver turn is one command's output and cannot disagree with itself. A run's
stop card is the decision turn for a whole range: `handoff --stop` renders it from the
range's detail file and a readout measured across the range's commits, and `harvest`
records the reply ([D100 (stop-card)](decisions.md#d100)). The detail file is
the wire and the build log is the archive: `checkpoint` records it beneath the step's
dated line in `build-log.md`'s Log and truncates it, so the record rides the branch into
the PR.

## The two planes ([D17 (two-planes)](decisions.md#d17)/[D26 (build-folders)](decisions.md#d26))

The sidecar splits by lifetime. The **artifact plane** is tracked (`settings.json`
and each `builds/<slug>/` folder: intent, build-log, checkpoints, report, `stats.json`,
`harness.json`, and any `spike-NN-<slug>.md` report), so a build's record rides its branch
into the PR. The **control plane** is per-worktree ephemera, excluded via the shared
gitdir's `info/exclude` ([D33 (info-exclude)](decisions.md#d33)), never `.gitignore`:
`STATE` (its content is the active-build cursor, [D28 (state-cursor)](decisions.md#d28)), `settings.local.json` (the personal overlay),
the latch's `TURN` and `GRANT` files, the run's `RUN` and `PROMPT`, the relay's `RELAY`, the
in-flight step's `detail.md`, each build's `STEP`/`SEAM`/`SPIKE`/`TICK`/`PAUSE`/`STOP` markers
and `handoff.json` ledger, and the gate's `.check/` output. Phase is **derived, not stored**:
SPIKE marker ⇒ SPIKE, STEP present ⇒ BUILD, otherwise DESIGN.

## The check gate ([D32 (checkride-gate)](decisions.md#d32))

Two tiers with different jobs. The **heavy** gate runs inside the verify tick:
[checkride](https://www.npmjs.com/package/checkride) imported programmatically (the one
runtime dependency), or the `"check"` shell command from the settings ladder as the
override. Exit codes are the contract: 0 green, 1 red, 2 the-gate-itself-broke. The
**light** tier is the post-edit hook: file-scoped, non-blocking lint feedback injected into
the model's context, gated on an active build. Three more hooks ride beside it, none a
gate on the code: a `git commit` ask-hook that turns a raw commit into a permission
question while a step is in flight ([D66 (oob-commits-surfaced)](decisions.md#d66)), the
`UserPromptSubmit` hook that ticks the turn ledger the latch reads, and the `Stop` relay
check. That last one is the only hook that holds a turn open, and what it holds is the
ending: a decision ending (a pause card or its reminder, the plan card, a stop card) that did
not close the turn, or an orientation ending (a checkpoint's boundary, the plan commit, a
stop's record, `finish`) that appeared nowhere in it, gets one retry
([D89 (block-once)](decisions.md#d89)); a reply written before a tool call and buried under
the reminder is held once the same way ([D121 (reply-after-the-tools)](decisions.md#d121)).

## Distribution

The npm package *is* the Claude Code plugin: `.claude-plugin/plugin.json` plus
conventional `skills/` and `hooks/hooks.json`, delivered either by the marketplace or
by `plumbbob init`'s symlink into `~/.claude/skills/`. The two paths are co-equal and
mutually exclusive; `doctor` arbitrates. See [`install.md`](install.md).

## The doorway

User-authored agents plug in as subprocesses speaking a JSON envelope (the step context on
stdin, one envelope on stdout, prose streamed on stderr), discovered under
`.plumbbob/agents/<name>/` and bound per build to a step's `before`, `build`, or `after`
slot in `harness.json`. No envelope field can advance the loop ([C6 (no-advance-verb)](decisions.md#c6)):
an agent informs the pause, and the human still ticks it. The contract is
[`agents.md`](agents.md); the analysis that shaped it is
[`research/04-user-agent-plugins.md`](../research/04-user-agent-plugins.md).

## In progress *(research)*

- **Multi-host**: the same skills placed where other agents look, Cursor first through its
  own global plugin system rather than an `init` flag (`init` takes only `--uninstall` and
  `--force`; the analysis is `research/09-cursor-host.md`, a working note outside the tracked
  tree); the npm package
  as the agent-neutral carrier
  ([`research/02-model-agnostic-standalone.md`](../research/02-model-agnostic-standalone.md)).
- **The reasoning seam**: how skills reach a frontier model from non-Claude hosts;
  evaluated and settled in
  [`research/03-reasoning-seam-and-fascicle-plan.md`](../research/03-reasoning-seam-and-fascicle-plan.md)
  (host-plugin tool; a local-model "fascicle" was declined).

---

*For the why behind these shapes, [`decisions.md`](decisions.md) is the key the source
cites; [`cli-reference.md`](cli-reference.md) documents the verb surface this
architecture serves.*
