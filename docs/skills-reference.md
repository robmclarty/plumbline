# Skills reference

The eighteen skills are the surface you actually drive; the CLI underneath
([`cli-reference.md`](cli-reference.md)) is what they shell out to. This page is the
reference for that surface: what each skill is for, what it takes, what it reads and
writes, and when to reach for it.

Three ground rules apply to all of them:

- **You fire every move.** Every skill is `disable-model-invocation`: the model never
  invokes one on its own, and `/plumbbob:status` always names your next one. To pick it
  from a list instead, fire `/plumbbob:next`.
- **Namespaced.** Claude Code namespaces the skills under the plugin, so the command is
  `/plumbbob:plan` and these docs write it in full. The bare `/plan` also reaches a
  plugin skill *unless another command already owns that name*, and five of these
  (`plan`, `run`, `status`, `verify`, `doctor`) share a name with a Claude Code built-in,
  which wins. Type the verb and pick plumbbob's from the menu, or write the full form.
- **The CLI renders the ending.** At every pause and boundary, the block you read is
  `plumbbob handoff`'s or the transition verb's own output, relayed whole; the model's
  judgment reaches it through `.plumbbob/detail.md`, never the chat
  ([the turn anatomy](presentation.md); [D83 (card-teaches-itself)](decisions.md#d83)).

## At a glance

| Skill <img alt="" width="110" height="1"> | Takes <img alt="" width="150" height="1"> | Does |
| ------------------------------------ | -------------------------------------- | ------ |
| [`/plumbbob:next`](#next) | none | ask what to do next as a list of choices, and make the one you pick |
| [`/plumbbob:plan`](#plan) | `[spec-path \| intent]` | open the session and author the whole plan: Frame, Decisions, Constraints, all Steps, and the build ranges |
| [`/plumbbob:step`](#step) | `[what-changed]` | revise/sharpen the next step (empty input auto-syncs it to reality) |
| [`/plumbbob:run`](#run) | `[range-number]` | run what is left of the range holding the next step, or of range N, and end on its stop |
| [`/plumbbob:build`](#build) | `[step-number \| step-range \| step-list] [--auto]` | implement the next planned step, then verify it to the pause |
| [`/plumbbob:verify`](#verify) | none | the tick: check → self-review → validate → **PAUSE** → checkpoint |
| [`/plumbbob:park`](#park) | `[idea]` | capture a mid-build idea without chasing it |
| [`/plumbbob:order`](#order) | `[steps in sequence]` | set the build order: the undone steps in the sequence to build them |
| [`/plumbbob:status`](#status) | none | orient: where you are, the next step, the next move |
| [`/plumbbob:harvest`](#harvest) | none | triage parked ideas at a boundary (blocker / tangent / pivot); a run's stop card carries its own |
| [`/plumbbob:finish`](#finish) | none | write the report, make the final commit, clear for a fresh goal |
| [`/plumbbob:refine`](#refine) | `[focus \| ranges]` | attack the plan for holes, or repair a drifted one; `ranges` re-cuts the whole section |
| [`/plumbbob:revert`](#revert) | `[--to <step>]` | rewind: `git reset --hard` to a recorded checkpoint |
| [`/plumbbob:abandon`](#abandon) | none | drop the in-flight step, keep its work in the tree; the step stays planned |
| [`/plumbbob:spike`](#spike) | `<slug> \| report <slug> \| done` | throwaway worktree experiment for a fork the plan can't settle; `report` scaffolds the report alone, for a planned spike step |
| [`/plumbbob:recover`](#recover) | `[--fix]` | reconcile the session's own state when the dashboard looks wrong |
| [`/plumbbob:setup`](#setup) | none | ready a repo for its first build: `.plumbbob/`, `settings.json`, the control-file excludes |
| [`/plumbbob:doctor`](#doctor) | none | check the install, and whether this repo is set up, from inside a session |

## The loop skills

### next

The one command to remember ([D128 (one-door)](decisions.md#d128)). It reads the build's
state as data (`plumbbob status --json`) and asks `What next?` through the host's own
question control, with the moves open from where the build stands as the choices: build
the next step, sharpen it, stress-test the plan, answer the open questions, park an idea.
Each choice carries a sentence saying what it does. Pick one and the skill makes it, by
reading that move's skill and following it to its own ending, so a step built from a
choice still stops at its pause card.

A move that lands work stays typed. Approving a step, recording a stop card, starting a
run, finishing the build, and reverting or abandoning a step are each made by a typed
prompt alone, because the latch and a run's grant count typed prompts and nothing else
([D64 (approval-latch)](decisions.md#d64)). Those moves still appear as choices, and each
says what to type: pick `Run range 2 of 3` and the reply is the line to type,
`/plumbbob:run`. The rule holds for every surface inside the model's reach, this skill
and its choices included. The one surface outside it is an editor running
`plumbbob acp`, whose buttons under a card send that card's approval, or the card again,
as the person's prompt when they press it, and never a run, a finish or a discard
([D172 (click-is-a-turn)](decisions.md#d172)).

The choices need a host that draws them: Claude Code's terminal does, and so does Zed
through the current Claude agent bridge. On a host that does not, `/plumbbob:next` prints
the dashboard, as `/plumbbob:status` does.

### plan

Frames a fresh goal and authors the **complete** plan before any code. It disambiguates
its input itself: no argument runs an interview, a file path (or an `@`-mention) absorbs
an out-of-band spec, any other text is expanded as inline intent. Under the hood it runs
`plumbbob start` (recording the baseline), fills the build's `intent.md` (Frame, Decisions,
Constraints, and **all** Steps, each with a proof, a seam, and (where the signal is
clear) an advisory `model:` recommendation naming the smallest model that can carry the
step), and the **build ranges**: where the build stops for a human call, one item per
range, with the command that defines it, the call that ends it, and the model to run it on
([D92 (build-ranges)](decisions.md#d92)). A range ends where a call is due (a decision the
plan leaves open, a review before later steps build on what landed, or a thing only you
can do) and nowhere else, so a small plan may carry one range or none. A plan with ranges
is driven with [`/plumbbob:run`](#run), one range at a time; one without, with
`/plumbbob:build`, one step at a time. A hole the plan cannot settle goes to
`## Open questions`, never guessed into a Decision; the plan card tables them, a row per
question with why it matters and the lean, so one reply (`yes to all leans`) settles the
lot, and a question you would rather let the work answer is deferred instead
(`defer Q3 until …`, recorded by `plumbbob defer`), listed in its own table beneath and
counted apart ([D118 (questions-table)](decisions.md#d118),
[D120 (deferred-questions)](decisions.md#d120)). Then it commits the plan on its own
(`plumbbob checkpoint --plan`), so the first step's diff stays clean. It writes intent
only, never source. Between the Frame and the Decisions it runs a research pass sized to
the work: none for a tiny plan, the codebase and record lenses for a small one, and the
ecosystem lens too for a medium one, in parallel where the host runs subagents. The
findings go to `research.md` beside `intent.md`, `plumbbob research --stamp` dates them, and
each one that changes something reaches the plan as a proposed Decision, an Open question
or a `like:` line for you to keep or cut ([the research pass](research.md);
[D158 (research-is-dated)](decisions.md#d158)). If the build will lean on user-authored agents it also offers to
author `harness.json` beside `intent.md`: the per-step [slot bindings](#the-harness-slots)
reviewed at the same plan pause.

At that pause it gives the framed plan a cold read (one adversarial pass under refine's
lens, surfacing without appending) and writes the result into `.plumbbob/detail.md` as the
recommendation `plumbbob handoff --plan` prints last: `Approve it`, or `Sharpen <the worst
hole> first`, naming `/plumbbob:refine` when the read found more than one. A direction at
the pause changes the plan, so the skill gives the changed plan the read again before it
relays the card; a card over a read the plan has moved past withholds the recommendation
([the recommendation](presentation.md#the-recommendation)). The card also
says what approving publishes: the tracked build folder rides the branch into the PR, and
a `keep it local` row runs `plumbbob start --local` on the open session, so the plan and
finish commits land record-only and the folder never rides
([D117 (publish-on-the-card)](decisions.md#d117)). Reach for it whenever there is no
active session and a goal worth more than a one-liner.

> **Passing a spec:** a plain path is the surest form (`/plumbbob:plan specs/foo.md`). An
> `@`-mention works too, but only with leading text (`/plumbbob:plan absorb @specs/foo.md`):
> Claude Code doesn't recognize a slash command whose *sole* argument is an `@`-mention,
> so `/plumbbob:plan @specs/foo.md` silently drops to a plain message. Prefer the path.

### step

Revises the **next undone step** just-in-time: the steps were all planned up front, so
this is a sharpening tool, not where steps are born. Fired bare, it re-reads what the
build has already taught you and syncs the step's proof and seam to reality; given
`<what-changed>`, it makes that directed revision (tighten, re-cut, split, or add a step).
One step at a time, written back into `## Steps` only on your approval. An added step is
placed by sequence (`plumbbob order`, the [build order](#order)), never by renumbering, and
the verb files it into the build range the order puts it in; the skill edits a range itself
only to give a step a bare range of its own, or to move a stop, in the same before/after. It can also sharpen
that step's [harness bindings](#the-harness-slots) just-in-time when the agents it wants
have drifted. It adds a `- like:` line when sharpening turns up a clear exemplar and cuts
one whose file moved ([D156 (like-is-advice)](decisions.md#d156)), and after an edit made
by hand it runs `plumbbob export` when the build has a `plan.json`
([D146 (cli-keeps-current)](decisions.md#d146)). Most steps need nothing; skip straight to `/plumbbob:run` (or
`/plumbbob:build`).

### run

Builds one range of the plan: what is left of the range holding the next step, or of range
3 for `/plumbbob:run 3`, by the item number `## Build ranges` gives it
([D95 (run-verb)](decisions.md#d95)). The step numbers are the plan's to know, so you never
type them: the card names the run on the range line beneath Next Up with the steps it will
land (`|  | **Range 2** on Sonnet: /plumbbob:run (steps 2-3) |`), and the turn hook mints the run's grant from
the plan as you type it ([D96 (plan-names-the-grant)](decisions.md#d96)). The skill opens on
the run header `plumbbob status --run` prints (the range, what is left of it, where the run
ends, its stop, and that grant), then walks the steps the way a typed range is walked,
reading the build skill beside it for the per-step loop
([D99 (one-loop)](decisions.md#d99)). It ends where the range does. A bare range builds its
one step to the pause, where the plan reserved a call. A range that lands its steps lands
each on green and ends on the [stop card](presentation.md#the-stop-card): the review of the
whole range, its readout measured across the steps, and every open park in the lean table
([D100 (stop-card)](decisions.md#d100), [D112 (lean-table)](decisions.md#d112)). One reply
settles the card: `looks good` records the review and every lean through `plumbbob harvest`,
a change is answered in the model's words and closed on the reminder, a question changes
nothing, and `/plumbbob:run` records it and runs the next range (`/plumbbob:finish`
does the same at the last). Typed while a step waits at its pause, a run is that pause's
`looks good`, then carries on through the rest of the step's range. It refuses, naming the
move that unblocks it, a plan without ranges, a range that has landed or does not exist, a
step in flight outside the range typed, and an open spike
([D97 (run-refuses)](decisions.md#d97)). The guide to the run, three runs walked through
and then the same plan driven by hand beside them, is [`runs.md`](runs.md).

### build

The bundled executor: the default engine, not the only one. It's **swappable**:
implement a step any other way and run `/plumbbob:verify` instead. Fired bare it picks the next undone step (a number jumps); it reads
the step's proof, seam, Decisions, and Constraints, goes in-flight
(`plumbbob build <n>`), implements *only that step*, then carries straight through the
verify tick to the pause. When the step is [bound to agents](#the-harness-slots) it runs
the `before`-slot ones for context, delegates the diff to a `build`-slot agent if one is
bound, and fires an agent mid-build when a manifest's `when` prose calls for it. `--auto`
lets the agent self-approve and chain step after step until the plan is done, halting the
moment a check goes red, the self-review finds a mismatch, or a bound agent returns
`blocked`/`drift`, and at each bare range's pause, a call the plan reserves for you
([D94 (auto-and-stops)](decisions.md#d94)). A step range like `1-3` is a bounded `--auto`: it self-approves and
lands steps 1 through 3, then ends on step 3's checkpoint block. A range may also list its
steps (`20,5-9`): it lands exactly the steps it names, walked in build order from its first
undone one, and halts before any step it does not name
([D91 (step-list-grants)](decisions.md#d91)). When the plan carries build ranges, the card
names the run to type on the range line beneath Next Up, and [`/plumbbob:run`](#run) is the
move that walks one; `/plumbbob:build` stays the granular one. A range landed by a typed
`/plumbbob:build 2-3` ends on the boundary where its last step lands, whose state table
carries a `Stop` row saying why the build stops there, relayed with the rest of the
checkpoint's block; a bare range's pause is its stop, so the recommendation there speaks to the plan's
call. At a pause (the default
path, or a halt on a red check or a mismatch) it writes its judgment into `.plumbbob/detail.md`,
runs `plumbbob handoff`, and pastes the block; you reply with one of the moves the block
names: `looks good`, `expand`, a direction, `revert`, and a fifth inside a range that lands
its steps with more still ahead, `/plumbbob:run`, which rides second. On `looks good` the
checkpoint prints the boundary block for it to relay. An `expand`, or a direction, is
answered in the model's own words above one line pointing back at the step, since a card
shows once and every later turn at it is a reply
([D110 (reply-after-the-card)](decisions.md#d110)), and `show the pause` has the skill run
`plumbbob handoff --full` to bring it back. With a stored reach the Readout's `seam` row
prints as `plumb`, the diff split into seam, reach, and out
([the reach](reach.md#the-plumb-row)), and what a bound agent saved to look at shows as
links beneath the Readout ([D157 (evidence-is-shown)](decisions.md#d157)). A red proof
halts `--auto` and a range the way a red check does
([D154 (red-proof-holds)](decisions.md#d154)). While a
run's stop card waits for its reply, `plumbbob build` enters no step, since the step's
pause would write over the range's review in `.plumbbob/detail.md`; the skill relays the
refusal, which names the reply that records the card, and ends the turn
([D103 (stop-latched)](decisions.md#d103)).

### verify

The tick itself, executor-agnostic: run the heavy gate (`plumbbob check`), self-review the
diff against proof / Decisions / Constraints, validate the proof with evidence,
**PAUSE** for your approval, and only then checkpoint (`plumbbob checkpoint`: run the
proof's command when it opens on one, commit, record the SHA, flip the step to `[x]`). Any `after`-slot [agents](#the-harness-slots)
run here too, as **advisory input** to the self-review; checkride gates, they never do.
It reads the *diff, not the author*: a step you wrote by hand or vibed in another harness
verifies exactly like a `/plumbbob:build` step. The pause it reaches is the same block,
rendered the same way, `plumb` row and evidence links included, and the one file it writes
is the detail file, never the diff under review.

### park

Captures a mid-build "ooh, what if" without chasing it. Give it the idea inline or fire it
bare to use the one you just raised; it composes a single tidy, tagged line, shows it for
a quick OK, then appends it via `plumbbob park`, never by editing the file itself, and
relays the verb's two lines: the capture, and the pointer back at the step in flight. The
step stays protected; the list gets triaged later by `/plumbbob:harvest`. A question from
the plan is deferred, not parked: `leave Q3 until the latency numbers are in` has the skill
run `plumbbob defer` in place of the park, so the card counts it apart from the calls still
owed; a park that names a question still open draws the verb's advisory, which names
`plumbbob defer` as the remedy, and whether to defer it is your call
([D123 (defer-records)](decisions.md#d123)).

### order

A step keeps its number for life, so once `/plumbbob:step` or `/plumbbob:refine` appends a
step that has to land before an existing one, the sequence to build them stops being the
numbering (`4, 7, 8, 5, 10, 6`) and used to live in your head. Give it the full sequence
(numbers and spans, with or without a space after each comma, such as `1, 6, 2-4, 7, 5`)
or a relative one ("7 and 8 before 5"); it composes every undone step in order, shows it
for a quick OK, then writes it by shelling `plumbbob order`, never by editing `intent.md`.
The `## Build order` line it writes is what the dashboard's `← next`, a bare
`/plumbbob:build`, `checkpoint`'s fallback, and the card's Next Up all follow, and the card's
Order row reminds you of the next five whenever the sequence departs from the numbering. `--reset` drops the line. When the plan carries build ranges, the verb re-cuts
them to follow the sequence, so a run typed next walks what the new order put in its range,
and its ending names each range it re-cut and any it left for `/plumbbob:refine`
([D109 (ranges-follow-the-order)](decisions.md#d109)). Step, refine, and harvest shell the
same verb when they add a step, so you rarely need to fire this yourself.

### status

The orientation move: a thin trigger for `plumbbob status`. Prints the dashboard (title,
phase, the step list with the next step's proof, seam, `like:` files, and advisory model
recommendation, a `research predates …` row when the plan's research has aged, last
checkpoint, the build order when it departs from the numbering,
the build ranges when the plan has them, `parked 2 of 7 open`, and the open questions
counted apart, `open questions 1 to answer, 2 deferred`)
and names the single next move, which is the run when the next step sits in a range. The model line is the plan's suggestion of the smallest model that can carry
the next step: switch before building, or ignore it; guidance, never a gate. Read-only;
fire it any time you lose the thread.

### harvest

Triage, at a **boundary** only, never mid-step. Walks the park list and proposes exactly
one class per item: **blocker** (the plan was wrong; fold into intent and handle now),
**tangent** (different, not clearly better: the default; defer or kill), or **pivot
signal** (the approach is wrong; stop and replan). It proposes every class at once, so one
reply settles the list: you call each one, changing any lean before you approve. Confirmed
items are recorded through `plumbbob harvest`, under `## Harvest`, after `plumbbob handoff
--harvest` shows every proposal in the lean table, and a confirmed blocker is
folded into `intent.md`, with a `plumbbob export` after the fold when the build has a
`plan.json`; when it becomes a step, `plumbbob order` places it in the
[build order](#order) and files it into the build range still to come that the order puts it
in. A
range's stop is the boundary that matters most: no harvest runs between the steps inside a
range, so the parks pile up, and a run's stop card carries their harvest itself, each park
a row of the lean table under its `P3` handle ([D105 (park-handles)](decisions.md#d105)). Fire
`/plumbbob:harvest` outside a run's stop: between steps, or after a range a typed
`/plumbbob:build` landed. While a stop card waits it refuses and points at the card's own
reply, because writing its detail file would overwrite the range's review.

### finish

The close-out. A last range's stop card still waiting for its reply is recorded first, the
way `looks good` would record it, so its review reaches the Log
([D102 (settle-in-one-reply)](decisions.md#d102)). Then it writes `report.md` into the
build folder (what shipped, the decisions and why, how parked items were classified, the
deferred tangents) and runs `plumbbob finish` for the final commit and the control-state
clear. Report by default, no gate; the tracked
build folder stays put and rides the branch into the PR.

## The harness slots

Five of the loop skills know about **user-authored agents**: any executable that speaks
plumbbob's subprocess envelope (the contract for authors is [`agents.md`](agents.md)). A build
opts in by carrying a `harness.json`
beside its `intent.md`, binding agents to a step's three lifecycle slots:

- **`before`**: runs at build time before you write code; its envelope is *context in*.
- **`build`**: authors the step's diff in your place (still verified the same way, [D3 (author-blind-executor)](decisions.md#d3)).
- **`after`**: runs at the verify pause as *advisory* review; it informs, it never gates.

`/plumbbob:plan` authors the bindings at plan time and `/plumbbob:step` sharpens them just-in-time;
both keep the file **bindings + prose only, never a conditional** ([C3 (bindings-not-logic)](decisions.md#c3)). The file says
*which* agent, by name or by a `./` path to an agent kept in the repo
([D160 (path-bindings)](decisions.md#d160)); a name resolves through the project, personal,
and built-in tiers, in that order ([D159 (builtin-tier)](decisions.md#d159)). *When* to fire one mid-build is judgment the host model makes by reading
each manifest's `when` prose and a step's `note`. `/plumbbob:build` runs the `before`/`build`
slots, `/plumbbob:verify` runs `after`, and `/plumbbob:run` drives both across a range; each
surfaces a non-`done` envelope by its status:
`blocked` (the agent couldn't finish: surface its notes, unblock, re-run) or `drift` (the
plan no longer matches reality: repair it with `/plumbbob:refine` first). No agent can advance
the loop: checkride gates and the human is the clock, by construction. The full contract
for authors lives in [`agents.md`](agents.md); `plumbbob status` lists a build's bindings.

## The power moves

### refine

Keeps `intent.md` honest, in two modes. **Attack**: a cold, adversarial read of the Frame
and Decisions that surfaces holes as **Open questions** (an opener, a `*plain:*` line, and
a `*lean:*` line), never as Decisions,
because resolving a hole is your call. **Repair**: when the plan has drifted from what the
code actually does, it proposes the edits that bring it back, before/after, written only
on your approval, a step it adds placed through `plumbbob order`, which files it into a build
range, and a range the order cannot settle re-cut by hand; `/plumbbob:refine ranges` re-cuts
the whole section on request. Where `/plumbbob:step`
sharpens one step, refine works the whole plan. An attack ends on the open questions as
one table (`plumbbob status --questions`), each row the question, why it matters, and the
lean, so one reply (`yes to all leans`, or `yes to all leans except Q3: …`) settles them,
and `defer Q3 until …` leaves one to the work, listed beneath the table.
The plan pause's cold read is refine's tip: it surfaces the worst hole and names refine
for the rest, so the full attack stays optional and arrives when the read says it would
pay. Refine is where the real adversary looks; the cold read is an estimate.

Refine writes `intent.md`, `research.md` on a restamp you agreed to, and
`.plumbbob/detail.md` at the plan pause, and nothing else. While the plan is not yet
decided, the card's recommendation is a read of the plan as it was, so once its edits are
written refine reads the plan cold as it now stands, overwrites the detail file in the plan
skill's shape (`# Detail · Plan · <title>`, three numbered findings at most,
`## Recommendation` last), and ends the turn on `plumbbob handoff --plan`'s block.

When the dashboard carries a `research predates a lockfile change: …` row, or a
`research predates a dependency change: …` one, refine offers to
run the ecosystem lens again against what moved and restamp `research.md`
([the research pass](research.md#the-staleness-row)). It is an offer; the row gates nothing.

### revert

The undo: a human-triggered driver for `plumbbob revert`. Resets `--hard` to the last
recorded checkpoint (or `--to <step>`, or the baseline as fallback), snapshotting the
build folder across the reset so park lines and intent edits survive. Untracked files
inside the seam are removed; everything outside it is left alone. To drop the step
while keeping its work, reach for [`abandon`](#abandon) instead.

### abandon

The third exit from an in-flight step. [`verify`](#verify) lands the step and
[`revert`](#revert) destroys its work; `/plumbbob:abandon` (a driver for `plumbbob
abandon`) drops the attempt and keeps the working-tree diff exactly where it is
([D79 (abandon-keeps-work)](decisions.md#d79)). It clears only the in-flight markers and
appends an abandon line to the build log: no reset, no commit, no edit to the plan, so
the step keeps its `[ ]` and stays re-buildable, with the diff yours to keep, rework, or
commit by hand. A step exit is a boundary crossing, so it honors the same approval latch
as `checkpoint`.

### spike

For a genuine fork the plan can't settle on paper: `/plumbbob:spike <slug>` opens a throwaway
sibling worktree and branch per option (`spike/<slug>-a`, `-b` by default) outside the
repo; `/plumbbob:spike done` tears them all down. Either way a spike leaves a durable
report: opening one scaffolds `spike-NN-<slug>.md` in the build folder from
`templates/spike-report.md`, and `/plumbbob:spike report <slug>` scaffolds the report alone,
with no worktrees, for a planned step titled `spike: …`, where the increment is the
experiment. The deliverable is the **verdict**: the report's Findings and Verdict, which
close a spike step, and the call recorded back in `intent.md`, never the spike code.

### recover

For when the dashboard and reality disagree: a driver for `plumbbob recover`. It reads the
session's own state as a set and says whether it is telling the truth: does the active-build
cursor still point at a build that exists (one that doesn't makes `status` render an *empty
dashboard* rather than refuse), is the phase readable (a spike and a step both in flight, or
a step number the plan no longer contains), and is anything left over from a step that never
finished (an orphaned agent handoff ledger, a stranded latch stamp, a self-approval grant
nothing will clear). Those are what a crash, a lost context window, or a build switched away
mid-step leave behind.

It reports by default and repairs only when you ask: `/plumbbob:recover --fix` rewrites the
stale untracked control files and nothing else: no intent, no build log, no checkpoints, no
git. Leftover spike worktrees are named with their removal commands but never deleted, since
they sit outside the repo and may hold the only copy of what the spike learned. Recovering
reconciles bookkeeping; it never restores lost work (that is [`revert`](#revert), and it is
destructive by design).

## Install

### setup

Readies a repo that has never used plumbbob for its first `/plumbbob:plan` (a thin driver
for `plumbbob setup`). It adds only what is missing: the `.plumbbob/` folder, a
`settings.json` seeded as `{}`, and the `info/exclude` lines that keep the control files
(`STATE`, `TURN`, `PROMPT`, `RELAY`, each build's evidence folder, and the rest) out of git. An existing folder, settings
file, or exclude line is left as it is, so a second run adds nothing and says so. It opens
no session; `/plumbbob:plan` does that ([D126 (setup-before-start)](decisions.md#d126)).

### doctor

Diagnoses the install from inside a session (a thin trigger for `plumbbob doctor`): is the
plugin linked, are the skills and all four hooks present, is there a marketplace/skills-dir
collision, does the repo carry a legacy sidecar, is the repo set up for a first build, and
how the check gate will resolve. A repo-setup gap is a `○` warning, never a failure, since
a repo set up by hand can be as ready as one `/plumbbob:setup` touched. Its reach section
says whether `atis` is on PATH for [the reach](reach.md); atis is optional, so a missing
one is a `○` line too. On a
**marketplace** install this is the only way to reach `doctor` (the CLI is on PATH only
inside a session).

---

*The narrative version of the loop is [`happy-path.md`](happy-path.md); the methods behind
each skill are in [`techniques.md`](techniques.md); the CLI verbs these skills shell out
to are in [`cli-reference.md`](cli-reference.md).*
