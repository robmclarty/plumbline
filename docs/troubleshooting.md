# Troubleshooting

Most problems are install/linking issues with a one-line fix, and the CLI usually tells
you the fix itself. **Start here:**

```sh
plumbbob doctor
```

`doctor` is read-only and understands **both install paths**. It checks that the skills-dir
link resolves to a package carrying the manifest, the skills, and `hooks/hooks.json` with its
four events; it also accepts a **marketplace-only** install as a passing state, flags a
double-install **collision** when both are present, and prints the exact `→ fix` for anything
broken. Run it first whenever a `/plumbbob:*` skill misbehaves.

**Where to run it.** A terminal `plumbbob doctor` works only for the **global / skills-dir**
install (`npm i -g plumbbob`). A **marketplace** plugin puts the CLI on PATH *only inside a
Claude Code session* (via its `bin/` shims), so there is no terminal `plumbbob`: run
**`/plumbbob:doctor`** in-session instead (or just ask Claude to run `plumbbob doctor`). If
no `/plumbbob:*` skill loads at all, that is a plugin-not-loaded problem `doctor` cannot
reach: check the `/plugin` UI and `/reload-plugins`.

## Install and linking

### A `/plumbbob:*` skill opens with an empty dashboard: a dangling cursor, not a missing link

**Cause.** A skill that opens at all was loaded, so the link is sound. The dashboard is
empty because the active-build cursor in `.plumbbob/STATE` names a build folder that is
gone. **Fix.** `plumbbob recover`, under
[Sessions and state](#status-shows-an-empty-dashboard-for-a-build-you-know-you-wrote). When
no `/plumbbob:*` skill opens at all, read the next entry.

### The skills do not appear at all after installing

**Cause.** No plugin is linked, or Claude Code has not rescanned `~/.claude/skills/` since
the link was made: it reads the folder at startup. **Fix.** Run `plumbbob doctor`; if it
reports "not linked," install the [`agent-tools`](https://github.com/robmclarty/agent-tools)
marketplace plugin (`/plugin install plumbbob@robmclarty`) or run `plumbbob init`. Then
**restart Claude Code or run `/reload-plugins`**; the link is live but the plugin list is
cached until a reload.

### A skill prints "plumbbob CLI not on PATH in this session"

**Cause.** The skills shell a bare `plumbbob`, so the CLI must be on your `PATH`; the notice
itself names the fix for each install path. **Fix.**
The **marketplace plugin** puts `plumbbob` (and `pb`) on PATH via its `bin/` shims whenever
the plugin is enabled; confirm it is installed and enabled. For the **skills-dir/global**
install, `npm i -g plumbbob` (it also installs a `pb` shorthand), then `plumbbob init`.
Confirm with `which plumbbob`.

### `plumbbob init` refuses: "a marketplace plumbbob plugin is already installed"

**Cause.** A marketplace plumbbob plugin already provides the skills and the CLI, so linking
the skills-dir plugin too would register a *second* plugin named `plumbbob`; the two fight
over the `/plumbbob:*` namespace and skills can drop to flat names like `/status`. **Fix.**
Keep one. Stay on the marketplace plugin (it needs no `init`), or remove it
(`/plugin uninstall plumbbob@robmclarty`) and re-run `plumbbob init`. `--force` overrides
the guard if you truly want both. `plumbbob doctor` reports the same collision when both are
already present; apply its `→ fix`.

### `plumbbob init` says the path "already exists and is not a plumbbob link"

**Cause.** Something else occupies `~/.claude/skills/plumbbob` (a real directory, or a link
to elsewhere). **Fix.** Move or remove that path, then re-run `plumbbob init`. (`init`
refuses to clobber a non-plumbbob path.)

### `plumbbob init --uninstall` leaves the directory in place

**Cause.** The path is a real directory, not a plumbbob symlink, so `--uninstall` will not
delete it (it never destroys non-link data). **Fix.** Remove it by hand if you are sure.

### Skills still misbehave after a clean `doctor`

**Fix.** Restart Claude Code (or `/reload-plugins`). A symlinked plugin stays current
across `npm i -g plumbbob@latest`, but the running editor still caches the plugin list.

## Sessions and state

### An older repo has a flat `.plumbbob/` (a `config` file or `archive/` folder)

**Cause.** The repo was scaffolded by a pre-restructure plumbbob, before builds got their own
tracked `builds/<slug>/` folders. **Fix.** Run `plumbbob doctor` inside the repo; it detects
the legacy flat sidecar and offers the move. `plumbbob doctor --migrate` relocates the archive
entries and the active session into `builds/<slug>/`, turns `config` into `settings.json`, and
**stages** the whole move without committing ([**D31 (doctor-migrate)**](decisions.md#d31)). Review it with `git status` and make
the commit yourself.

### `status` shows `NO ACTIVE SESSION`

**Cause.** This repo holds no `.plumbbob/STATE`: install scope is not session scope.
**Fix.** Start a session here: `/plumbbob:plan` (or `plumbbob start "<goal>"`). Sessions are
**per-project**: each repo gets its own `.plumbbob/` sidecar.

### `start` refuses with "the working tree is dirty"

**Cause.** `start` records a clean baseline commit ([**D22 (clean-baseline)**](decisions.md#d22)). **Fix.** Commit or stash
first, or run `plumbbob start --allow-dirty "<title>"` to record the current HEAD as the
baseline, but a later revert-to-baseline will then discard the uncommitted work.

### `start` refuses with "no commits yet" or "not a git repository"

**Cause.** `start` needs a repo with a baseline commit to anchor checkpoints. **Fix.**
`git init` if needed, then make an initial commit, then `plumbbob start`.

### `start` refuses with "a session is already active here"

**Cause.** A `.plumbbob/` session already exists in this repo. **Fix.** Close it with
`/plumbbob:finish` before starting another, or continue the existing one (`/plumbbob:status`).
If `status` shows a build you do not recognize (or an empty one you know you filled in),
the cursor may be pointing at a build folder that is gone; run `plumbbob recover` (below).

### `status` shows an empty dashboard for a build you know you wrote

**Cause.** The active-build cursor in `.plumbbob/STATE` names a build folder that no longer
exists: deleted, renamed, or left behind on another branch. Every read comes back empty, so
the dashboard renders as a fresh untitled build instead of refusing. **Fix.** Run
`plumbbob recover` (or `/plumbbob:recover`): it names the dangling cursor and, when exactly
one build survives, `plumbbob recover --fix` re-points at it. With several, pick the one you
meant with `plumbbob use <slug>`.

### The session state looks wrong after a crash, a context loss, or a build switch

**Cause.** The control plane is a set of small untracked marker files, and a session that
ended abruptly can leave them disagreeing: a step marked in flight that the plan no longer
contains (a `/plumbbob:refine` rewrote `## Steps` underneath it), a spike and a step both
marked at once, an agent handoff ledger left over from a step that never landed, or a latch
stamp stranded at the boundary by a `revert`. **Fix.** `plumbbob recover` reports each one
with its consequence; `plumbbob recover --fix` repairs the ones that need no judgment. It
touches only untracked control files (never intent, the build log, the checkpoints ledger,
or git), and it is not a rewind: discarding a half-done step is still `/plumbbob:revert`,
and dropping one while keeping its work in the tree is `/plumbbob:abandon`.

### `/plumbbob:park` or `/plumbbob:harvest` refuses

**Cause.** Both need an active session, and `harvest` runs only at a **boundary**. **Fix.**
Park works any time the session is live; start a session first if there is none. Harvest
refuses mid-step (a step in flight): finish the step with `/plumbbob:verify` first, then
harvest from the boundary. It also refuses while a run's stop card waits for its reply,
since the card carries its own harvest and writing a second detail file would overwrite
the range's review: answer the card instead (`looks good`, or `make P3 a tangent` first).

## The build loop and checks

### `checkpoint` refuses: "no human turn since this step began"

**Cause.** The approval latch ([**D64 (approval-latch)**](decisions.md#d64)). The step was
entered and the checkpoint attempted in the same turn, which is exactly what a model does
when it builds a step and tries to land it without stopping; the refusal *is* the pause.
**Fix.** Nothing to fix. Read the pause block, reply (`looks good`, a question, or a
direction), and the checkpoint lands on that next turn.

By hand the latch reads differently. The skills shell out to the CLI, so in the loop you
rarely type it. It is a first-class path on its own: every verb runs from a terminal, and a
few (`use`, `handoff`, `defer`, `check`, `agent`) have no skill of their own.
[`cli-only.md`](cli-only.md) drives one build that way. Until the turn hook has ever ticked
`TURN` in a repo, the ledger is dormant and the latch stands down. Once it has, `build`
stamps `TICK`, and a terminal `checkpoint` with piped stdin refuses until a prompt ticks
`TURN` again; one typed at a TTY passes, since a human at the keyboard is their own
approval, and `plumbbob turn` records a human turn by hand. `plumbbob doctor` prints which
state the ledger is in.

### The pause shows no `check` row and no `looks good` move

**Cause.** The readout's `check` row is measured from `.check/summary.json`, which every
gate run leaves behind (checkride's own, or the one-check summary a configured `"check"`
command writes beside its captured output), and the Your Call block withholds `looks good`
when no measured green exists to approve on. No row means no run left a summary: the gate
itself broke (exit 2) before it could, or no check has run in this repo yet. **Fix.** Repair
the gate if it broke (below), or run `plumbbob check`; the next `handoff` measures the row
from it.

### A reply at a pause shows only its `Next Up` line

**Cause.** Some clients fold text written before a tool call once the call follows it
(Zed does, through the Claude agent bridge), so a reply written first and closed by a
`plumbbob handoff` run after it reaches the human as the line alone (in GitHub
issues #12 and #13). Since 0.13.7 the turn hook asks for every tool call before the reply,
and the relay check holds a turn whose reply stood above one
([**D121 (reply-after-the-tools)**](decisions.md#d121)); since 0.13.10 it reads the turn from
the last prompt typed when the host sends no `prompt_id`. An older plugin still asks for the
reply first, or holds nothing on such a host. The hold also needs the Claude Code the host
runs to keep it: 2.1.163 is the first to keep a `Stop` hook's `additionalContext`, and it
sends no `prompt_id`. Zed's agent bridge carries a Claude Code of its own, so an old bridge
can be several releases behind the terminal's.
**Fix.** Run `plumbbob --version` in the session; below 0.13.10, update the plugin:

```sh
claude plugin marketplace update robmclarty
claude plugin update plumbbob@robmclarty
```

Claude Code leaves auto-update off for a marketplace you add yourself, so turn it on for
`robmclarty` under `/plugin`'s Marketplaces tab, or the next release stalls the same way.
In Zed, keep `agent_servers.claude-acp` at `"type": "registry"`, which tracks the current
bridge.

### `/plumbbob:next` prints the dashboard and no choices

**Cause.** The choices are drawn by the host's question control, and the host has none:
a headless run, Cursor, or a Zed whose Claude agent bridge predates form questions (the
bridge turns the question into a form only when the editor says it can draw one). The
skill then relays `plumbbob status`, which names the same next move
([**D128 (one-door)**](decisions.md#d128)). **Fix.** None is needed in a terminal Claude
Code. In Zed, keep `agent_servers.claude-acp` at `"type": "registry"` so the bridge is
current, and update Zed itself. The same cause leaves the open questions as a table to
answer in a reply, and a run without its steps on the task list; both are the build
working as it always has.

### A choice in `/plumbbob:next` says to type something

**Cause.** By design. A move that lands a step, records a stop card, starts a run,
finishes the build, or discards work is made by a typed prompt alone, since the approval
latch and a run's grant count typed prompts and nothing else
([**D64 (approval-latch)**](decisions.md#d64)). **Fix.** Type what the choice names:
`looks good`, `/plumbbob:run`, `/plumbbob:finish`. In an editor running `plumbbob acp`,
the buttons under a card can send its approval for you
([**D172 (click-is-a-turn)**](decisions.md#d172)); a run or a finish is typed there too.

### `checkpoint` (or `verify`) refuses because the check is red

**Cause.** The heavy gate failed; the tick refuses to checkpoint on red ([**D16 (check-plus-self-review)**](decisions.md#d16)). **Fix.**
Read the failing slots the gate printed; each names its raw output under `.check/`
(canonical index: `.check/summary.json`); fix the failure, and re-run. Red means stop,
not pause: there is nothing to approve until it is green. Narrow the loop while
iterating: `plumbbob check --bail --only types,lint`.

### `checkpoint` refuses because the proof is red

**Cause.** The step's `- proof:` line opens on a command in backticks, and `checkpoint`
ran it behind the green gate and it exited non-zero. Nothing was recorded: no commit, no
ledger line, no flipped box. **Fix.** Read the command's output in `.check/proof.txt`, fix
the code, and checkpoint again. When the opening code span was never meant as a command
(a file path, a function call), the proof is a manual one written in the command's place:
reword the line so it opens on words, and the checkpoint runs nothing.

### The check gate refuses with "found nothing to check"

**Cause.** No `check` setting is configured, so the gate is checkride ([**D24 (configurable-check)**](decisions.md#d24)/[**D32 (checkride-gate)**](decisions.md#d32)),
and checkride detected no tool configs in this repo; an all-slots-skipped run refuses
rather than passing vacuously. **Fix.** Either give checkride something to check (a
`tsconfig.json`, a `vitest.config.ts`, a `checkride.config.json` custom check, …) or set
the `"check"` key in `.plumbbob/settings.json` to your own command (for example
`"check": "npm test"`). `plumbbob doctor` prints the slot/adapter table. `start` prints
the same warning the moment a session opens in such a repo, so the first place to set the
key is while you are still planning.

### The check exits 2: "the gate itself broke"

**Cause.** Checkride couldn't run at all: usually a malformed
`checkride.config.json` ([**D32 (checkride-gate)**](decisions.md#d32)). This is a harness failure, not a code failure; both
block. **Fix.** Repair the config (or set a `"check"` override) and re-run.

### The heavy check runs the wrong command

**Cause.** A `"check"` key in the settings ladder overrides checkride and is spawned
verbatim ([**D24 (configurable-check)**](decisions.md#d24)); `start` seeds `settings.json` as
`{}`, so with no key the gate is checkride. **Fix.** Set the `"check"` key in `.plumbbob/settings.json` to your
command (for example `"check": "npm test"`), remove it to gate through checkride, or override it
per-worktree in `settings.local.json` ([**D27 (settings-ladder)**](decisions.md#d27)). The command is run in the repo root via
a shell.

### `build` refuses with "build needs a step number" or a seam error

**Cause.** `build <n>` could not find step `n`, or the step's seam is unparseable. **Fix.**
Make sure `## Steps` has the step in the standard format with a `- seam:` line of exact
paths or `dir/` grants, never a glob ([**D23 (no-glob-seams)**](decisions.md#d23)). Sharpen it with `/plumbbob:step`, then
build again.

## Runs and stop cards

### `/plumbbob:run` builds nothing and names another move

**Cause.** The run names nothing it can walk, so it printed no run header and the hook
minted no grant ([**D97 (run-refuses)**](decisions.md#d97)): the plan has no ranges, no
range names the next step, the range is flagged, it has landed, the plan has no range by
that number, the run named a span of ranges, a step is in flight outside the range, or a
spike is open. **Fix.** Type the move the refusal quotes from the dashboard's `next →`
line. Every refusal and its move are tabled in
[`runs.md`](runs.md#when-a-run-refuses-and-when-it-halts).

### The run header reads `grant: none`, and the run stops without building

**Cause.** The range lands its steps, but the turn hook minted nothing for it: the
plugin's hook is older than the run, or the prompt that reached the skill was not a typed
`/plumbbob:run`. With no grant, no step could land without a pause, so the skill reports it
rather than walk ([**D96 (plan-names-the-grant)**](decisions.md#d96)). **Fix.** Update the
plugin and `/reload-plugins`, then type `/plumbbob:run` in full. To land the range now,
type its own command from the plan's `## Build ranges` (`/plumbbob:build 2-3`). Never
write a grant into a control or settings file to get past it; the latch ignores one the
model wrote ([**D67 (auto-not-a-grant)**](decisions.md#d67)).

### The run header reads `unlike the run`

**Cause.** The hook minted its grant from the plan as it stood at your keystroke, and the
run now resolves a different set of steps. Typed at a stop card, the run's record folded a
blocker that added or moved a step in the range it would walk, after the grant was minted;
or the host never passed the range number you typed through to the skill. **Fix.** After a
record, the run ends there, and the record's range line beneath Next Up names the re-cut run:
type `/plumbbob:run` again. When the number was lost, the run walks exactly the steps the
grant names and says so in one line, so nothing needs fixing.

### `build` refuses: "no step entered (range 2 of 3's stop card is waiting for its reply)"

**Cause.** A run's stop card has not had its reply, and the step's pause would write over
the range's review in `.plumbbob/detail.md` before anything recorded it
([**D103 (stop-latched)**](decisions.md#d103)). **Fix.** Reply to the card: `looks good`
records it, `/plumbbob:run` records it and runs the next range, and on the plan's last
range `/plumbbob:finish` records it and writes the report. In a session without the card
on screen, `show the stop` brings it back.

### `harvest` refuses: "range 2 of 3's stop not recorded"

**Cause.** The stop's record is latched ([**D103 (stop-latched)**](decisions.md#d103)), and
the parenthetical names the rule that held it. **Fix.** By the parenthetical:

| The parenthetical | What happened | The fix |
| --- | --- | --- |
| `its card printed this turn` | the model tried to record the card it had just shown | end the turn on the card; your reply records it |
| `no stop card showed it` | the detail file changed since the card rendered, or no card rendered | `plumbbob handoff --stop`, then end the turn on the card |
| `step 9 is open again` | a step of the range landed and was later cleared | land it, then `plumbbob handoff --stop --full` |
| `step 13 joined it after it landed` | a confirmed blocker was folded into the range the card reviews | move the step to a range still to come, or a bare range of its own, leave the detail file alone, and run `plumbbob harvest` again |
| `P9 is not in the list` | a proposal names a park the list lacks, or a class other than blocker, tangent, or pivot | fix the Harvest proposals in `.plumbbob/detail.md` |

### A range row reads `⚠ needs a re-cut`

**Cause.** The plan outgrew the range: it names a step the plan lacks, two ranges name one
step, or the build order puts a step from outside it between two of its own. A step no
range names gets a `⚠` row of its own at the block's end. `plumbbob order` re-cuts a range
wherever the build order settles which steps it holds
([**D109 (ranges-follow-the-order)**](decisions.md#d109)), so a row that stays is one the
order could not settle: two re-cuts that would move as few steps, a step no range may take,
a hand edit made after the order was written, or a drift no sequence settles. Only you know
where its stop belongs then ([**D92 (build-ranges)**](decisions.md#d92)). **Fix.**
`/plumbbob:refine ranges` re-cuts the section by the plan's own rule; when a hand edit put a
range out of step with the order, writing the order again with `plumbbob order` re-cuts what
the order settles. A run refuses a flagged range until the row is gone, and `plumbbob order`
names each range it left for you beneath its ending.

## Agents

### `doctor` shows a `✗` or `○` row ending in `(path)`

**Cause.** A slot in the active build's `harness.json`, or in the settings `agents` key,
binds an agent by path, and the path does not resolve to a directory holding a valid
`agent.json` ([**D160 (path-bindings)**](decisions.md#d160)). The row ends by saying which
file binds it and what a run will do. A `✗` row is a `./` or `../` path: the mistake is in
a tracked file, so `agent run` refuses the binding and the batch exits 1. A `○` row is a
`~/` or absolute path: it names a place on one machine, so a run warns and skips it.
**Fix.** For a `✗` row, correct the path, restore the agent's directory, or repair its
`agent.json`; a `../` path, and a `./` path that a `..` segment or a symlink carries out of
the repo, has to be rewritten to stay inside it. For a `○` row, install the agent at that
path, or leave it, since the loop works without it.

### An agent run takes five seconds to end after Ctrl-C or a timeout

**Cause.** A stop sends the agent's process group SIGTERM and waits up to 5 seconds
before SIGKILL ([**D161 (graceful-agent-stop)**](decisions.md#d161)). The run ends as soon
as the group is empty, so a full 5 seconds means something the agent started ignored the
signal. **Fix.** Have the agent trap TERM and close what it opened, and it ends at once.
A second Ctrl-C skips the rest of the wait.

### A process an agent started is gone once the agent exits

**Cause.** When an agent exits, PlumbBob stops whatever is still running in the agent's
process group, the same way it stops a timed-out agent
([**D161 (graceful-agent-stop)**](decisions.md#d161)). An app server left in the
background would otherwise outlive the run with nobody to close it. **Fix.** If the
process is meant to stay up, start it in a session of its own, so it is outside the
agent's group.

## The hooks

### A raw `git commit` asks for permission while a step is in flight

**Cause.** The PreToolUse hook (`hooks/pre-bash-commit.sh`) watches Bash for a `git commit`
while a step is in flight and turns it into a permission question whose reason reads
`plumbbob: a step is in flight — checkpoint owns the landing. Approve only if you asked for this commit.`
It asks and never denies: the human decides, and the commit stays yours
([**D66 (oob-commits-surfaced)**](decisions.md#d66)). `checkpoint`'s own commit never passes
through hooks, so landing a step never trips it, and with no `STEP` marker it is silent.
**Fix.** Nothing is broken. Decline unless you asked for the commit, and land the step
through `/plumbbob:verify` (or `plumbbob checkpoint`), which commits under the latch. A commit
you did approve lands outside the ledger, and `status` notes it in one neutral line, never
undone. A command that only mentions the words (a grep, an echoed sentence, a `--body`
heredoc) is stripped before matching, so the question seldom comes when no commit is meant.

### No light feedback appears after edits

The `post-edit` hook is intentionally quiet, and several conditions make it a no-op, all
by design ([**D25 (light-then-heavy)**](decisions.md#d25)):

- **No active build.** The hook is gated on a non-empty `.plumbbob/STATE` (its content is the
  active-build cursor): with no cursor (no session, or a `--local` session, whose `STATE` is
  empty), the repo behaves like plain Claude Code. Start a (tracked) session to enable it.
- **Tools absent.** It runs `oxlint` and `ast-grep` from the repo's `node_modules/.bin`; if
  they are not installed there, it silently skips them.
- **Non-source file.** It only inspects `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, and `.cjs`
  files, and only if the path still exists.
- **Clean file.** If the file-scoped check passes, there is nothing to report. It never
  blocks an edit and always exits 0.

## Building and publishing

### `npm pack` or `npm publish` aborts with `EBADDEVENGINES`

**Cause.** `devEngines` pins the repo's package manager to pnpm, so `npm pack`, `npm
publish`, or `npm install` run *inside this repo* with plain npm abort. **Fix.** Use pnpm
for repo-local work (`pnpm install`, `pnpm pack`, publish via pnpm). Consumers are
unaffected: `npm i -g plumbbob` ignores `devEngines` (it is dev-scoped to this package).

## Spikes and revert

### `spike` refuses to start

**Cause.** Spikes start from a settled boundary ([**D18 (spike-lifecycle)**](decisions.md#d18)), not while a step is in flight.
**Fix.** If a step is in flight, exit it first: checkpoint it, abandon it (the work stays
in the tree), or revert it. "Already in a spike" → run
`plumbbob spike done` to close the current one.
If a worktree path "already exists," remove it or run `spike done`.

### `spike done` says "no active spike to close" but the worktrees are still there

**Cause.** `spike done` needs the `SPIKE` marker, and several things clear it while the
worktrees live on: `finish` deletes it, `use <other-build>` moves the cursor away from the
build that owns it, and a spike whose second worktree failed to open never wrote it at all.
The worktrees and `spike/*` branches are then unreachable by any verb. **Fix.** Run
`plumbbob recover`; it finds them and prints the exact `git worktree remove` /
`git branch -D` commands. It deliberately does **not** run them: those directories sit
outside the repo and may hold the only copy of what the spike learned, so salvage first,
then remove by hand.

### `revert` says "no checkpoint recorded for step n"

**Cause.** Nothing was checkpointed for that step. **Fix.** Run `plumbbob revert` with no
`--to` to go to the last checkpoint, or `--to <n>` for a step that actually has one;
`/plumbbob:status` lists the last checkpoint. With no step checkpoints at all, revert falls
back to the baseline.

---

*Still stuck? `plumbbob doctor` names the fix for any link problem, and
[`cli-reference.md`](cli-reference.md) documents every verb, flag, and exit code.*
