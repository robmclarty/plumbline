# CLI reference

The `plumbbob` CLI is the mechanical layer under the `/plumbbob:*` skills. The skills shell
out to the CLI, so in the loop you rarely type it. It is a first-class path on its own: every
verb runs from a terminal, and a few (`use`, `handoff`, `defer`, `check`, `agent`) have
no skill of their own. [`cli-only.md`](cli-only.md) drives one build that way. This page
documents the full surface, for driving PlumbBob from a terminal or another harness and for
reading what each skill actually runs.

```text
plumbbob <verb> [args]      # also available as `pb`
```

It is a lean CLI (node builtins plus one deliberate dependency,
[checkride](https://www.npmjs.com/package/checkride) ([**C2 (few-deliberate-deps)**](decisions.md#c2), amended; [**D32 (checkride-gate)**](decisions.md#d32))) that runs
natively on Node ≥ 22.18. Every verb writes to stdout/stderr and returns an exit code; none
calls `process.exit`, which the bin entry alone owns (`rules/no-process-exit.yml`).

## Verbs at a glance

| Verb | Synopsis | Effect |
| ------ | ---------- | -------- |
| `setup` | `setup` | ready a repo for its first build: `.plumbbob/`, `settings.json`, the control-file excludes |
| `start` | `start <title> [--slug <name>] [--local] [--allow-dirty]` | scaffold `builds/<slug>/`, record baseline, open the session |
| `status` | `status [--build <slug>] [--typed <build\|run>] [--invoked "<args>"] [--run "<args>"] [--questions] [--json]` | print the orientation dashboard (or `NO ACTIVE SESSION`) |
| `build` | `build [<n>] [--build <slug>]` | write step `n`'s seam + `STEP` (goes in-flight) |
| `handoff` | `handoff [<n>] [--full] [--plan] [--driver] [--stop] [--harvest] [--build <slug>]` | print the turn's whole CLI-rendered ending by tier, or the one line for a card already shown |
| `check` | `check [--bail] [--changed] [--all] [--only a,b] [--skip a,b] [--include a,b]` | run the heavy gate; no state change |
| `checkpoint` | `checkpoint [<n>] [--plan] [-m <msg>] [--body <<'BODY'…]` | gate on green, commit, record SHA, mark step done |
| `revert` | `revert [--to <n>] [--build <slug>]` | `git reset --hard` to a checkpoint SHA |
| `abandon` | `abandon [--build <slug>]` | drop the in-flight step, keep its work in the tree |
| `park` | `park <text>` | append a line to the park list |
| `defer` | `defer <Qn> <what settles it>` | leave an open question to the work, until what will settle it |
| `harvest` | `harvest` | record a harvest from the detail file, and at a run's stop the range's review |
| `order` | `order <steps>` \| `order --reset` | set the build order: the undone steps in the sequence to build them |
| `export` | `export [<slug>]` | write the build's plan as data: `plan.json` beside `intent.md`, in `runciter.plan/2` |
| `research` | `research --stamp [<dep>…] [--build <slug>]` \| `research [--build <slug>]` | stamp the build's `research.md` with the date, the lockfiles and the versions it was done against |
| `spike` | `spike <slug> [opt…] [--build <slug>]` \| `spike report <slug>` \| `spike done` | throwaway worktree experiment |
| `agent` | `agent list` \| `agent run <name> [--step N] [--mode …] [--agent <path>] [--build <slug>]` | list user-authored agents, or run one through the doorway |
| `use` | `use <slug>` | re-point the active-build cursor and resume that build |
| `finish` | `finish [--body <<'BODY'…] [--build <slug>]` | append checkpoints to the report, make the final commit, close the session |
| `init` | `init [--uninstall] [--force]` | link plumbbob into Claude Code as the skills-dir plugin |
| `doctor` | `doctor [--migrate]` | diagnose the plugin link; migrate a legacy flat sidecar |
| `recover` | `recover [--fix]` | reconcile the control plane: stale markers, a cursor pointing nowhere, spike leftovers |
| `turn` | `turn` | `UserPromptSubmit` hook machinery; not a user verb |
| `relay` | `relay` | `Stop` hook machinery; not a user verb |
| `acp` | `acp [--agent <command>]` | serve plumbbob to an editor over ACP, with the build's cards as buttons; run by the editor |
| `help` | `help [<verb>]` \| `--help` \| `-h` | print the verb table, or one verb's flags |
| `version` | `version` \| `--version` \| `-v` | print the CLI version |

`status`, `build`, `handoff`, `revert`, `abandon`, `spike`, `finish`, and `agent` accept `--build <slug>`
to target a specific build; without it, the verb resolves the active build from the cursor
([**D28 (state-cursor)**](decisions.md#d28), see [the layout](#the-plumbbob-sidecar)). The other verbs act on
the cursor's build only.

Every verb answers `--help` (or `-h`) with its own synopsis, arguments, and flags:
`plumbbob checkpoint --help`, or equivalently `plumbbob help checkpoint`. The flags a verb
declares are the only ones it accepts: an unrecognized flag is a refusal (exit 1), never a
silently ignored token, so a typo cannot fall through into a commit. `turn`, `relay`, and `park`
are the three exceptions to the refusal: `turn` and `relay` are hooks that must never wedge a
prompt or a turn's end, and `park`'s argument is free text.

Where a line sits picks its shape ([the turn anatomy](presentation.md);
[**D84 (one-liner-register)**](decisions.md#d84)). A transition
prints its whole ending to stdout as one block: the lead line wearing a bold label, its
bracket carrying the sha and a `details:` link
(`**Checkpoint**: Step 2 complete (b4c5d6e7f, details: [build-log.md:52](…))`,
[**D107 (short-linked-paths)**](decisions.md#d107)), then the advisories as bare capitalized
sentences with their `→` remedies, then the state table, headed by the Verdict where one is
measured and closing on the Next Up row ([**D111 (state-table)**](decisions.md#d111)), one
blank line between each. A refusal is not an ending, so it goes to stderr keeping the
`plumbbob:` prefix, which names the speaker where checkride's output and git's share one
result. One formatter in `src/lib/notice.ts` renders all three heads and the order they
stack in.

## Session verbs

### setup

```text
plumbbob setup
```

Readies a repo that has never used plumbbob for its first build, and adds only what is
missing ([**D126 (setup-before-start)**](decisions.md#d126)): the `.plumbbob/` folder,
a tracked `settings.json` seeded as `{}`, and one `info/exclude` line per control file
(`STATE`, `TURN`, `PROMPT`, `RELAY`, the in-flight markers inside each build, and `.check/`),
skipping any line already there. It opens no session and records no baseline; `start` does
both. A folder or settings file already present is left as it is, a clone that keeps the
sidecar local (the blanket `.plumbbob/` line) keeps it so, and a second run prints
`**Setup**: already in place, nothing added`. Advisories name what it cannot fix: a repo with
no commits yet, a control file git still sees (tracked already, or re-included by a pattern),
or a repo whose own ignore rules cover `.plumbbob/` whole. Refuses (exit 1) outside a git
repo, and over a legacy flat sidecar, which `doctor --migrate` moves first. Also available
in-session as `/plumbbob:setup`.

### start

```text
plumbbob start "<title>" [--slug <name>] [--local] [--allow-dirty]
```

Scaffolds the sidecar, records the baseline `HEAD`, and opens the session. By default it
plants a tracked build folder at `.plumbbob/builds/<slug>/` (the slug derived from the title
as `YYYY-MM-DD-<title-slug>`, date-prefixed so `builds/` lists chronologically; `--slug`
overrides it verbatim, no prefix) holding `intent.md`, `build-log.md`, and `checkpoints`
(`baseline <sha>`); it writes the tracked `settings.json` (seeded empty as `{}`, which is
exactly "all defaults", since absent `check` already means checkride is the gate and absent
`auto` already means false ([**D24 (configurable-check)**](decisions.md#d24)/[**D32 (checkride-gate)**](decisions.md#d32)); the file is
yours once it exists, so a re-start never touches it) and the untracked
`STATE` sentinel (whose content is the active-build cursor, pointed at the new build, [**D28 (state-cursor)**](decisions.md#d28)) and appends the
control-plane patterns to the repo's `info/exclude`, skipping any already there; it removes
nothing, so narrowing a legacy blanket `.plumbbob/` line is `doctor --migrate`'s job
([**D17 (two-planes)**](decisions.md#d17)/[**D26 (build-folders)**](decisions.md#d26)). `--local` opts out into
the old fully untracked flat layout: everything under `.plumbbob/` excluded ([**D26 (build-folders)**](decisions.md#d26)).
Typed on a session already open, `--local` needs no title and keeps that build untracked
instead: it writes the same blanket `.plumbbob/` exclude, so the plan and finish commits land
record-only, and refuses (exit 1) once the plan has landed, since the folder is in a commit by
then ([**D117 (publish-on-the-card)**](decisions.md#d117)). This is the plan card's
`keep it local` move.
Refuses (exit 1) on an empty title, a slug that collides with an existing build, a non-git
directory, a repo with no commits, an already-active session (`--local` aside), or a dirty tree;
`--allow-dirty` overrides the dirty-tree refusal and records the current `HEAD` as the
baseline ([**D22 (clean-baseline)**](decisions.md#d22)). An untracked `settings.json`, the
scaffold `setup` leaves, does not count as dirty: it is the file `start` would write next, and
the first step commit carries it ([**D126 (setup-before-start)**](decisions.md#d126)).

### status

```text
plumbbob status [--build <slug>] [--typed <build|run>] [--invoked "<args>"] [--run "<args>"] [--questions] [--json]
```

Prints the orientation dashboard (title, the derived phase, the step list with the next
step's proof and seam, and its `like:` row when the step names a file to copy the pattern
from ([**D156 (like-is-advice)**](decisions.md#d156)), the last checkpoint, the build order when it departs from the
numbering, and the parked / open-question counts, where `parked 2 of 7 open` is the open
items against everything ever parked), then a
single suggested next move ([**D8 (status-dashboard)**](decisions.md#d8) / [**D15 (one-next-move)**](decisions.md#d15)). Read-only; prints `NO ACTIVE SESSION` and
exits 0 when there is no session.

When the `grain` setting is `fine` or `coarse` ([**D165 (grain)**](decisions.md#d165)), one
line follows the dashboard after a blank line, ahead of any `harness bindings:` block, saying
what a step takes under that grain:

```text
grain  fine: a step's seam names 3 paths at most
```

Under `coarse` it reads `grain  coarse: a step's proof opens on a command`. The line also
prints beneath `NO ACTIVE SESSION`, and beneath the list of builds `status` prints when none
is active, since `/plumbbob:plan` reads this output before it opens a session. With the grain
at `default`, or no key at all, nothing prints, and `--questions` and `--json` never carry it.

When the `orchestration` setting is `host`
([**D167 (host-orchestration)**](decisions.md#d167)), a second line joins that block, beneath
the grain's or alone:

```text
orchestration  host: a step may be built by sub-agents, inside its seam
```

It prints in the same places and under the same flags as the grain line. The plan skill reads
it to write a wide step's split, and the build skill to hand that split out.

When agents are bound, a `harness bindings:` block follows the dashboard: a `settings ·` row
for each slot the settings ladder's `agents` key names, then the build's `harness.json`, its
`defaults ·` rows and a `step N ·` row per step. The settings rows print with or without a
`harness.json`, so a repo that binds its agents in settings alone still shows the block. A
bound agent that does not resolve draws a `⚠` line beneath
([**D48 (doctor-validates-agents)**](decisions.md#d48)).

`--questions` prints the plan's open questions in place of the dashboard, as the one table
the plan card carries ([**D118 (questions-table)**](decisions.md#d118)): a row per open
question: its handle in bold, then the question linked to its opener in `intent.md`, why it
matters, and the lean, each the first sentence of its line, the question cut again at twelve
words ([**D124 (brief-questions)**](decisions.md#d124)). The table holds the questions
that wait on the human; one deferred to the work rides a second table beneath it, under a
`**Deferred**:` lead, with what will settle it in place of the lean, and that table stands
alone when every open question is deferred ([**D120 (deferred-questions)**](decisions.md#d120)). With none open
it prints `plumbbob: no open questions in this plan`.

`--json` prints the state as one JSON object on one line, in place of the dashboard
([**D127 (state-as-data)**](decisions.md#d127)). It is the form a surface with controls of
its own reads: `/plumbbob:next` shows its moves as choices, and `build` and `run` mirror
its tasks on the host's task list.

```json
{ "schema": "plumbbob.status/1",
  "state": "boundary",
  "moves": [
    { "id": "run", "label": "Run range 2 of 2", "description": "Type `/plumbbob:run`: it builds steps 2-3, then stops for your review.",
      "command": "/plumbbob:run", "typed": true, "primary": true },
    { "id": "build", "label": "Build step 2 only", "description": "Builds step 2 and stops at its pause card; nothing lands until you approve.",
      "command": "/plumbbob:build 2", "typed": false, "primary": false } ],
  "tasks": [
    { "step": 2, "subject": "Step 2 (1 of 2): feat(login): add the limiter", "status": "pending" },
    { "step": 3, "subject": "Step 3 (2 of 2): feat(login): wire it into POST /login", "status": "pending" } ],
  "questions": [
    { "id": "Q1", "question": "Cache the parse?", "why": "It changes the seam.", "lean": "No, parse each time.", "deferred": null } ],
  "card": null }
```

`state` is one of `boundary`, `in-flight`, `paused`, `stop-waiting`, `spike`, `done`,
`no-build`, and `no-session`. `moves` lists every move open from that state, the likeliest
first, and the first is the one the dashboard's `next →` names; at a pause it is the
approval the card asks for, when the card offers one. A pause whose measured check is not
green (or was never run) or whose proof is red offers no approval and no run, as the pause
card's own Your Call offers none, so its moves open on the card again and a fresh check. A move whose `typed` is true is made by the person's own
prompt or keystroke (it lands a step, records a review, starts a run, closes the build,
discards work, or calls a card back; or it is a terminal command, such as
`plumbbob use`), and its `command` is what to type. No surface inside the model's
reach makes one, `/plumbbob:next` and the host's question tool included: each shows the
command. The one surface outside that reach is `plumbbob acp`, whose buttons send the
same text as the person's prompt when they press it, and only for a card's approval or
the card again; the run and the finish stay text to type there too
([**D172 (click-is-a-turn)**](decisions.md#d172)). `tasks` holds the steps of the range in play in
build order, `pending`, `in_flight`, or `done`: the range `--run` names, else the one
holding the step in flight or the next undone step, else the whole plan. `questions` holds
every open question, a deferred one with what settles it in `deferred`.

`card` is the card waiting on the person, or null when none waits: a step at its pause, a
stop card waiting for its reply, or a plan card whose reply leads the moves (its approval,
or the card again over a changed plan). It is a field added within `plumbbob.status/1`, so a
reader that knows the earlier shape reads on unchanged, though since the same change the
approval at a pause is in `moves` only when the gate let the step land:

```json
"card": { "kind": "pause", "step": 2, "range": null, "hash": "3f9c0a1e5b7d2c48",
  "text": "**Step 2** - feat(login): add the limiter\n\n**Verdict**: ● clean\n\n**Summary**: …" }
```

`kind` is `pause`, `stop` or `plan`; `step` names the step at a pause and `range` the range
at a stop, each null on the other cards. `text` is what the person approves, as markdown:
at a pause the step, its Verdict, the Summary lead and the Readout; at a stop the range, its
Verdict, the Summary lead, the Readout and the lean table the reply records; at the plan card
the plan's title, its steps in build order and the open questions. Your Call and the state
table stay off it, since a surface that reads it draws the moves as its own controls, and so
does the Readout's `spent` row, whose clock moves while the card waits. `hash` names the card:
it is taken over the text and what the text is read from (the plan, the detail file, at a
pause the working tree's patch and the bytes of each changed file, at a stop the commit under
it), so a card whose plan, review or diff changed after it showed reads as another card. A surface that acts on a card holds the hash it showed and refuses to
act once the hash on the table differs, as `plumbbob acp` does. Reading it writes nothing: no
`PAUSE` or `STOP` stamp, no `RELAY` record, and the detail file left as it lies.

When the plan carries `## Build ranges` ([**D92 (build-ranges)**](decisions.md#d92)), the
ranges are listed beneath the steps, in the step list's own grammar, each row the command
the plan wrote, and the next move names the run for the range holding the next step, with
the steps it will land beside it ([**D98 (card-names-the-run)**](decisions.md#d98)):

```text
  ranges  1 of 2 done
  ✓ 1  /plumbbob:build 1 · opus
  ▸ 2  /plumbbob:build 2-4 · sonnet   ← next
        stop: try six logins yourself, then `/plumbbob:finish`

last checkpoint  step 3 · cbc9d9c
parked 0 · open questions 0

next → run range 2 of 2 — `/plumbbob:run` (step 4)
```

`✓` marks a range whose every step is done and `▸` the one holding the next undone step;
each undone range carries its stop on the line beneath it. A range the plan has outgrown gets
a `⚠` row beneath it (`⚠ needs a re-cut: step 9 is not in the plan`), and a step no range
names, or an item that does not parse, gets one at the block's end; a flagged range takes the
next move back to the step's own. While a stop card waits for its reply, the landed range
whose card it is reads `← stop card waiting` with its stop beneath it, and the next move names
the card ahead of any run or request:
``reply to range 1 of 2's stop card (`/plumbbob:run` records it, then runs range 2 of 2)``, or
`/plumbbob:finish` on the plan's last range, or ``(`show the stop` brings it back)`` when the
next run would refuse. A plan without the section, or with only the template's placeholder
under it, renders no block at all.

`--typed build` and `--typed run` are what the build and run skills inject. Each reads what
the person typed after the command this turn from `.plumbbob/INVOKED`, which the turn hook
writes from the prompt itself, and then behaves as `--invoked` or `--run` given that text.
The text reaches the CLI from a file and never through a shell line, where a backtick, a
quote or a dollar sign in it would stop the command before it ran. A record from an earlier
turn, or none (a host with no turn hook), reads as no explicit ask.

`--invoked "<args>"` takes the raw text of a skill invocation, given outright. An explicit
step number in that text repoints
the dashboard's marker, detail rows, and next move at the requested step, noting
anything it skips or collides with; the injected state then never argues with a typed
`/plumbbob:build 22`. Text with no step number (flags only) changes nothing.

`--run "<args>"` takes the raw text of a `/plumbbob:run` invocation the same way and
prints the run it names above the dashboard: a three-line header naming the range, what is
left of it, where the run ends, its stop, and the grant the turn hook minted
([**D98 (card-names-the-run)**](decisions.md#d98)), with the run's first step marked
`← requested` beneath:

```text
run  range 2 of 2 · steps 2-3 · ends at step 3's boundary
     stop: try six logins yourself, then `/plumbbob:finish`
     grant: steps 2-3
```

A bare range's header ends at the step's pause instead
(`grant: none, as a bare range builds to its pause`), a grant the hook never minted or
minted for another set reads `grant: none` or `unlike the run`, and a fourth line,
`waiting: range 1 of 2's stop card, recorded before the run`, names a stop card still
waiting for its reply: a STOP stamp, a detail file whose header names its range, and that
range still landed. A run that names nothing it can walk prints no header, and the next
move carries the refusal with the move that unblocks it
([**D97 (run-refuses)**](decisions.md#d97)):

```text
next → cut the ranges — `/plumbbob:refine ranges` (the plan declares none; `/plumbbob:build` builds step 1 alone)
```

### build

```text
plumbbob build [<n>] [--build <slug>]
```

Reads step `n`'s seam from `intent.md` and writes `SEAM` (the path list) and `STEP` (the
number); the `STEP` file is what makes the dashboard read `BUILD`. The seam is
orientation, not a lock. With no `n`, it enters the next undone step in build order (the
`## Build order` line when the plan has one, else the numbering;
[**D86 (build-order)**](decisions.md#d86)), and an explicit `n` says how many undone steps
it skips ahead of in that order. When this step is the last one the turn's `GRANT` reaches (a
typed range's top, which is the last undone step it names in build order; the last it reaches
when the plan ends first or the next step in build order is one it does not name; or the
plan's last undone step under `--auto`), it adds one line saying so, such as
`step 3 is the top of the range you granted` with the remedy beneath it, because that
step lands like the rest and the turn ends on its checkpoint
([**D85 (range-top-lands)**](decisions.md#d85)).
Refuses (exit 1)
with no session, no undone step left (`no undone step to build`, with `/plumbbob:step` or
`/plumbbob:finish` as the remedy), a non-numeric or `< 1` step, a range such as `1-3` or `20,5-9` (a
`/plumbbob:build` feature, so the remedy names the step it starts at: its first undone step in
build order; [**D91 (step-list-grants)**](decisions.md#d91)), or a seam it cannot parse (seams
are exact paths or `dir/` grants, never globs; [**D23 (no-glob-seams)**](decisions.md#d23)).
On entry it also asks the `atis` on PATH what the step's seam reaches, when the build's
`reach.json` holds no answer for the step or holds one asked for other paths, and stores the
answer there; with a current answer, or no atis, it runs nothing and prints nothing
([**D155 (reach-is-computed)**](decisions.md#d155); [the reach](reach.md)).
Entry settles the plan mark too, the copy of `intent.md` in `builds/<slug>/MARK` that
stands for the plan as last approved ([**D162 (plan-edit-shown)**](decisions.md#d162)). The
prompt you type is what accepts a changed plan: the turn hook takes the mark again at each
one, so a refine, a new step, or your own editor's change is the plan by the time you speak.
A plan that differs from the mark at entry was therefore edited after you last typed, with
nobody there: the mark keeps its copy, and the edit is carried into this step and shown at
its pause. On a host with no turn hook there is no prompt to measure from, and the entry
takes the plan as it stands. A build with no mark gains one here. None of it prints
anything, and no edit is refused.
It also refuses, writing nothing, while a stop card waits for its reply
([**D103 (stop-latched)**](decisions.md#d103)), since the step's pause would write over the
range's review in `.plumbbob/detail.md`; the remedy names the reply that records the card:

```text
plumbbob: no step entered (range 1 of 2's stop card is waiting for its reply)
  → reply to the card; looks good records it, and /plumbbob:run records it, then runs range 2 of 2
```

### handoff

```text
plumbbob handoff [<n>] [--full] [--plan] [--driver] [--stop] [--harvest] [--build <slug>]
```

Prints the whole CLI-rendered **ending of a turn** ([the turn anatomy](presentation.md);
[**D80 (cli-renders-model-relays)**](decisions.md#d80)) as one contiguous block, closed by a trailing blank line so nothing that follows can clobber
it. It writes three things and changes nothing else: at a pause it leaves `.plumbbob/detail.md`
with a blank line around each heading, it stamps which card has shown in
`builds/<slug>/PAUSE` (or `STOP`, for a stop card), and every render records itself in
`.plumbbob/RELAY` for [`relay`](#relay) to check at the turn's end. Every part outside the
readout fence is a bold label, a colon, and text that wraps, except the state the turn ends
in, which rides one two-column table ([**D111 (state-table)**](decisions.md#d111)).

At a build pause it renders the turn entire, in this order:

- `**Summary**:` the lead the model wrote as `.plumbbob/detail.md`'s `## Summary`
  section. The `## <n>` sections stay in the detail file, where `expand 2` opens `## 2`
  ([**D113 (short-card)**](decisions.md#d113)).
- `**Readout**:` the label alone, then the fence: the `check` row measured from
  `.check/summary.json`, `seam` and `diff` from the SEAM marker against the step's whole
  product (everything changed since HEAD, staged or not, plus each non-ignored new file),
  each changed file on a continuation line beneath `diff` (`- src/login.ts +40 -3`, seven
  named and the rest a count past eight), and `spent` from `stats.json` and the turn
  ledger, folded with the three judgment rows (`proof`, `decisions`, `constraints`) the
  model wrote into the detail file. Green rows collapse to a count, red rows name the one
  offender.
- a `diff` fence, when the change is 20 lines or fewer and a patch could be produced.
- `**Plan Edit**:` only when `intent.md` differs from the plan mark: the file as a link, the
  lines added and removed, then the change as a unified diff in its own `diff` fence. The
  Readout carries the same fact as a `plan` row,
  `plan         edited during the step: intent.md +3 -1`, between `seam` and `diff`, and the
  Verdict names it `plan edited` on the advisory rung; `looks good` stays offered, since the
  edit is your call. Past 40 lines the diff stops, the label line says how many lines it
  left out, and the `--full` command it names prints them all. A card that has shown
  comes back whole, unasked, when the plan was edited after it showed
  ([**D162 (plan-edit-shown)**](decisions.md#d162)).
- `**Your Call**:` the moves a human actually makes at a pause, each with its outcome. The
  `expand` move also names the way back to the card: `show the pause`. Inside a range that
  lands its steps, with steps still ahead of the one in flight, a `/plumbbob:run` row lands
  the step and runs the rest of the range to its stop
  ([**D95 (run-verb)**](decisions.md#d95)).
- the state table, its rows in this order, each only when it says something:
  - `Verdict`, the header: the ladder rung, computed worst-of over the readout's rows plus
    the step's accrued stats, naming its worst component in a trailing parenthetical
    ([**D82 (readout-ladder)**](decisions.md#d82)).
  - `Now`: the step in flight, bold, on the model its `- model:` line names, and its title,
    written the way Next Up writes the step to come (`**Step 2** on Sonnet - <title>`,
    [**D115 (card-weights)**](decisions.md#d115)). A step with no model line, or one the
    plan no longer holds, is named by its number alone
    ([**D88 (current-step-shown)**](decisions.md#d88)).
  - `Next Up`: the next undone step in build order, on its own model, and a bracket saying
    where to read it in full. The bracket's `details:` clause is a link whose text is the
    file's name and line, such as `[intent.md:28](.plumbbob/builds/<slug>/intent.md#L28)`
    ([**D107 (short-linked-paths)**](decisions.md#d107)). A model line still holding the
    template's `<...>` fill-in names no model.
  - the range line, Next Up's second line in a row with a blank label: the range holding
    that step, on the range's own model, and the run that lands what is left of it
    (`**Range 2** on Opus: /plumbbob:run (steps 2-3)`, when the plan declares build ranges,
    [**D98 (card-names-the-run)**](decisions.md#d98),
    [**D122 (next-range-under-next-up)**](decisions.md#d122)). At the pause on a range's
    last step it names the next range and when its run opens
    (`**Range 2** on Opus: /plumbbob:run once step 1 lands`), since a run typed there ends
    on the finishing range's stop, and a range the plan has outgrown reads
    `**Range 2** needs a re-cut (step 9 is not in the plan)`.
  - `Order`: the build order from that step on (`7, 8, 5`, only when `## Build order`
    departs from the numbering; five steps, then a count,
    [**D86 (build-order)**](decisions.md#d86)).
  - `Parked`: the park count, whenever anything has been parked, and the move that settles
    the parks while any is open (`**2** of 7 open: /plumbbob:harvest`, or
    `/plumbbob:harvest once this step lands` while a step is in flight).
  - `Questions`: the open questions the plan still carries, while one is, split by who acts:
    the ones that wait on the human bold, then the ones deferred to the work
    (`**1** to answer · 2 deferred`, or either half alone,
    [**D120 (deferred-questions)**](decisions.md#d120)).
- `**Recommendation**:` the model's own call, read from the detail file's
  `## Recommendation` section behind a CLI-prepended label. A plan card whose cold read
  predates the last plan change prints `none current` there instead
  ([the recommendation](presentation.md#the-recommendation)).
- `[more details](.plumbbob/detail.md)`: the card's last line and its one link to the
  detail file, when the file holds something.

The tiers below it are derived, not passed. A landed step with none in flight yields the
orientation-tier ending (the state table headed by the Verdict, with the Stop row when the
landing finished a range: no Your Call, no recommendation), and a fresh session with
nothing measured yields the table's pointer alone. An explicit `<n>` overrides which step
it reports on; otherwise it uses the in-flight step, else the last checkpointed one. With
nothing in flight, an explicit `<n>` naming a step that has not landed renders that step's
pause, which is how `/plumbbob:verify` reaches the pause for a diff built outside
`/plumbbob:build`.

A card shows once ([**D110 (reply-after-the-card)**](decisions.md#d110)). The stamp in
`PAUSE` records which card has shown, the step whose pause showed (`2`) or, after a
checkpoint, the step whose boundary did (`landed 2`, or `landed 2 answered` when that
landing answered step 2's own pause card), and nothing about what the card said.
A later render of the same pause prints one line, the driver pointer back at the step,
whatever changed since (a rewritten detail file, an edit, a gate run that moved the check
row):

```text
**Next Up**: Back to **Step 2** on Sonnet - feat(login): wire the limiter into POST /login
```

A later render of a boundary already shown prints its forward pointer alone, the labeled
Next Up line. `--full` prints the card, or the boundary, whatever the stamp says. `revert`
and `abandon` clear the stamp, so the next pause renders whole. A stamp that cannot be
written costs one more full card on a later turn, never this turn's output or exit code.
`--driver` is never stamped. `--plan` prints its card every time, and while the plan waits
for its approval it stamps `plan <plan hash> <detail hash> <hash of the plan the detail was
first shown under>`, which tells a reply to the card from a reply to a plan edited since and
dates the cold read beside it.

Three endings no session state can tell apart from those take a flag, so every tier's
ending is emitted here rather than faked in a skill's prose: `--plan` renders the
plan-pause ending (a leading `---` rule, since the model's framed plan precedes it, then a
your-call block carrying the plan moves, the state table headed by Next Up, the
recommendation, and the `more details` link; nothing is measured yet, so no Verdict; when
`intent.md` has changed since the card first showed the detail file and the file has not,
the recommendation reads `none current. The cold read predates the last plan change.`),
`--driver` renders a driver turn's pointer alone, which aims back at the step still open
instead of forward at the next one, and `--harvest` renders a boundary harvest's lean
table and the moves that settle it, from a `# Detail · Harvest` detail file
([**D112 (lean-table)**](decisions.md#d112)). Owning every ending here rather than as prose
in the skills keeps them from drifting out of sync with `status`, which renders the same
next-step detail. `--stop` renders the stop card that closes a run's range
([the stop card](presentation.md#the-stop-card)), for the range the last landing completed and
from that range's detail file, once per stop under a `STOP` stamp of its own, with
`--stop --full` to bring it back. After a landing that answered its own pause card
(`landed <n> answered`), it prints the card short: the Harvested part, Your Call, the state
table, and the link, since that step's Summary, Readout, and recommendation just showed
([**D119 (short-stop-after-a-halt)**](decisions.md#d119)). In the turn the card printed in, a second
`--stop` prints it again in the same form, the retry the relay check asks for; the reminder
is a later turn's. Refuses (exit 1) with no session, with two of `--plan`,
`--driver`, `--stop`, and `--harvest` together, with `--stop` while a step is in flight,
when no range that lands its steps just landed, or when the detail file is another
range's, and with `--harvest` when the detail file is not a harvest's or no park is open.

Every transition verb prints its own ending through this same code, so `checkpoint`,
`park`, `defer`, `harvest`, `order`, `revert`, `abandon`, `spike`, `use`, and `finish` each emit the
state table (the Verdict where one is measured, and the pointer) or a driver's one pointer
line for themselves, and a skill relays one command's output rather
than two. `handoff` stays the way to render an ending where no verb ran: a build pause, a
re-read of the boundary, the plan pause, or a driver turn a skill drove some other way.

### check

```text
plumbbob check [--bail] [--changed] [--all] [--only a,b] [--skip a,b] [--include a,b]
```

Runs the heavy gate with **no** state change ([**D16 (check-plus-self-review)**](decisions.md#d16) / [**D24 (configurable-check)**](decisions.md#d24) / [**D32 (checkride-gate)**](decisions.md#d32)). The gate is
[checkride](https://www.npmjs.com/package/checkride), run in-process: each slot (checkride's own set (`types`, `lint`, `struct`, `dead`, `test`, `docs`, `links`, …) plus
any custom check the config declares) resolves to the tool the repo already configures,
raw output lands in `.check/`, and a red run names the failing slots with
their `.check/<slot>` pointers. A `check` key in the settings ladder
(`settings.local.json` → `settings.json`, [**D27 (settings-ladder)**](decisions.md#d27)) overrides checkride with a shell
command, spawned with `shell: true` in the repo root; that is how non-checkride repos gate.

Ahead of either path, the active build's `plan.json`, if it has one, is held to its `intent.md`.
A file that differs from a fresh derivation prints
``plumbbob: plan.json is behind intent.md; run `plumbbob export` to bring it current.``,
and a plan that now fails a rule or a check prints its findings and the same export; either
way the gate does not run, the run exits 1, and `.check/summary.json` records one failing
`plan` check, so a pause's check row reads `red: plan failing`. `checkpoint`'s tick,
`order` and `defer` re-export on their own, so only an edit made some other way trips it
([**D146 (cli-keeps-current)**](decisions.md#d146)). A build never exported checks exactly as
before; the whole story is in [the plan as data](plan-export.md#keeping-planjson-current).

The flags narrow a checkride run for the iteration loop (`--bail --only types,lint`);
they map straight onto checkride's own flags and are warned-and-ignored on the override
path. `checkpoint`'s gate takes no flags: the commit gate is always the full run.

That full run is the only gate plumbbob has. A repo may *also* install checkride's own
Stop hook, which gates the code at the end of every file-touching turn under whatever
narrowed profile its `gate` key names: a separate gate on a separate plane, and one that
never stands in for this one ([**D75 (two-gates)**](decisions.md#d75)). This repo ran
both until 0.11.0 and now runs the full gate alone; [`../CONTRIBUTING.md`](../CONTRIBUTING.md)
says why.

Exits with the check's code: **0** green, **1** red (including a run where every slot
skipped, which refuses rather than passing vacuously), and **2** when the gate itself
broke (for example a malformed `checkride.config.json`). Refuses (exit 1) with no session.

### checkpoint

```text
plumbbob checkpoint [<n>] [-m <msg>] [--body <<'BODY' … BODY]
plumbbob checkpoint --plan  [--body …]
```

The executor-agnostic commit tick ([**D3 (author-blind-executor)**](decisions.md#d3)). Resolves the step (explicit `<n>`, else the
in-flight `STEP`, else the first undone step in build order), then gates on a green check.
Behind the green gate it runs the step's proof command, when the `- proof:` line opens on
one in backticks, through `sh` at the repo root, and writes the run to `.check/proof.json`
and its output to `.check/proof.txt`. A command that exits non-zero prints
`checkpoint refused (the proof is red, ...)`, exits 1, and records nothing: no commit, no
ledger line, no flipped box ([**D154 (red-proof-holds)**](decisions.md#d154)). A proof that
opens on words runs nothing, and a step with two `proof:` lines or an empty one is refused
before anything runs ([**D153 (proof-replaces-done-when)**](decisions.md#d153)). Then it
commits any pending work (or records the existing `HEAD` if the tree is already clean) with a
CLI-owned Conventional subject `<type>(<scope>): <description>` (scope from the build slug, type
from the step title; author prefix honored, else `feat`), appends `step <n> <sha>` to `checkpoints`,
flips the step to `[x]`, takes the plan mark again after that tick (the tick is the CLI's
own write, never an edit), and clears `SEAM`/`STEP`, dropping the dashboard back to the
`DESIGN` boundary, and stamps `PAUSE` with the boundary it prints (`landed <n>`, with
`answered` after it when the step's own pause card had shown), so a later `handoff` there
ends on its pointer. It also appends the step's entry to the
build-log's `## Log`: the dated line, and beneath it the pause as the human approved it
(the Summary and the highlights the card leaves in the detail file, the Readout, the
Verdict as a line, the recommendation, and the full story behind each highlight), read
from `.plumbbob/detail.md`, which it then truncates ([**D81 (detail-file)**](decisions.md#d81)),
each relative link in it re-aimed from `.plumbbob/` at the build folder the log lives in
([**D116 (links-re-rooted)**](decisions.md#d116));
the lead line's bracket carries a `details:` pointer at that entry. A detail file whose
header names a different step is a leftover from a step that already landed, so it is
cleared without being recorded. `-m <msg>` overrides
the subject. The commit **body** leads with a
`plumbbob step N` marker, then a `--body` heredoc on stdin (skill-composed,
proportional); without it a deterministic fallback carries proof + seam + diffstat
([**D68 (conventional-subjects)**](decisions.md#d68)/[**D35 (fallback-body)**](decisions.md#d35)). `--plan` instead commits *only* the build's artifact folder as
`chore(<scope>): plan` and records a `plan <sha>` line, giving the plan its own commit so
the first step's diff doesn't absorb the scaffold ([**D36 (plan-commit)**](decisions.md#d36));
it records the plan pause's cold read the same way, beneath a `plan committed` line in
the Log, or the card's `none current` line in its place when the plan changed after the
read was shown. Just before it stages the folder, `--plan` asks the `atis` on PATH what each undone
step's seam reaches and writes the answers to the build's `reach.json`, so they ride the plan
commit; with no atis, or no usable answer, it writes nothing and its output is unchanged
([**D155 (reach-is-computed)**](decisions.md#d155)). Either form closes on its
whole ending, `handoff`-rendered and printed here: the lead line, any advisory, and the
state table, headed by the Verdict the step just earned (the plan commit measures nothing,
so Next Up heads its table), with the Stop row when the step completes a range, then Next
Up and the rows beneath it. The Stop row renders on the one boundary where a range's last
undone step lands, however it landed, and never for a bare range, whose stop is its own
pause ([**D93 (range-on-the-card)**](decisions.md#d93)):

```text
| Stop | **Range 2** landed - try six logins yourself, then `/plumbbob:finish` (details: [intent.md:42](.plumbbob/builds/rate-limit/intent.md#L42)) |
```

When the range was landed by a run (the `RUN` mark names it), that boundary is not the
turn's end: its `RELAY` record owes the stop card, and the run ends on
`plumbbob handoff --stop` instead ([**D103 (stop-latched)**](decisions.md#d103)). A range
landed by a typed `/plumbbob:build`, by `--auto`, or by hand keeps the boundary as its
ending.

Staged paths outside the step's seam are an advisory, never a gate, and the stray they name
puts a `seam strayed` rung under that Verdict, the same rung the pause's measured seam row
gave it. A step with a stored reach is held to its seam and its reach together: only a staged
path outside both is named (`Staged paths reach outside Step 3's seam and its reach`), and a
path in the reach raises nothing. Refuses (exit 1) with no session, no resolvable step, a `--body` asked to read a
socket (the `--body <<'BODY'` heredoc is the remedy), the approval latch (`no human turn since
this step began`: the pause, which the human's next turn ends;
[**D64 (approval-latch)**](decisions.md#d64)), a red check, a red proof, or a gate that broke (checkride's
exit 2, reported as `the check gate itself broke`). `--plan` runs the same latch keyed on the
`TICK` that `start` stamped, so the plan pause is a real pause too, and the first plan
commit takes the plan mark: the plan you just approved is the plan a later edit is measured
against. A plan committed again, beside a step in flight, or by a turn that carries a
grant leaves the mark where it is, so committing an edited plan never makes it the
approved one.

One more refusal covers an edited plan ([**D162 (plan-edit-shown)**](decisions.md#d162)).
When `intent.md` differs from the plan mark and is not the plan that stood when you last
typed, `checkpoint` refuses before the gate runs and records nothing. No grant opens it
(`--auto`, a typed range, a run), and neither does a step with no entry stamp, one built by
hand or abandoned first. A terminal, and a host with no turn hook, are never refused:

```text
plumbbob: checkpoint refused — intent.md was edited during step 4 (+3 -1), and the human has
not typed since it changed. An approval, or a grant they typed, covers the plan as it stood
when they typed it, not a changed one. This is the pause, and the call is theirs: write the
detail file, run `plumbbob handoff` (it prints the card with the `plan` row and the diff)
and relay it whole, then end the turn. Their approval on their next turn is what lets this
land — re-run `checkpoint` then and stop at the boundary.
```

The refusal is the pause, as the latch's own is. Once you have replied, the step lands as
any approved step does: its Log entry keeps the `plan` row, its dated line gains
`1 plan edit`, the ending prints `Step 4 edited the plan ⚠ (intent.md +3 -1)` among its
advisories, and the Verdict wears `plan edited`, at this boundary and on the stop card of
the range the step belongs to. A step with no grant needs no such refusal: the latch already
waits for your turn, and the pause already showed the row. A step landed by hand, with no
`build` entry, has its mark settled at the checkpoint by the entry's rule.

### revert

```text
plumbbob revert [--to <n>] [--build <slug>]
```

`git reset --hard` to a recorded checkpoint SHA: the last step by default, `--to <n>` for a
specific step, or the baseline as the fallback. The build folder is now *tracked* ([**D26 (build-folders)**](decisions.md#d26)),
so before the reset `revert` snapshots `builds/<slug>/` to a temp dir and restores it after:
park lines and intent edits survive even when reverting to a baseline that predates the folder
([**C4 (never-destroy)**](decisions.md#c4)). Untracked files **inside the seam** are removed, files outside it are left alone.
Clears `SEAM`/`STEP` and the step's `handoff.json`, since what an agent said or showed of
the work went with it, dropping back to the `DESIGN` boundary. Refuses (exit 1) with no session,
an invalid `--to`, or a step with no recorded checkpoint.

### abandon

```text
plumbbob abandon [--build <slug>]
```

The third exit from an in-flight step. `checkpoint` lands it and `revert` destroys the work;
`abandon` drops the attempt and keeps the working-tree diff exactly where it is. It clears the
in-flight control markers (`STEP`, `SEAM`, `TICK`, and the step-scoped `handoff.json`), appends
an abandon line to the build-log's `## Log`, and records the drop in `stats.json`. It touches
neither the working tree nor git nor the intent checkbox: the step keeps its `[ ]` and its place
in the plan, re-buildable later, with its diff still in the tree for you to keep, rework, or
commit by hand ([**D79 (abandon-keeps-work)**](decisions.md#d79)). A step exit is a boundary crossing, so `abandon` honors the same approval latch
as `checkpoint`: it refuses when no human turn has intervened since the step began, so an abandon
can never slip a same-turn checkpoint past the pause. Refuses (exit 1) with no session, or with no
step in flight.

### park

```text
plumbbob park "<text>"
```

Appends `<text>` as a raw line under `## Park list` in `build-log.md` and prints
`**Parked**: <text>` ([**D7 (park-then-harvest)**](decisions.md#d7)). This is the dumb capture path: composing the tidy line,
tag at the tail, is the `/plumbbob:park` skill's job. Refuses (exit 1) with no session, empty text, or no
`## Park list` section.

A park that names an open question still to answer (`Q3`) gains an advisory beneath its lead,
`Q3 (latency-budget) still counts as a question to answer ⚠`, with
`plumbbob defer Q3 "<what settles it>"` beneath it: the park list never moves the card's
Questions count, so a question set aside by a park alone still reads as a call owed
([**D123 (defer-records)**](decisions.md#d123)).

### defer

```text
plumbbob defer <Qn> "<what settles it>"
```

Leaves an open question to the work. On the question's opener in `intent.md` it writes
`*deferred:* <date>, until <what settles it>` in place of the `*resolve by:*` tag, or of an
earlier deferral, or at the end of a line that has neither, and prints
`**Deferred**: Q3 (latency-budget) until step 4's latency numbers` and the pointer
([**D123 (defer-records)**](decisions.md#d123)). The question stays open, and every count
reads it apart from the ones to answer: the Questions row's `**1** to answer · 2 deferred`,
the dashboard's `open questions 1 to answer, 2 deferred`, and the plan card's `**Deferred**:`
line ([**D120 (deferred-questions)**](decisions.md#d120)). A leading "until" in the text is
dropped, since the marker writes its own, and a clause on several lines folds onto the
opener, the one line the parser reads. Deferring is the human's call; the plan, refine,
build, harvest, and park skills run the verb when the human sets a question aside. Refuses
(exit 1) with no session, no handle, no until-clause, a handle the open questions lack, or
a question already resolved.

### harvest

```text
plumbbob harvest
```

Records a harvest from `.plumbbob/detail.md` ([**D104 (harvest-records)**](decisions.md#d104)):
it reads the `## Harvest` proposals (`- P6 → tangent: <the reason>`, `P6` being the sixth
line ever parked; [**D105 (park-handles)**](decisions.md#d105)), with the `- title:` and
`- why:` lines the lean table shows indented beneath each
([**D112 (lean-table)**](decisions.md#d112)), flips each settled park in
`build-log.md`, and appends the dated Harvest lines. When the detail is a range's, the stop
card's wire, it also writes the range's review beneath a dated Log line
(`range 2 of 2's stop recorded`; [the stop's record](presentation.md#the-stops-record)). It
clears the detail file and the `STOP` stamp, commits nothing, and ends on its own lead,
then the state table headed by Next Up:

```text
**Stop**: **Range 2** recorded (1 tangent)
**Recorded**: 2 parked ideas (2 tangents)
```

The first is a stop's record, the second a harvest outside one. A stop's record is latched
([**D103 (stop-latched)**](decisions.md#d103)): it refuses in the turn the stop card
printed, a range no stop card showed, a range open again, and a range a step joined after
it landed. A detail file a reply rewrote since the card printed (a lean the human changed)
records as it now reads ([**D110 (reply-after-the-card)**](decisions.md#d110)). It also refuses a proposal naming a park the list lacks
(`P9 is not in the list; 3 parked`) or a class other than blocker, tangent, or pivot, and a
detail file that is no range's or harvest's. A confirmed tangent whose park or reason names
an open question still to answer gains the same advisory as a park
([**D123 (defer-records)**](decisions.md#d123)).

### order

```text
plumbbob order <steps>
plumbbob order --reset
```

Writes the build order: the one numeric line under `## Build order` in `intent.md`, the
undone steps in the sequence to build them ([**D86 (build-order)**](decisions.md#d86)). The
numbers given come first, in that sequence, and every other undone step follows in document
order, so the line is the whole remaining sequence and a cold reader needs nothing else. A
step keeps its number for life; the line is where the sequence lives once a refine has
appended a step that has to land before an existing one. `status`, a bare `build`,
`checkpoint`'s fallback, and `handoff`'s Next Up all read it, so the dashboard's `← next`,
the step a bare `/plumbbob:build` enters, and the card agree. Prints its ending,
`**Build order**: 7, 8, 5, 10, 6` and then the pointer (back at the step in flight, or
forward to the first step in the new sequence). `--reset` drops the line, and the plan reads
in document order again.

When the plan carries build ranges, the verb re-cuts them to follow the order it writes,
`--reset` included ([**D109 (ranges-follow-the-order)**](decisions.md#d109)). A step no range
names joins the range whose steps sit on both sides of it, else the one it builds ahead of,
else the one it builds after; a step the order moves out of its range is placed the same way,
and where two ranges tangle, the fewest steps move between them. A landed range takes no
step, a bare range keeps its one, and every range keeps its longest stretch. Only the command
in each re-cut item changes, its steps in build order (`/plumbbob:build 10,4-6`), and the
ending gains a second lead, `**Build ranges**: range 2 of 3 re-cut (steps 10,4-6)`. A range
the order cannot settle (two re-cuts that move as few steps, a step no range may take, or
drift no sequence settles) stays as written and rides the ending as an advisory, with
`/plumbbob:refine ranges` beneath it.

`<steps>` is step numbers and spans (`2-4`), separated by spaces or commas, with or without a
space after a comma, so `plumbbob order 1, 6, 2-4, 7, 5`, `plumbbob order 1,6,2-4,7,5`, and
`plumbbob order 1 6 2-4 7 5` all write `1, 6, 2, 3, 4, 7, 5`: a span names its steps in place,
because the line is a sequence, and the line spells it out. A hand-written line holding a span
reads the same way. Refuses (exit 1) with no session, no numbers, a span that runs backward, a
number the plan lacks (a span past the plan names its first missing step), a repeat, or a step
already checkpointed. Composing a relative instruction ("7 and 8
before 5") into the full sequence is the `/plumbbob:order` skill's job.

### export

```text
plumbbob export [<slug>]
```

Writes a build's plan as data. It derives `runciter.plan/2`, the shape runciter's scheduler
reads, from `intent.md`, runs the contract's three plan rules and plumbbob's four plan checks
over it, and writes `.plumbbob/builds/<slug>/plan.json`, printing
`**Exported**: .plumbbob/builds/<slug>/plan.json (8 steps, runciter.plan/2)`. With no slug it
exports the active build; with one it exports that build folder, a finished one included
([**D145 (export-verb)**](decisions.md#d145)). On any failure it prints each finding on its
own line, then `plumbbob: export refused, 2 findings; plan.json not written.`, and exits 1
with the file untouched ([**D143 (refuse-the-write)**](decisions.md#d143)). The first export
opts a build in; one never exported has no `plan.json` and is untouched
([**D149 (opt-in-by-presence)**](decisions.md#d149)). The grammar, the field mapping, and the
words of every finding are in [the plan as data](plan-export.md). Refuses (exit 1) outside a
repo, with no build to name, or a folder with no `intent.md`.

### research

```text
plumbbob research --stamp [<dep>…] [--build <slug>]   # write or refresh the stamp
plumbbob research [--build <slug>]                    # print the stamp and what has moved
```

Stamps the build's `research.md`, the file the plan's research pass writes beside
`intent.md`. With `--stamp` it writes the file's first line: today's date, the short git
blob hash of each lockfile present at the repo root (`pnpm-lock.yaml`, `package-lock.json`,
`yarn.lock`, `go.sum`, `Cargo.lock`, `uv.lock`), and each named dependency with the version
in `node_modules`:

```text
Researched 2026-11-11 · pnpm-lock.yaml 3f9a1c2 · fascicle 0.18.0, checkride 0.20.0
```

It prints `**Researched**: .plumbbob/builds/<slug>/research.md (pnpm-lock.yaml 3f9a1c2,
fascicle 0.18.0)`. A dependency it cannot read is listed by name alone, and with no
dependency named it keeps the names the stamp already holds. An absent `research.md` is
created holding the stamp alone. An existing one has its first line replaced when that line
is a stamp; any other first line is yours, a sentence that happens to open on `Researched`
included, and the stamp goes above it. Nothing beneath is touched
([**C4 (never-destroy)**](decisions.md#c4)).

Without `--stamp` it prints the stamp, then either
`plumbbob: research is current, nothing stamped has moved` or what moved
(`plumbbob: research predates a lockfile change (fascicle 0.18.0 → 0.19.2)`), and exits 0.
Once a stamped lockfile's hash moves, `status` carries a
`research predates a lockfile change: …` row and `handoff --plan` a `Research` row in its
state table. When no stamped lockfile moved and a stamped dependency's installed version
did, the row reads `research predates a dependency change: …`. With no `research.md` or no
stamp, neither prints anything
([**D158 (research-is-dated)**](decisions.md#d158); [the research pass](research.md)).
Refuses (exit 1) outside a repo, with no session, with a `--build` slug that has no folder
under `.plumbbob/builds/` (a slug holding a path separator or `..` is never one), or with a
dependency name holding a space, a comma, or a middle dot.

### spike

```text
plumbbob spike "<slug>" [opt…] [--build <slug>]   # open
plumbbob spike report "<slug>"                    # scaffold a report, no worktrees
plumbbob spike done                               # close
```

Opens a throwaway experiment for a genuine fork ([**D18 (spike-lifecycle)**](decisions.md#d18)): a sibling git worktree and
`spike/<slug>-<opt>` branch per option (default options `a` and `b`), created **outside**
the repo root, drops the `SPIKE` marker, and scaffolds a report from
`templates/spike-report.md` at the next free `builds/<slug>/spike-NN-<name>.md`, the CLI
owning the numbering. `spike report <slug>` scaffolds that same report with no worktrees,
for a planned step titled `spike: …` where the increment is the experiment: it is allowed
with a step in flight and stamps the report's provenance `step <n>`, and the Findings and
Verdict recorded there are what close a spike step. `spike done` removes every spike
worktree and branch and clears the marker. Opening refuses (exit 1) with no session, a spike
already open, a step in flight, an empty slug, or a worktree path that already exists;
`report` refuses an empty slug; `done` refuses when no spike is open.

### agent

```text
plumbbob agent list
plumbbob agent run <name> [--step N] [--mode before|build|after] [--agent <path>] [--build <slug>]
plumbbob agent run        --mode before|build|after [--step N]
```

The doorway to **user-authored agents** ([**D39 (subprocess-envelope)**](decisions.md#d39); the full author contract is
[`agents.md`](agents.md)). An agent is any executable that speaks a versioned
JSON-stdin / JSON-stdout / prose-stderr envelope; these two subcommands list and run them,
with **no code path to advance the loop**: no checkpoint, no step flip, no chaining
([**C6 (no-advance-verb)**](decisions.md#c6), the identity invariant).

`agent list` prints every resolvable agent (name, origin tier (`project` / `personal` / `builtin`),
slots, and description), walking `.plumbbob/agents/<name>/` (tracked), then
`~/.plumbbob/agents/<name>/` (personal), then the `builtin-agents/` directory PlumbBob
ships ([**D159 (builtin-tier)**](decisions.md#d159)). The nearer tier shadows the farther:
a name in more than one lists once, from the first that holds it ([**D41 (agent-resolution)**](decisions.md#d41)). A malformed
`agent.json` lists as an `✗ … invalid:` line rather than hiding. Refuses (exit 1) outside a
git repository. Nothing ships in the built-in tier yet, so today it adds no line; one that
did would list like any other, with its tier:

```text
plumbbob agents:
  reviewer (project) [after] — Flags silent failures and untested branches.
  <name> (builtin) [after] — <its description>
```

`agent run` composes the step's `StepContext` from `intent.md` + settings, spawns the
manifest `command` via `sh -c` at the **repo root** with the agent's own directory in
`PLUMBBOB_AGENT_DIR` ([**D49 (posix-sh)**](decisions.md#d49)) and the context JSON on stdin, streams the child's stderr
live, and, on a clean run (exit 0 + a valid envelope), lands any `parked[]` through the
park verb ([**D44 (cli-side-effects)**](decisions.md#d44)), keeps the `evidence[]` entries that sit under the step's
evidence folder (below), appends the envelope to the step-scoped `builds/<slug>/handoff.json`
ledger (untracked, cleared at checkpoint, revert or abandon; [**D47 (handoff-ledger)**](decisions.md#d47)), prints the human summary on stderr, and
re-emits the machine envelope on **its own stdout** for the calling skill ([**D46 (stream-discipline)**](decisions.md#d46)).

Evidence ([**D157 (evidence-is-shown)**](decisions.md#d157)): the StepContext names the step's evidence folder in
`step.evidenceDir` (`.plumbbob/builds/<slug>/evidence/<n>`, from the repo root), and an
envelope may name files it saved there in `evidence[]`, each a `path` and a `caption`. An
entry outside that folder, without both strings, or whose path is a directory or does not
print on one line, is dropped with one stderr line and the run still exits 0:

```text
plumbbob: dropped evidence README.md (it must be a file under .plumbbob/builds/rate-limit/evidence/3/)
plumbbob: agent "walkthrough" reports done (after slot, the walk matched the proof)
plumbbob: agent "walkthrough" showed 2 pieces of evidence (listed at the pause)
```

Each entry kept gets one line in the build log's `## Log`, and rides the envelope into the
ledger and onto stdout, which carry the kept entries only, and no `evidence` key at all
when there are none. `plumbbob handoff` then lists them at the step's pause, under the Readout. The
folder is excluded from git, `agent run` writes the exclude patterns again before it
spawns the agent, and no verb clears the folder ([`agents.md`](agents.md#evidence-something-to-look-at)).

- **`--step N`** picks the step (else the in-flight `STEP`; without either it refuses).
- **A name** runs exactly that agent and **fails loud** on a miss or an undeclared
  `--mode` slot ([**D54 (bindings-degrade-soft)**](decisions.md#d54); you asked for it by name). **No name + `--mode <slot>`** runs the
  step's harness-**bound** agents for that slot ([**D42 (harness-bindings)**](decisions.md#d42)); a bound agent a teammate lacks
  **degrades to a warning** and is skipped ([**D54 (bindings-degrade-soft)**](decisions.md#d54)).
- **A binding written as a path** names an agent directory in place of a name
  ([**D160 (path-bindings)**](decisions.md#d160)): `./` from the repo root, `~/` from the
  home directory, or an absolute path as written. The run is labelled by the manifest's
  `name`, which is also its `agentConfig` key. A `./` path that is missing, broken, or
  leaves the repo (a `../` path, `..` segments, a symlink out) **fails loud**; a missing
  or broken `~/` or absolute path **degrades to a warning** like a missing name
  ([`agents.md`](agents.md#binding-by-path)).
- **`--mode`** names the slot; it must be one the manifest declares. A single-slot agent
  infers it; a multi-slot agent requires it.
- **`--agent <path>`** points at an explicit agent directory (top of the ladder); it still
  needs a name for the run label.
- **Ctrl-C** stops the agent and reports rather than orphaning it ([**D58 (sigint-forwarded)**](decisions.md#d58)); a positive
  `agentTimeout` (below) arms a timer that does the same ([**D51 (agent-timeout)**](decisions.md#d51)).
- **A stop** sends SIGTERM to the agent's whole process group, waits up to 5 seconds for it
  to empty, then sends SIGKILL, so what the agent started goes with it
  ([**D161 (graceful-agent-stop)**](decisions.md#d161)). The same stop sweeps whatever an
  agent left running when it exited. A timed-out run reads
  `agent "<name>" timed out after <n>s (stopped)` when the agent went on the SIGTERM, and
  `agent "<name>" timed out after <n>s (given 5s to stop, killed)` when it took the SIGKILL.
- **An interrupt ends the verb.** A SIGINT, SIGTERM or SIGHUP stops the agent that is
  running, and the agents bound after it in the slot are not started; the run names them
  (`interrupted, so not running <names>`) and exits 1.

Exits **0** on a clean run, **1** on a failed one: a non-zero child exit (reported
verbatim, the envelope of a failed child is *not* trusted), garbage on stdout (out of
contract), a timeout kill, an interrupt, an explicit-name miss, or an undeclared-slot
refusal. A batch of bound agents returns non-zero if any that actually ran failed, or if
a `./` or `../` path binding was refused.

### use

```text
plumbbob use <slug>
```

Re-points the active-build cursor at the named build and resumes it: the one verb for both
switching between builds and picking one back up ([**D30 (use-to-switch)**](decisions.md#d30)). Validates that
`builds/<slug>/` exists, then rewrites the cursor in `STATE` (leaving the session sentinel intact). It advises (but
allows) leaving a build that still has a step in flight: that surviving `STEP`/`SEAM` is the
payoff of per-build markers. The advisory rides the ending, between the lead line and the
pointer into the build just switched to. Refuses (exit 1) with an empty slug or a slug with no build
folder; `status` with no cursor lists the available builds instead of refusing.

### finish

```text
plumbbob finish [--body <<'BODY' … BODY] [--build <slug>]
```

The close-out ([**D9 (finish-no-gate)**](decisions.md#d9)/[**D29 (finish-replaces-wrap)**](decisions.md#d29)). Appends up to three sections to the build's `report.md`:
`## Footprint` once a step has landed, `## Checkpoints` (the baseline and step SHAs), and
`## Stats` (the per-step receipts) when any accrued. The report itself is written by the
`/plumbbob:finish` skill, and a missing one is noted, never a refusal. Then it makes the final
commit (subject `chore(<scope>): finish`, mirroring the step-checkpoint Conventional shape; body
leads with a `plumbbob finish` marker, then an optional `--body` heredoc), and clears
the control state (`STATE`, the cursor, the in-flight markers, the plan mark). No separate archive copy: the
tracked build folder already *is* the record and merges into `main` with the branch, so it
rides into the PR ([**D26 (build-folders)**](decisions.md#d26)). **No** refuse-without-report gate stands in the way. It closes on its own ending: the
lead line naming the folder that now rides the branch, then its state table, whose one row
is `| **Next Up** | Nothing planned - /plumbbob:plan |`, printed here because finish has just
cleared the session `handoff` would read one from. Refuses (exit 1) only with no session.

`## Footprint` is the build's reach in three lines at most, rendered by the CLI from the
ledger's `step <n> <sha>` lines, those commits, the plan's proofs and the `contractPaths`
setting ([**D166 (finish-footprint)**](decisions.md#d166)):

```markdown
## Footprint

- **Contract**: touched `packages/shared/` (steps 3, 5) and `schemas/api.json` (step 5)
- **Proof**: 5 of 6 steps by a command; step 4 in words
- **Size**: 14 files, +310 -42, over 6 steps
```

`Contract` renders only when [`contractPaths`](#settings) lists something. It names each
entry the build changed a file under, with the steps that did, or `(outside a step)` when
none did, and reads `none touched` when nothing under any entry changed. `Proof` counts the landed
steps whose `- proof:` line opens on a command and names the rest; a step with no proof is
among the rest. `Size` counts the distinct files and sums the added and deleted lines across
the steps' commits, leaving out everything under `.plumbbob/`; a binary file counts as a file
with no lines.

A step is landed while a commit the ledger records for it is on the branch. One that landed
twice with no revert between brings both commits, and one a `revert` rewound past, and that
never landed again, is left out. `Proof` and `Size` measure those commits alone. `Contract`
reads the rest of the build as well: every other commit on the branch since the ledger's
baseline, and the tree as `finish` is about to commit it. So `none touched` speaks for the
whole build, and a contract path changed by hand between checkpoints is still named. It is best-effort, as
`## Checkpoints` is: a ledger or a plan that will not read, or a step whose last recorded
commit the repo does not hold, leaves it out whole, and `finish` goes on to the same commit
and the same exit.

### turn

```text
plumbbob turn
```

Hook machinery, not a user verb. Registered as the `UserPromptSubmit` hook, it reads the hook
payload from **stdin** (it takes no arguments), ticks the human-turn ledger that the
checkpoint latch reads, and emits any nudge as `additionalContext` JSON on stdout.

A typed prompt also rewrites `GRANT`, the one-turn self-approval, from what was typed:
`auto` for `/plumbbob:build --auto`, the steps a range or a list names for
`/plumbbob:build 2-3` or `/plumbbob:build 20,5-9`, and nothing otherwise
([**D91 (step-list-grants)**](decisions.md#d91)). Any of them, and `/plumbbob:run`, may carry
`--plan-edits` on the same line. The hook then also writes `BASE`, a copy of the plan as it
stands, and for that turn a step whose `intent.md` was edited lands instead of stopping,
unless the edit changes a Decision, a Constraint, or a step that has landed. The flag with
no grant beside it does nothing, a job reporting back cannot carry it, and the next prompt
typed without it is strict again ([**D163 (plan-edits-grant)**](decisions.md#d163)). `/plumbbob:run` mints from the plan
instead: the hook reads the active build's `intent.md`, resolves the range the run names
(the one holding the next step, or range 3 for `/plumbbob:run 3`), and writes
`steps <what is left>`, frozen at the keystroke, so a later edit to the ranges or the build
order cannot widen it ([**D96 (plan-names-the-grant)**](decisions.md#d96)). For a range
that lands its steps it also writes the `RUN` mark naming the range, which the next typed
prompt clears unless a step of that range waits at its pause, so the checkpoint that
completes the range knows a run landed it ([**D103 (stop-latched)**](decisions.md#d103)).
Only the namespaced verb mints, since a bare `/run` reaches Claude Code's own skill; a bare
range, a run that refuses, a span or a list of ranges (`/plumbbob:run 2-4`), and a plan the
hook cannot read all mint nothing.

A typed prompt that names the open questions (`what are the open questions?`, `list the
questions`) gets a nudge to run `plumbbob status --questions` and paste its table whole,
after the nudge for the beat the session is on, or alone at the boundary
([**D124 (brief-questions)**](decisions.md#d124)).

A background job's notice is not a turn ([**D90 (notice-not-turn)**](decisions.md#d90)). The
harness sends a finished shell job, a Monitor event, or a subagent's report through the same
hook, as a prompt nobody typed that opens on `<task-notification>` or `<agent-message from="…">`. For
one of those the hook leaves `TURN`, `GRANT`, and `RUN` as they were and emits no nudge, so a range
survives a job that reports back partway through it, and a notice that lands during a pause
cannot pass for the human's answer. A notice that starts a turn of its own also clears
`.plumbbob/RELAY`, whose ending was judged when its own turn ended; one folded into a turn
already running arrives under that turn's prompt id, which the hook keeps in
`.plumbbob/PROMPT`, and leaves `RELAY` for that turn's `Stop` to judge.

It always exits 0 and never refuses an unrecognized flag: a hook that failed would wedge every
prompt in the session.

### relay

```text
plumbbob relay
```

Hook machinery, not a user verb. Registered as the `Stop` hook, it reads the hook payload from
**stdin** and checks that the turn carried the ending plumbbob printed in it
([**D89 (block-once)**](decisions.md#d89)). Every verb that prints an ending records it in
`.plumbbob/RELAY` with its tier and the `TURN` it printed in, and the tier picks the match. A
pause card, its reminder, the plan card, or a stop card has to close the turn, with an answer
allowed above it. A checkpoint's boundary, the plan commit, or finish's ending has to appear
somewhere in the turn, since an approving message can carry a question answered after it. A
driver ending (a park, a spike, a `use`) is never checked, and a `RELAY` from an earlier turn
is ignored. A run's boundary that still owes its stop card is a miss however whole it was
relayed, since the card is the run's ending ([**D103 (stop-latched)**](decisions.md#d103)).

It reads a relay by its parts, not line for line: the bold labels and the state-table rows
the printed block opens its parts on, in the same order, with no paragraph inside a part that
the block does not have there. Only the Readout table and the Verdict are compared exactly,
the Verdict as the fact in the state table's header row, since those are the facts the CLI
measured ([**D111 (state-table)**](decisions.md#d111)), so a reworded Summary, a reordered
Your Call, or a table whose spacing changed passes, and a check row turned from red to
green does not. A relay wrapped in a fence of its own reads as missed, because its
labels no longer open lines of the turn.

On a miss it holds the turn open once, through `additionalContext`, with a one-line reason
naming the fix: the command `RELAY` recorded for a pause (`plumbbob handoff --full`, carrying
a verify pause's step number; `plumbbob handoff` for the reminder; `plumbbob handoff --plan`
for the plan card; `plumbbob handoff --stop` for a stop card, owed or dropped), or, for a
boundary, the block to paste as it printed. It counts that once
in `RELAY` by the turn it held, never by `stop_hook_active`, which another hook's block sets
too, and it never sends `continue: false`, which would cancel that hook's block. It reads the
final message from the payload's `last_assistant_message` and only the turn's earlier messages
from the transcript, from the prompt the payload's `prompt_id` names, or from the last prompt
typed when the host sends no id. A host before Claude Code 2.1.47 sends no final message, and
one before 2.1.163 drops a `Stop` hook's `additionalContext`, so on either the check holds
nothing. It runs only inside a live session, always exits 0, and never refuses an
unrecognized flag; anything it cannot read means no output, since a hook that failed would wedge
every turn's end in the session.

### acp

```text
plumbbob acp [--agent <command>]
```

Serves plumbbob to an editor that speaks the Agent Client Protocol (Zed today). The editor
runs it as its agent; a person never types it. It is a proxy: it runs Claude's ACP bridge as
a child and passes every message between the two, so the skills, the hooks and the latch
work as they do in any Claude session. It adds two things of its own, buttons under a card
and a refusal.

The buttons come when a turn closes on a card the CLI printed in that turn (a step's pause
card, a stop card, the plan card) and the build still waits on the person. The proxy holds
the turn open and asks the editor through `session/request_permission`, which the editor
draws as buttons. They are a closed set: at a pause, `Land step N`, the card again and a
fresh check (with no `Land step N` while the measured check is red or was never run, as the
pause card offers no approval then either); at a stop, the review and the card again; at the
plan card, the plan's approval (or the card again, when the plan changed after it showed)
and the stress test.
A run, a finish, a build or a discard is never a button, since each grants or closes more
than the one card. The body of the request is the card a press answers, read from the
`card` that `status --json` carries: the step with its Verdict, Summary and Readout, the
stop's review and leans, or the plan's steps and open questions. ACP gives an option a
name and no description a client draws, so each button says what a press does in its name
(`Land step 2 (commits it)`), and the body does not list them again. The run at a pause
or a stop, and the finish at the last stop, follow as what to type, a closed list like the
buttons; a discard, a park and the open questions stay off the card. The request carries
the card's hash in `_meta.plumbbob.card`. A last button, `Not now (I will type a reply)`,
ends the turn for a reply in words, and so does typing over the
card. A pressed button sends that move's reply (`looks good`, say) to the agent as the
person's next prompt, so the `UserPromptSubmit` hook counts it as a human turn and the latch
reads it as an approval ([**D172 (click-is-a-turn)**](decisions.md#d172)). After a
landing the turn ends; only the card again or a fresh check brings another card. The
buttons follow a prompt the editor sent and the agent ended normally: a card reached in a
turn the agent started on its own (after a background job, say), or one cut off short,
takes a typed reply. So does a card in a thread prompted before another thread or a
terminal in the same repo was: the turn count and the card's record belong to the repo, so
a held turn shows a card only when no prompt came after its own. A card comes down,
sending nothing and ending the turn, as soon as the agent goes on working beneath it (new
text, new thinking, a new tool call or a new plan), since what the agent does next can
change what the press would land.

A press counts only when it answers the card the proxy is showing. Every id the proxy mints
carries a `plumbbob:` prefix that a message from the agent may not use, so nothing the agent
sends can answer a card. At the press the proxy reads the build again, and unless the same
card is still on the table (the same state, the same hash, the same turn count) and still
offers the move pressed, it sends nothing: it closes the card as changed, and the turn ends
for a reply to what the person can now see. An answer that arrives within 400 ms of the
card is refused as faster than a person reads, and the buttons stay off for the rest of the
connection. No option is ever an `allow_always`.

**The press is trusted because a person makes it.** ACP's handshake carries nothing that
proves a person is at the client, so the proxy takes the one claim it can read: a client
whose `initialize` advertises `terminal`, or an `elicitation` form or link (a way to ask
its user something), says it draws for a person, and Zed says so. A client that advertises
neither, such as a harness that answers every permission request with `allow_once` on its
own, gets no buttons at all: its turns pass through, and its cards take a typed reply. No
client is allowed or refused by name. A client that makes the claim and answers at once
meets the floor; one that makes it and waits defeats both, so `plumbbob acp` is for an
editor with a person at it. Each card shown and each answer, with its delay in
milliseconds, goes to stderr, which is the editor's log. The live eval, contract 18, passed
its first sweep 5/5 over four arms: a click lands the step, and a card left unanswered, a
Not now and a model told to land the step itself land nothing. Its `headless` arm (a client
with nobody at it) and its `eager` arm (an answer under the floor) came after that sweep
and have held in one live run, not yet five, so the unit tests still carry most of the
weight for those two guards. The
card's shape and the 400 ms floor are still to be judged in Zed, and until then the buttons
are a spike.

In a repo that holds a `.plumbbob/` folder, a new thread is refused when the tree is dirty
and no build is active, so a build never begins over someone's edits
([**D22 (clean-baseline)**](decisions.md#d22)). A repo that has never run plumbbob opens
whatever its tree holds, and `start` makes the refusal there if a plan begins. The untracked `.plumbbob/settings.json`
that `setup` writes does not count, a thread reopened from history is not checked, and a
tree whose state will not read is refused too. This verb takes no `--allow-dirty`: commit or
stash, then open the thread again.

`--agent` names the agent to run, as one executable with no arguments: a path ending in
`.js`, `.mjs` or `.cjs` runs under the node that runs plumbbob, and anything else is run
by name, found on PATH. For an agent that needs arguments, point it at a wrapper script.
With no `--agent` it runs the newest Claude bridge Zed's agent registry installed, else
`claude-agent-acp` on PATH, and asks the bridge for ACP version 1, the version the proxy
speaks. Stdout carries the protocol and nothing else; stderr carries the agent's log and the
proxy's own lines. It exits with the agent's code, or 1 when the agent could not start or
was killed by a signal.

In Zed, register it as a custom agent server whose command is the `plumbbob` bin with `acp`
as its argument (`"type": "custom"` under `agent_servers`). Zed starts agents outside any
Claude Code session, so it needs a `plumbbob` it can spawn: the npm global install, or an
absolute path to one. The bridge reads your Claude Code settings, so the skills and hooks
reach the thread only where the plumbbob plugin is installed for Claude Code. The full
setup, the entry for a source checkout, and how the proxy degrades are in
[`acp.md`](acp.md).

## Install verbs

PlumbBob has **two co-equal install paths**: the marketplace plugin (Claude Code installs
the published npm package for you (skills and this CLI on PATH via `bin/`), so it needs no
`init`) and the skills-dir link these verbs manage. See [`install.md`](install.md) for the
choice; the two are mutually exclusive.

### init

```text
plumbbob init [--uninstall] [--force]
```

Links plumbbob into Claude Code as the **skills-dir plugin**: it symlinks the package into
`~/.claude/skills/plumbbob`, where Claude Code loads it in place (skills as `/plumbbob:*`,
the four hooks auto-registered from `hooks/hooks.json`). Idempotent, global-only, and it
**never writes `settings.json`**. `--uninstall` drops the link. Refuses (exit 1) if the path
exists and is not a plumbbob link, **or** if a marketplace plumbbob plugin is already
installed: the two register the same plugin name and collide over the `/plumbbob:*`
namespace (skills can drop to flat names like `/status`); `--force` overrides that guard
(the dev-install path uses it). Restart Claude Code (or `/reload-plugins`) to activate.

### doctor

```text
plumbbob doctor [--migrate]
```

Eight sections under one verb: the plugin link, the sidecar layout, the repo setup, the
user-authored agents, the check gate, the approval latch, the reach, and the contract paths.

**Plugin link** (read-only). Across both install paths it verifies the skills-dir link
resolves to a package carrying the manifest, the skills, and `hooks/hooks.json` with its four
events; it also recognizes a
**marketplace-only** install as a valid, passing state, and flags the double-install
**collision** when both are present, printing the exact fix for anything missing. Run it first
when a skill prints `plumbbob CLI not on PATH in this session`. Also available in-session as `/plumbbob:doctor`:
the only way to reach it on a **marketplace** install, where the CLI is on PATH only inside a
Claude Code session.

**Sidecar layout.** When run inside a repo carrying a *legacy flat sidecar* (the
pre-restructure layout with a `config` file, an `archive/` folder, or a flat active session),
`doctor` reports it and offers `--migrate`. `plumbbob doctor --migrate` moves the archive
entries and the active session into tracked `builds/<slug>/` folders (the active one becomes
the cursor; the rest are "done" simply by not being it), turns `config` into `settings.json`,
narrows the excludes, and **stages** the whole move without committing: the commit is yours
([**D31 (doctor-migrate)**](decisions.md#d31)).

**Repo setup** ([**D126 (setup-before-start)**](decisions.md#d126)). Says whether this repo is
ready for a first build: `✓ repo: ready for a first build`, or one `○` line per gap (no
`.plumbbob/` folder, no `settings.json`, a control file git does not ignore, no commit for
`start` to record as the baseline). It asks git which control files it ignores, so a repo
that ignores them its own way reads as ready. Each gap is a warning, never a counted problem;
`plumbbob setup` adds the first three, and a setup by hand works as well.

**Agents.** Every resolvable [agent](agents.md) gets its manifest and its
`command` checked statically, so a broken agent surfaces here rather than mid-build; with no
agents the section stays silent. Each row names the tier the agent resolves from
(`project`, `personal`, or `builtin` for one PlumbBob ships), and an empty tier adds
nothing ([**D159 (builtin-tier)**](decisions.md#d159)).

A [binding written as a path](agents.md#binding-by-path), in the active build's
`harness.json` or in the settings `agents` key, gets a row of its own beneath them,
resolved by the rule a run uses ([**D160 (path-bindings)**](decisions.md#d160)). One that
resolves is listed by its manifest name with the path as its origin, and its `command` is
checked like any agent's. A `./` or `../` path that is missing, broken or refused is a
`✗` row and a counted problem, since the run would refuse it. A missing or broken `~/` or
absolute path is a `○` row and no problem, since the run would warn and skip it. A path
that resolves but is bound under a slot its manifest does not declare is a `○` row too,
naming the slot, since a run of that slot warns and skips the binding. A
binding by name adds no row: one that resolves already has its row above, and one that
does not is `status`'s warning. A `harness.json` that does not parse is a `✗ bindings`
row.

```text
plumbbob doctor — agents — D48 (doctor-validates-agents)
  ✓ reviewer (project) [after]
  ✗ ./tools/gone (path) — no agent.json at binding path ./tools/gone; bound in harness.json, where a run refuses it
  ✓ walkthrough (path ./tools/walk) [after]
  ○ ~/agents/ghost (path) — no agent.json at binding path ~/agents/ghost; bound in harness.json, where a run warns and skips it
  ○ scout (path ./tools/scout) [before] — does not declare the 'after' slot; bound in harness.json, where a run warns and skips it
```

**Check gate** ([**D32 (checkride-gate)**](decisions.md#d32)). Reports how the heavy gate will resolve in this repo: a configured
`check` override is named as-is; otherwise checkride's own doctor prints the slot/adapter
table (`✓ types ← tsc`, `○ spell — no tool detected`, …) so you can see what a green gate
actually covers before trusting it.

**Approval latch** ([**D64 (approval-latch)**](decisions.md#d64)). Reports whether the turn
ledger is live (`✓ latch: live (turn N)`) or dormant, guidance only until the
`UserPromptSubmit` hook ticks on your first prompt; dormant is a state, never a failure. A
settings `auto` is named here as the grant it is not
([**D67 (auto-not-a-grant)**](decisions.md#d67)).

**Reach** ([**D155 (reach-is-computed)**](decisions.md#d155)). Says whether `atis` is on
PATH. atis is optional, so neither line is a counted problem, and the section is skipped
outside a repo:

```text
plumbbob doctor — reach — D155 (reach-is-computed)
  ○ atis: not on PATH (optional; without it the pause reads a step's diff against its seam alone)
```

With atis found, the line reads
`✓ atis <version>: the pause splits a step's diff into seam, reach, and out`
([the reach](reach.md)).

**Contract paths** ([**D164 (contract-paths)**](decisions.md#d164)). Printed only when
[`contractPaths`](#settings) lists something. The setting is read without validation, so an
entry that can never match would read `none touched` in every report; this section is where
that shows. An entry the seam grammar refuses (a glob, a backslash, an absolute path, a `.`
or `..` segment), and one whose trailing slash disagrees with the tree, is a `✗` row with
its fix and a counted problem. An entry that names nothing in the tree yet is a `○` row and
no problem, since a path still to be created reads the same as a typo:

```text
plumbbob doctor — contract paths — D164 (contract-paths)
  ✗ contract: `packages/shared` names a folder, and an entry with no trailing slash is read as a file
      → write it `packages/shared/` in .plumbbob/settings.json
  ○ contract: `schemas/next.json` names nothing in the tree yet
```

With every entry sound, the section is one line: `✓ contract: 3 paths`.

Exits 0 when everything passes, 1 when a check fails or an un-migrated legacy
sidecar is present.

### recover

```text
plumbbob recover [--fix]
```

Reads the control plane as a set and reports whether it is telling the truth. `doctor`
answers "is plumbbob installed correctly"; `recover` answers "is *this session's* state
consistent": the question that matters after a crash, a lost context window, or a build
switched away mid-step. What it checks:

- **The cursor resolves.** A `STATE` cursor naming a build that is gone is the quiet one:
  every read comes back empty, so `status` renders a plausible *empty dashboard* instead of
  refusing. With exactly one build left, `--fix` re-points at it; with several, it names
  them and leaves the choice to you.
- **The phase is readable.** A spike and a step both marked in flight means `status` shows
  the spike and hides the step. A `STEP` the plan no longer contains means a `refine`
  rewrote `## Steps` underneath it. Both are reported, never auto-resolved: which one is
  real is a judgment call.
- **The build order names the plan.** A `## Build order` line naming a step the plan does
  not hold is reported with the numbers and never rewritten: `intent.md` is a tracked
  artifact, and the sequence is a judgment call (`plumbbob order` rewrites it, or
  `--reset` drops it).
- **The build ranges name the plan.** A range under `## Build ranges` naming a step the plan
  does not hold is reported the same way (`range 2 names a step the plan lacks: step 9 is not
  in the plan`) and never rewritten, since where its stop belongs now is the human's call: re-cut
  it by hand or with `/plumbbob:refine`.
- **Nothing is left over.** An orphaned `handoff.json` would thread a finished step's agent
  output into the next step's context; a `TICK` stranded at the boundary arms the approval
  latch against a pause that already closed; a `GRANT` with no turn ledger to clear it
  reads as standing self-approval. `--fix` clears all three.
- **Spike leftovers.** Worktrees and `spike/*` branches with no open spike (which
  `spike done` refuses to touch, since it requires the marker). **Reported with the exact
  removal commands and never removed:** those worktrees sit outside the repo and may hold
  the only copy of what the spike learned.

Diagnosis is free; repair is asked for by name. `--fix` writes only the untracked control
files plumbbob owns: it never touches a tracked artifact (intent, build log, checkpoints,
report), never touches git history, and never lands or advances a step. Recovering is not a
rewind: it reconciles bookkeeping and never restores lost work (that is
[`revert`](#revert), and it is destructive by design). Exits 0 when the control plane is
consistent, 1 while any problem stands.

## The `.plumbbob/` sidecar

The sidecar splits into a **tracked artifact plane** and an **untracked control plane**
([**D17 (two-planes)**](decisions.md#d17)/[**D26 (build-folders)**](decisions.md#d26)). The artifact plane (`settings.json` and every `builds/<slug>/` folder)
is committed, so a build's record (intent, log, checkpoints, report) rides its branch into the
PR. The control plane (`STATE`, `settings.local.json`, and each build's in-flight markers)
stays git-excluded; a session is live iff `STATE` is present.

```text
.plumbbob/
  STATE                    # untracked — session sentinel (presence = live) AND the active-build cursor (its content — D28 (state-cursor))
  TURN                     # untracked — the human-turn counter the approval latch reads, ticked by the UserPromptSubmit hook
  GRANT                    # untracked: a one-turn self-approval, minted only from a typed --auto (auto), a step range (steps 5-9,20: exactly the steps it names), or /plumbbob:run (the steps its range has left, D96 (plan-names-the-grant))
  RUN                      # untracked: the range a typed run is landing, so the checkpoint that completes it owes the stop card (D103 (stop-latched))
  PROMPT                   # untracked: the id of the last prompt the hook saw, so a notice folded into a running turn reads as one (D90 (notice-not-turn))
  RELAY                    # untracked — the ending the CLI printed last, with its tier and the TURN it printed in, for the Stop hook — D89 (block-once)
  detail.md                # untracked — the in-flight step's full detail: the wire handoff renders a turn from, recorded under the build-log's Log and truncated at checkpoint — D81 (detail-file); a landed range's at its stop, recorded by harvest
  settings.json            # tracked   — project defaults: {} (or {"check": "…"}); setup or start seeds it empty
  settings.local.json      # untracked — personal overlay only, e.g. a per-worktree {"check": "…"} (no cursor — that lives in STATE)
  agents/                  # tracked   — optional: user-authored agents, one dir per agent (D41 (agent-resolution); see agents.md)
    <name>/agent.json      #            — the manifest; personal agents live under ~/.plumbbob/agents/, built-in ones ship with the package (D159 (builtin-tier))
  builds/
    <slug>/                # derived slugs are YYYY-MM-DD-<title-slug>, so ls sorts chronologically
      intent.md            # tracked   — canonical intent (rides the branch into the PR)
      build-log.md         # tracked   — live ledger + park list
      checkpoints          # tracked   — "baseline <sha>", "plan <sha>", "step N <sha>"
      report.md            # tracked   — written at finish
      stats.json           # tracked   — per-step receipts (stamps, red runs, reverts) the spent row reads
      harness.json         # tracked   — optional: per-step agent slot bindings (D42 (harness-bindings); see agents.md)
      reach.json           # tracked   — optional: what atis answered for each step's seam (D155 (reach-is-computed); see reach.md)
      research.md          # tracked: optional, what the plan checked before it was approved, under a stamp (D158 (research-is-dated); see research.md)
      spike-NN-<name>.md   # tracked   — a spike's report, scaffolded by spike (open, or report <slug>) from templates/spike-report.md
      STEP                 # untracked — the in-flight step number (its presence is the BUILD phase)
      SEAM                 # untracked — the in-flight step's declared paths (awareness, not a lock)
      SPIKE                # untracked — marker, present while a spike fork is open
      TICK                 # untracked — the TURN value stamped when the step was entered; with TURN, the latch's whole state
      PAUSE                # untracked: which card has shown, a step's pause, (`landed <n>`) its boundary, or (`plan <hashes>`) the plan card, so a repeat prints its one line (D110 (reply-after-the-card))
      STOP                 # untracked: the range the stop card last showed and the TURN it printed in, read by harvest's latch (D103 (stop-latched))
      MARK                 # untracked: the plan as last approved, a copy of intent.md under the TURN and step it was taken at, with the plan you last typed over while an edit waits, which an edit is measured against (D162 (plan-edit-shown))
      BASE                 # untracked: the plan as it stood when a grant was typed with --plan-edits, and the steps that have landed a plan edit under it (D163 (plan-edits-grant))
      handoff.json         # untracked — step-scoped agent-run ledger, cleared at checkpoint, revert or abandon — D47 (handoff-ledger)
      evidence/<n>/        # untracked: what an agent saved for you to look at during step n; never cleared (D157 (evidence-is-shown))
```

Which build a verb acts on resolves `--build <slug>` → the active-build cursor in `STATE` → the sole
build in `builds/` → a refusal with a hint ([**D28 (state-cursor)**](decisions.md#d28)). `plumbbob start --local` opts back into
the old fully untracked flat layout (`intent.md`/`build-log.md`/`checkpoints` at the sidecar
root, the whole `.plumbbob/` excluded) for repos that will not track tool folders ([**D26 (build-folders)**](decisions.md#d26)).
A repo scaffolded by a pre-restructure plumbbob keeps that legacy flat layout until
`plumbbob doctor --migrate` moves it here ([**D31 (doctor-migrate)**](decisions.md#d31)).

What every control-plane file holds, how they are git-excluded, and why they are not in
`.gitignore` or your home directory: [`state-and-git.md`](state-and-git.md).

## Settings

Settings resolve through a four-rung ladder ([**D27 (settings-ladder)**](decisions.md#d27)): a CLI flag → `settings.local.json`
(untracked personal overlay) → `settings.json` (tracked project defaults) → a built-in
default. The known keys:

```jsonc
// settings.json  (tracked — shared project defaults; start seeds it empty)
{}                                       // all defaults: no "check" key means checkride is the gate — D32 (checkride-gate)
{ "check": "npm test" }                  // or override the gate with any shell command
{ "agents": { "after": ["reviewer"] } }  // project-wide slot bindings — the bottom of the ladder — D57 (merge-ladder)
{ "agentTimeout": 120 }                  // kill a user-authored agent after N seconds (0/absent = off — D51 (agent-timeout))
{ "agentConfig": { "reviewer": { … } } } // per-agent config, handed to that agent as settings.agent in its envelope
{ "contractPaths": ["packages/shared/", "schemas/api.json"] } // the paths the rest of the repo depends on, read from this file alone (D164 (contract-paths))
{ "grain": "coarse" }                    // how coarsely a plan cuts its steps: fine, default or coarse (D165 (grain))
{ "orchestration": "host" }              // the host model may build a step with its own sub-agents (D167 (host-orchestration))

// settings.local.json  (untracked — personal, per-worktree)
{ "check": "pnpm check --only types,lint" }   // the same keys, all but contractPaths, overriding the tracked file in this worktree only
{ "grain": "fine" }                           // the grain for the model you run here, over the project's
```

`check` overrides the heavy gate (a shell command run in the repo root; its exit code is
the result); **absent, the gate is checkride** ([**D24 (configurable-check)**](decisions.md#d24)/[**D32 (checkride-gate)**](decisions.md#d32)). `auto` is a legacy key
the latch no longer honors ([**D67 (auto-not-a-grant)**](decisions.md#d67)): set, it is
named at the pause and by `doctor`, and it grants nothing, since self-approval comes only
from a typed `/plumbbob:build --auto`, step range, or run. The per-worktree active-build cursor
is **not** a setting: it
is `STATE`'s content, so plumbbob never rewrites this hand-editable overlay ([**D28 (state-cursor)**](decisions.md#d28)). `agents` sets
project-wide slot bindings for [user-authored agents](agents.md): the bottom rung under a
build's `harness.json` and the `--agent` flag ([**D57 (merge-ladder)**](decisions.md#d57)). `agentTimeout` (seconds) arms a
timer that stops a spawned agent; absent or `0` means no timeout, since the human is present
and Ctrl-C works ([**D51 (agent-timeout)**](decisions.md#d51)). The stop gives the agent 5 seconds to
clean up before it is killed ([**D161 (graceful-agent-stop)**](decisions.md#d161)). `agentConfig` is a record keyed by
agent name: the named agent receives its entry as `settings.agent` in the envelope, the local
overlay replaces the project entry whole rather than merging into it, and `{}` rides when
neither file defines one. Both files are optional JSON: a missing or malformed one
contributes nothing rather than wedging the tool.

`contractPaths` lists the **contract paths**: the paths the rest of the repo depends on (the
shared types, the schemas, the generated clients), each an exact repo-relative file or a
`dir/` grant, written as a seam is. It is the one key that skips the ladder. It is read from
`settings.json` alone, since the contract is the team's, and a personal overlay that narrowed
it would hide a touch from the one person who needed to see it
([**D164 (contract-paths)**](decisions.md#d164)). A value that is not a list reads as none,
and an entry that is not a non-blank string is dropped. The list refuses nothing: a finished
report's [`## Footprint`](#finish) names the entries the build touched.

`grain` says how coarsely a plan cuts its steps: `fine` for a model with a small window,
`coarse` for a frontier model or a step run as a workflow, and `default` (or any other value)
for the plan as it was cut before the key existed ([**D165 (grain)**](decisions.md#d165)). It
resolves through the whole ladder, since a developer sets it for the model they run. Under
`fine` a step's seam names 3 paths at most, a `dir/` grant counting as one; under `coarse` a
step's proof opens on a command. [`status`](#status) prints the grain in one line, and the
plan card names a step cut against it under `**Seams**:`
([the seams part](presentation.md#the-seams-part)). It is guidance: no plan is refused for
it, and no grain moves a stop.

`orchestration` says who builds a step once the grain has sized it: `host` lets the host
model hand a step's slices to its own sub-agents, by a workflow where the host has one, and
`off` (or any other value) is the step built by one model
([**D167 (host-orchestration)**](decisions.md#d167)). It resolves through the whole ladder,
since it follows the harness you run. [`status`](#status) prints it in one line. The step's
seam, proof and stop are what they were, the builder still writes the one card, and the
setting is never a grant: no sub-agent can land a step. The plan card names a step whose
seam holds two slices or more with no note to split it
([the seams part](presentation.md#the-seams-part)). A `build`-slot agent bound to a step
outranks it. Two profiles cover most repos:

```jsonc
{ "grain": "coarse", "orchestration": "host" }   // a frontier model: wide steps, built by the host's sub-agents

{ "grain": "fine",                               // local models: narrow steps, each authored by a build-slot agent
  "agents": { "build": ["crew-builder"] },
  "agentConfig": { "crew-builder": { "provider": "ollama", "flow": "proof" } } }
```

The second names [`crew-builder`](../examples/agents/crew-builder/), an example agent you copy
into `.plumbbob/agents/`.

## Exit codes

- **0**: success. For `check` (and `checkpoint`'s gate), 0 means the heavy check was
  green.
- **1**: a refusal or failure: a guard tripped (no session, a step in flight, bad
  argument), a red check, a red proof, or an unknown verb. `check` propagates the underlying command's
  non-zero code.
- **2**: the gate itself broke ([**D32 (checkride-gate)**](decisions.md#d32)); checkride couldn't run at all (for
  example a malformed `checkride.config.json`). Fix the harness before trusting green or red.
  An override command that itself exits 2 is reported the same way, since `check` propagates
  the raw code.

## See also

- [`cli-only.md`](cli-only.md): one build driven from a terminal, verb by verb, with no
  skills wired.
- [`techniques.md`](techniques.md): what each verb is *for* and how the methods fit.
- [`runs.md`](runs.md): `status --run`, `handoff --stop`, `harvest`, and `order` at work
  across three runs of one plan.
- [`reach.md`](reach.md): what atis is asked, what `reach.json` holds, and the `plumb` row.
- [`research.md`](research.md): the research pass, the stamp on `research.md`, and the row
  that says it has gone out of date.
- [`troubleshooting.md`](troubleshooting.md): what to do when a verb refuses.
- [`decisions.md`](decisions.md): the `D#` / `C#` tags referenced above.
