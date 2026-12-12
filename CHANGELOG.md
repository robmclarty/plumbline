# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.17.5] - 2026-12-11

- **Added:** `plumbbob acp`, a proxy in front of Claude's ACP bridge that serves a build
  to Zed with the cards as buttons. When a turn closes on a pause, a stop or a plan card,
  it asks the editor through a permission request, and a pressed button goes to the agent
  as the person's next prompt, so the latch counts it as it counts a typed reply. The
  buttons are a closed list per card; a run, a finish, a build and a discard stay typed. A
  press counts only for the card on show, from a client with a person at it, and no faster
  than 400 ms. The buttons are a spike until the card's shape and the floor are judged in
  Zed. D172 (click-is-a-turn).
- **Added:** `status --json` carries the card on the table, its text and a hash of what it
  was read from, and offers no approval while the check or the proof is red.
- **Fixed:** the plan card no longer recommends a plan that has changed (#14). After
  `/plumbbob:refine` or a direction at the plan pause, the card kept the cold read of the
  plan as it was. `plumbbob handoff --plan` now dates the read to the plan it read: when
  the plan has changed and `.plumbbob/detail.md` has not, the card ends on
  `**Recommendation**: none current. The cold read predates the last plan change.` and
  keeps the `more details` link, and `plumbbob checkpoint --plan` records the same line in
  the Log. Nothing refuses. D173 (read-dated-to-plan).
- **Changed:** `/plumbbob:refine`, run while the plan waits on its card, writes a fresh
  short cold read over `.plumbbob/detail.md` once its edits are written and ends on the
  plan card, and the plan-pause turn hook says the same for a plain direction. Refine's
  tools gain `Write` and `plumbbob handoff` for it.
- **Changed:** the plan card's `PAUSE` stamp holds three hashes where it held one. A stamp
  an earlier version wrote reads as a fresh cold read and is dated on first sight; a
  session still on an earlier version reads the new stamp as no plan card.
- **Fixed:** a mid-build `plumbbob handoff --plan` printed a step's, a range's or a
  harvest's recommendation under the plan card. A detail file whose header names one of
  those is no read of the plan, and the plan card shows nothing of it.
- **Fixed:** a backtick, a quote or a dollar sign typed after `/plumbbob:build` or
  `/plumbbob:run` stopped the turn at the host's shell check. The turn hook records what
  was typed in `.plumbbob/INVOKED`, and the skills read it through `status --typed`, so
  the text never passes through a shell.
- **Fixed:** two doctor tests failed where `node` resolves to a version manager's shim,
  which refused its config under the test's temporary home.
- **Added:** eval contracts c18 (a step lands through `plumbbob acp` only on a person's
  click; 5/5 over four arms, 1/1 over six) and c19 (a refine at the plan card, and the
  advice on it; 5/5).

## [0.17.4] - 2026-12-03

- **Fixed:** a `looks good` sent at a plan card in a fresh session (a scripted `-p` turn
  from a driver, or one after a restart) approves the plan and builds nothing. The reply
  used to reach the model with no card, no plan skill and no nudge, so it asked what was
  being approved, or built Step 1 with the plan inside that step's commit.
  `plumbbob handoff --plan` now stamps `PAUSE` while the plan is undecided, and the turn
  hook tells the next message it is the plan card's reply: an approval runs
  `plumbbob checkpoint --plan` and enters no step. D171 (plan-reply-on-disk).
- **Changed:** the stamp keeps the hash of the plan the card showed, so a plan edited after
  its card brings the card back before it can be approved, and nothing commits unread.
- **Changed:** `status --json` offers `approve-plan` only once `handoff --plan` has shown
  the card, and its description says it builds nothing. Over a plan edited since, it offers
  a new move, `show-plan` (`show the card`), in its place. While the card waits, either
  move is first and `primary`, ahead of the `run` and `build` the pointer names, a second
  exception to the order D127 (state-as-data) set. A plan whose card showed on an earlier
  version is offered no approval until `plumbbob handoff --plan` runs again.
- **Added:** eval contract c17 (an approval at the plan card, in a fresh session) reads
  both replies: 5/5.

## [0.17.3] - 2026-11-21

- **Added:** an `orchestration` setting, `host` or `off`, says who builds a step once the
  grain has sized it. Under `host`, `status` prints an `orchestration` line, the `plan`
  skill writes a wide step's split as a `- note:`, and the `build` skill hands the slices to
  the host's sub-agents (the Workflow tool at three slices or more), then joins the diff,
  runs the proof and writes the one card itself. The plan card names an undone step whose
  seam holds two slices or more and carries no note. The seam, the proof and the stop do
  not move, no sub-agent can land a step, and with `off` every surface prints what it
  printed before. D167 (host-orchestration).
- **Added:** `examples/agents/crew-builder`, the first example for the `build` slot: a
  fascicle agent that writes candidates for a step's diff inside its seam and keeps one,
  picked by the step's proof command, a judge model, or a critic's loop. Its provider
  (`ollama` by default, or `claude_cli`), flow and limits are read from
  `agentConfig.crew-builder`.
- **Added:** eval contract c16 (a wide step carries its split) measures the `plan` skill
  under `orchestration: host`: 5/5, against 0/10 for the same prompt with the key off.
- **Changed:** a change the human asks for, mid-build or at the pause, is made, even when it
  reaches past the step or the seam. The model takes the lean it would recommend where the
  request leaves a choice open, names any path outside the seam, and may recommend a step
  of its own, but never parks the change in its place. Only an idea raised without asking
  for it now is parked, and a request is still no approval. This reverses 0.17.1, which
  parked such a request. D168 (asked-is-made).
- **Changed:** a plan's Decisions, Constraints and open questions are written
  `- **D1 (slug)**: …` and cited as plain `D1 (slug)`, with no `<a id>` anchor and no link.
  A plan written before keeps its anchors and still parses. D170 (plain-intent).
- **Changed:** the `build` skill reads `auto.md`, `agents.md` and `orchestration.md` from
  beside it, each only on its cue, and its verify-and-pause step is shorter: `SKILL.md` is
  20 kB, from 43. The `plan` skill reads its interview, harness bindings and split rules the
  same way, 29 kB from 34. The skills cite decisions in plain text. D169 (build-on-demand).

## [0.17.2] - 2026-11-20

- **Added:** `contractPaths` in the tracked `settings.json` lists the paths the rest of the
  repo depends on (the shared types, the schemas), each a file or a `dir/` grant, the way a
  seam is written. It is read from that file alone, so a personal overlay cannot narrow it,
  and nothing refuses an edit to one. D164 (contract-paths).
- **Added:** `plumbbob finish` appends a `## Footprint` section to the report, ahead of
  `## Checkpoints`: the contract paths the build touched, how many landed steps a command
  proved, and the size of what they changed. `Contract` renders only when `contractPaths`
  lists something, and it reads the whole build, so a path changed outside a step's commit
  reads `(outside a step)`. The CLI writes every line; a report with no landed step is as
  it was. D166 (finish-footprint).
- **Added:** a `grain` setting, `fine`, `default` or `coarse`, says how coarsely a plan cuts
  its steps. Under `fine` the plan card names a step whose seam lists more than 3 paths;
  under `coarse` it names a step proved in words. `status` prints a `grain` line when it is
  not `default`, and the `plan` skill cuts steps to it. It is guidance: nothing is refused,
  no range moves, and with `default` every surface prints what it printed before. D165
  (grain).
- **Added:** `plumbbob doctor` gains a contract-paths section, printed when `contractPaths`
  lists something. An entry that can never match (a glob, an absolute path, a folder written
  without its trailing slash) is a problem with its fix, and one that names nothing in the
  tree yet is a note.
- **Added:** eval contract c15 (steps cut to the grain) measures the `plan` skill under
  `grain: fine`: 5/5, against 0/5 for the same prompt with no grain set.
- **Fixed:** a changed path holding a byte outside ASCII, a double quote or a tab was read in
  git's quoted form, so it sat under no seam in the pause's `diff` and `seam` rows. Both
  numstat reads now take the path as it is on disk.

## [0.17.1] - 2026-11-17

- **Added:** a step's `- proof:` sub-line replaces the `**done when:**` clause. It opens on
  the command when there is one, and `checkpoint` runs that command after a green gate; a
  red proof refuses the checkpoint and records nothing, as a red check does. The Readout's
  `proof` row carries the command, its exit and its time. The old clause still reads as a
  proof with no command, so every recorded build reads as it did. D153
  (proof-replaces-done-when), D154 (red-proof-holds).
- **Added:** the reach, what a change to a seam usually drags along. With `atis` installed,
  plumbbob asks `atis reach --json` at the plan checkpoint and at `build`, and the
  Readout's `seam` row becomes the `plumb` row: each file in the diff is in the seam, in
  the reach, or outside both. With atis absent, every row reads as before. `docs/reach.md`
  specifies it. D155 (reach-is-computed).
- **Added:** a step's `- like:` sub-line names the files to copy the pattern from. Agents
  get them as `step.like`, and the plan card flags a like path that does not exist. A bad
  like line refuses nothing. D156 (like-is-advice).
- **Added:** an agent's result may carry `evidence`, files it saved under the step's
  evidence folder, each with a caption. The pause links them under the Readout and the
  build log records each one. D157 (evidence-is-shown).
- **Added:** `plumbbob research --stamp` dates a build's `research.md` with each lockfile's
  hash and each named dependency's version, and the plan card and dashboard say when a
  stamped one has moved. D158 (research-is-dated).
- **Added:** agent resolution gains a built-in tier below the personal one, and a binding
  may be a path (`./`, `~/` or absolute) instead of a name. D159 (builtin-tier), D160
  (path-bindings).
- **Added:** a plan edited during a step is shown at the pause: the Readout gains a `plan`
  row, the Verdict a `plan edited` rung, and a Plan Edit part shows the diff. `checkpoint`
  refuses a step whose plan changed and has not stood at a typed prompt, so a granted run
  halts there. A grant typed with `--plan-edits` lands the edit instead and lists
  everything the run did to the plan on the next card; it never reaches the Decisions, the
  Constraints, or a landed step. D162 (plan-edit-shown), D163 (plan-edits-grant).
- **Added:** a walkthrough example agent that drives a running app through its step's
  proof in a real browser and returns screenshots as evidence.
- **Changed:** `plumbbob export` writes `runciter.plan/2` in place of `/1`: a step carries
  `landed`, `proof: { command, text }` in place of `done_when`, and its `like`. A scheduler
  handed a partly built build no longer rebuilds what has landed.
- **Changed:** `build`, `checkpoint`, `harvest` and `finish` bring an exported `plan.json`
  up to `intent.md` before they start. `plumbbob check` run alone still fails on a stale
  file.
- **Changed:** a stopped agent is asked first: its process group gets SIGTERM, five
  seconds, then SIGKILL. D161 (graceful-agent-stop).
- **Changed:** the `plan`, `refine` and `next` skills may use the web tools, and a file the
  step's reach lists may be touched without asking.
- **Fixed:** a tangent handed over at a pause was built instead of parked. The pause nudge
  and the `build` skill now split direction, a change the human spells out for what the
  step built, from a tangent, one that leaves a choice open or reaches past the step.
- **Fixed:** the reviewer example's Ollama path sent no response schema, so its default
  model guessed the keys.

## [0.17.0] - 2026-11-13

- **Added:** `plumbbob export [<slug>]` writes a build's plan as data, `plan.json` beside its
  `intent.md`, in the shape runciter's scheduler reads (`runciter.plan/1`). It derives the
  plan from `intent.md` every time, runs the contract's three plan rules and four plan
  checks of plumbbob's own, and on any finding prints each one and writes nothing. A build
  opts in by being exported once; a build with no `plan.json` reads, checks and commits as
  it did before. `docs/plan-export.md` specifies it, and D133 (step-id) through D152
  (no-forward-after) record it.
- **Added:** a step takes three optional lines that only a scheduler reads: `- after:` (the
  steps it waits on, or `none`), `- stop:` (`planned` or `structural`) and `- effort:`
  (`low` to `max`). A step with no `after:` line waits on every step before it in build
  order, so a plan with none of the lines exports fully serial, with a `planned` stop on
  each range's last step. A malformed or doubled line is a finding that names the step.
- **Added:** once a build is exported, `checkpoint`'s tick, `order` and `defer` re-export
  after they write `intent.md`, and `plumbbob check` fails ahead of the gate, naming
  `plumbbob export`, when any other edit leaves the active build's `plan.json` behind.
- **Changed:** the seam parse refuses what runciter refuses, so a plan plumbbob accepts is
  never one the scheduler rejects: `!` joins the glob characters, and a backslash or an
  empty, `.` or `..` segment each get their own message. D138 (one-seam-grammar) records it
  as a dated revision of D23 (no-glob-seams).
- **Changed:** the `build` and `run` skills say where a caveat the human must see belongs: in
  the card's Summary or Recommendation, never around the card, since a card the model
  rewrote or annotated is caught only after it has shown and then prints twice.
- **Changed:** `why.md` and lesson 10 say ridgeline is retired and its idea, a scheduler
  running a plan's steps without you, moved to runciter.

## [0.16.0] - 2026-11-11

- **Added:** the plan card reads every undone step's seam before the human approves it, and
  names what it finds under `**Seams**:`, above the questions table, each line linked to its
  step: a seam the build would refuse, said at the plan rather than at the `build` that
  would have refused it, and a path one edit away from a file that exists, the typo that
  used to land the step's first edit on a new file beside the one it meant. A new file draws
  no line, and nothing refuses the plan. D131 (seams-at-the-plan) records it.
- **Added:** an opt-in `scenarios` check slot runs the eval contracts `keyframes.md`'s
  Scenarios point at, one latched run each, so "linked" and "passing" sit side by side.
  `pnpm check --include scenarios` runs it; the default run and the turn gate never do. The
  eval runner takes a comma-separated `--contract` list, and `--strict` exits 1 on any run
  short of a pass. Its first run passed c1, c2, c4, c5, and c11, one run each. D132
  (scenario-evals) records it, promoted from keyframes I2.

## [0.15.0] - 2026-11-10

- **Added:** `/plumbbob:next`, the eighteenth skill, shows the moves open from the build's
  state as choices through the host's question tool, so a newcomer picks a move instead of
  recalling which skill comes next. An untyped pick runs by reading that move's skill. A move
  that lands work, records a review, starts a run, closes the build, or discards work stays
  typed, and its choice says what to type. D128 (one-door) records it.
- **Added:** `plumbbob status --json` prints the build's state under the schema
  `plumbbob.status/1`: the moves open from here (each marked `typed` when only a typed prompt
  can make it), the steps of the range in play, and the open questions. The first move is
  the one the dashboard's pointer names, and a test holds that over every state.
  D127 (state-as-data) records it.
- **Changed:** `plan` and `refine` ask the open questions as choices before their card or
  table, starting with one question that settles them all. D129 (ask-first).
- **Changed:** `build` and `run` mirror the range's steps on the host's task list.
  D130 (step-mirror).
- **Changed:** the latch, the turn hook, the relay check, and the hooks file are untouched: a
  choice ticks no turn and mints no grant. A host with no question tool or task list gets the
  dashboard and the table, as before. Eval contract c14 measures that fallback headless at
  5/5, beside c1, c4, c10, c11, c12, and c13 at 5/5 each with no relay holds (receipt
  `docs/evals/2026-11-10-next.md`). The buttons and the checklist have not yet been driven
  live in a terminal or in Zed.
- **Added:** the site posts "Who holds the reins?", an animation that runs one plan two ways:
  a stagecoach where code holds the reins and each horse is one model call, beside a bareback
  rider whose horse picks its own route and helpers. It lands as `site/reins.html`, embedded
  under the landing page's Why section and linked from the Attention-first docs page and the
  footer.

## [0.14.3] - 2026-11-06

- **Added:** `/plumbbob:setup`, and the `plumbbob setup` verb under it, ready a repo that has
  never used plumbbob for its first build. It adds only what is missing: the `.plumbbob/`
  folder, a `settings.json` seeded as `{}`, and one `info/exclude` line for each of the 16
  control files (`STATE`, `TURN`, `PROMPT`, `RELAY`, the in-flight markers inside each build,
  and `.check/`). It opens no session and records no baseline, a clone kept local stays
  local, and a second run adds nothing and says so. It refuses over a legacy flat sidecar,
  since a settings file written first would make `doctor --migrate` drop the old config's
  `check` line. D126 (setup-before-start) records it.
- **Added:** `plumbbob doctor` reports whether the repo is set up for a first build: a `✓`
  when it is, or a `○` warning for each gap (no `.plumbbob/` folder, no `settings.json`, a
  control file git does not ignore, no commit for `start` to record). It asks git which files
  it ignores, so a repo set up by hand in its own `.gitignore` reads as ready, and a gap never
  counts as a problem or changes the exit code.
- **Changed:** `plumbbob start` lets an untracked `.plumbbob/settings.json` stand beside a
  clean baseline, since it is the file `start` would write next and the first step commit
  carries it; without that, `/plumbbob:plan` would have refused right after a setup. Any
  other untracked or changed file still refuses. D126 (setup-before-start) amends
  D22 (clean-baseline).

## [0.14.2] - 2026-11-05

- **Fixed:** the package reaches npm again. 0.14.1 got its tag and GitHub Release, but the
  registry refused its tarball with E415, "Hard link is not allowed": checkride 0.20.0 ships
  two byte-identical rust templates, pnpm on Linux hard-links both to one store file, and
  `npm pack` writes the second as a hard-link entry. The publish build now installs with
  `--package-import-method=copy`, so every file has its own inode, and the pack step refuses
  any tarball holding a hard-link entry and names the file, so the run fails before the
  approval gate rather than after it. 0.14.2 is the first npm release to carry 0.14.1's
  changes, the bundled checkride 0.20.0 among them.
- **Changed:** the course moves to checkride 0.20.0. Lesson 0 and lesson 10 pin
  `checkride@0.20.0`, whose scaffold prints the same 32 files, nine checks, and tool versions
  the lesson shows. Lesson 10 gains one diagram per tool, each ending on the same strip of
  the line of hand-offs with that tool's hop lit, and its storyboard link points at GitHub,
  since the npm package was never published.

## [0.14.1] - 2026-11-04

- **Changed:** the bundled checkride moves from 0.12.5 to 0.20.0, so the check gate and
  `plumbbob doctor` run on its newer releases, language packs beyond TypeScript and targets
  among them. A repo with no `package.json` now reads as no Node project, and doctor reports
  its install row as n/a rather than a failure. The summary plumbbob writes under `.check/`
  for a configured `check` command carries checkride's new `run` field, so it keeps the
  shape checkride writes for its own runs.
- **Changed:** the dev toolchain moves to TypeScript 7, vitest 5, Stryker 10.1.1, and fascicle
  0.17.8, with oxlint, fallow, vale, cspell, markdownlint-cli2, and ast-grep at their latest.
  Stryker runs under TypeScript 7 because `tsconfigFile` names a file that doesn't exist,
  which skips the tsconfig rewrite the Go compiler has no API for, so the TypeScript 6 pin is
  gone. The AGENTS.md stanza is regenerated from checkride 0.20.0.
- **Fixed:** the eval driver's retry policy reads fascicle 0.17's errors. Its engine wraps
  every abort in `aborted_error`, so the driver's wall-clock timeout would have scored as a
  terminal `invalid` instead of a retry, and four `claude_cli_error` reasons it listed no
  longer exist. The driver also hands the plugin dir and setting sources to fascicle's typed
  `plugin_dirs` and `setting_sources` instead of `extra_args`.

## [0.14.0] - 2026-11-04

- **Added:** the repo's own intent now rides a root `keyframes.md` checked by the gate's
  `intent` slot (`keyframes check --strict`, under a second). It keeps C1 to C7 and nine
  decisions at the numbers and slugs `docs/decisions.md` gives them, and every `held-by`
  pointer resolves to a real rule id, test title, or eval contract. A pointer resolves; it is
  never enforced, and `docs/keyframes-split-trial.md` says what this replaced. The refs
  scanner skips the file, since keyframes' item grammar writes every tag bare, and D74
  (glossed-citations) records the carve-out.
- **Added:** a course, `docs/learn/`: a map and eleven lessons on one running example, sift,
  a list that forgets, from the spec through the plan card, a bare range, a span, a surprise
  the plan never covered parked and harvested into a new step, the re-cut range, a spike and
  a revert, the record read back, the loop typed by hand with no skill, and where PlumbBob
  sits among the tools around it.
- **Added:** the live-demo playbook, `workshop/`: the run of show, every prompt, the
  destination spec, the target plan as a paste-in fallback, and a rehearsal file with the
  traps, the reset and snapshot procedures, and the dry-run assertions.
- **Added:** `docs/cli-only.md` drives one build with verbs alone, the latch's five rows
  included; `docs/why.md` holds who it is for, the five edges, the receipts, and the name;
  three essays on attention, staying plumb, and managing agents, drafted for a human pen and
  marked so; `docs/README.md` indexes every page; `docs/evals/README.md` lists the receipts
  newest first.
- **Changed:** the README is cut to about 1,250 words: two epigraphs, the pitch with the
  thesis that the plan is managed over the build rather than only written before it, the
  loop in one picture, install, a five-line first session, four skills, seven docs. The
  skeptic's entries moved to `docs/faq.md`, which also gains an agents entry and the
  CLI-by-hand pointer.
- **Changed:** every doc, the site, SECURITY, CONTRIBUTING, and the example folder now agree
  with 0.13.x: sixteen skills, four hooks, `--auto` halting at each bare range's pause,
  `order` re-cutting the ranges, no count on Now and Next Up, the three-column lean table,
  the 2026-10-31 receipts as the latest, `/status` as the flat name, and the CLI as a
  first-class path by hand. `checkpoint --help` names the latch refusal, the settings ladder
  comment names every key, and the site's docs page reads `location.hash` so its links land
  on their sections.
- **Fixed:** `docs/presentation.md` contradicted itself on the Now row's count after D115
  (card-weights) dropped it; the example build's report and build-log carried the retired
  four-column park table; `package.json`'s description said fifteen skills.

## [0.13.10] - 2026-11-02

- **Fixed:** the relay check now reads a turn from the last prompt the human typed when the
  host sends no `prompt_id`. Claude Code 2.1.163 keeps a `Stop` hook's hold but sends no id, so
  on that host a reply buried above a tool call was never read and the D121
  (reply-after-the-tools) hold stayed silent. Zed's agent bridge carries a Claude Code of its
  own, so a bridge can sit in that range while the terminal is current. A payload with an id
  reads as before.
- **Added:** a troubleshooting entry for a reply at a pause that shows only its Next Up line
  (GitHub issue #13): the plugin version that fixed it, how to update a marketplace install
  that has stopped updating, and the host versions the hold needs, which the relay reference
  names too.

## [0.13.9] - 2026-11-01

- **Added:** a message that asks for the open questions (`what are the open questions?`,
  `list the questions`) gets a turn-hook nudge to run `plumbbob status --questions` and paste
  its table whole, since every skill that tables them is the human's to invoke and a plain
  ask in chat reached no rule that named the table. D124 (brief-questions) records it.
- **Changed:** open questions, deferred questions, and parks now read as one kind of table,
  each row named by its handle in bold and a brief name linked to its entry:
  `**Q4**: [Is twelve words the right cut?](…/intent.md#L61)`. The question cell is the
  question itself, cut at twelve words with the link carrying the rest; deferred questions
  leave their run-on line for a table of their own, `| Deferred | Why it matters | Until |`.
  The park lean table drops its "What it is" column, its title linked to the park's line in
  `build-log.md`, and the finish report's table takes the same shape. The stop's record links
  each park to the `#park-list` heading, since a line number there would drift as steps are
  added. D124 (brief-questions) and D125 (linked-park-names) record it.

## [0.13.8] - 2026-10-31

- **Added:** `plumbbob defer Q3 "<what settles it>"` leaves an open question to the work. It
  writes `*deferred:* <date>, until <what settles it>` on the question's opener in place of
  its `*resolve by:*` tag, prints the deferral and the pointer, and refuses a handle the open
  questions lack or a question already resolved. The plan, refine, build, run, harvest, and
  park skills run it whenever the human sets a question aside, a question kept open as the
  running log of something the build tunes included, and a question handed over mid-step is
  deferred rather than parked. D123 (defer-records) records it.
- **Changed:** Next Up's second line names the next range, `**Range 3** on Opus:
  /plumbbob:run (steps 6-9)`, in place of the Range row, whose label said which range and
  never when. At the pause on a range's last step the line names the range to come and when
  its run opens (`**Range 4** on Fable: /plumbbob:run once step 9 lands`), and with no step
  after it the line drops out. D122 (next-range-under-next-up) records it.
- **Fixed:** a question parked, or settled as a tangent at a harvest or a stop, kept counting
  as a question to answer, so the card read `**2** to answer` though the human had already set
  both aside. `plumbbob park` and `plumbbob harvest` now add an advisory when a park or a
  confirmed tangent names a question still to answer, with the `plumbbob defer` command
  beneath it.

## [0.13.7] - 2026-10-31

- **Added:** open questions reach the chat as one table, a row per question with the question,
  why it matters, and the lean, each linked to its entry in `intent.md`. The plan card prints
  it above its moves with a `yes to all leans` move, and `plumbbob status --questions` prints
  it alone. D118 (questions-table) records it (#8).
- **Added:** a question the human leaves to the work is deferred, not resolved:
  `*deferred:* <date>, until <what settles it>` on its opener line keeps it open but counts
  it apart. The Questions row reads `**1** to answer · 2 deferred`, the plan card's table
  lists only the questions to answer, the deferred ones ride a `Deferred` line beneath it,
  and a `defer Q3 until …` move writes the marker. D120 (deferred-questions) records it.
- **Added:** eval contract c13, a short stop card after an approved halt, with receipts for
  c11 and c13, and for c10 and c12 under a new probe that reads whether the reply followed
  the turn's last tool call.
- **Changed:** a card names each step and range by its number in bold and the model its plan
  line names for it, with no count: Now and Next Up read `**Step 2** on Sonnet - <title>`,
  and the Range row names the range a run would walk on its own model. The Parked row keeps
  its open count bold and names `/plumbbob:harvest` while a park is open.
  D115 (card-weights) records it.
- **Changed:** until the plan commit lands, the plan card says what approving publishes, the
  tracked folder or a record-only commit, and a tracked folder adds a `keep it local` move,
  which `plumbbob start --local` on the open session now carries out instead of refusing.
  D117 (publish-on-the-card) records it (#10).
- **Changed:** a stop card that follows a halt the human just approved prints short, its
  Harvested table, moves, and state table without the Summary, Readout, and recommendation
  the pause card showed a minute before; `show the stop` prints it whole.
  D119 (short-stop-after-a-halt) records it (#11).
- **Changed:** the publish workflow keeps its npm identity out of the job that installs and
  builds. A `build` job runs the gate and packs the tarball with read-only access, and the
  `publish` job, behind the reviewer gate, only publishes that tarball.
- **Fixed:** a reply at a card already shown could vanish in a client that folds text written
  before a tool call, Zed through the Claude agent bridge among them, because the model
  wrote its answer and then ran `plumbbob handoff`. The model now makes every tool call
  first and writes the reply last, above the line it ends on, and the relay check holds once
  a turn whose reply stood above a tool call. D121 (reply-after-the-tools) records it (#12).
- **Fixed:** the step, plan, and stop records re-aim the detail file's relative links at the
  build folder the log lives in, so a link written right in `.plumbbob/detail.md` no longer
  turns the gate red once copied into `build-log.md`. D116 (links-re-rooted) records it (#7).
- **Fixed:** a range typed past an earlier undone step halts after its first step, as the
  build skill said, and the notice names the step it halts before (#9).

## [0.13.6] - 2026-10-27

- **Changed:** a shell command in a card's recommendation gets a fenced `sh` block of its own,
  one command to a line, where it used to ride inline in the sentence. A recommendation that
  named several commands read as one paragraph of code and prose, and none of them could be
  copied out whole. The sentence that names a command now ends on a colon; a slash command or
  a path stays in backticks. The build, verify, plan, and run skills teach it, and
  D114 (command-fences) records it.
- **Fixed:** handoff joined every line of a recommendation's paragraph into one, so a fenced
  block written there would have run its commands together on a single line. A fence is now
  kept line for line and set between blank lines, even when written straight under its
  sentence, and one left open is closed so the `more details` link beneath it still renders.

## [0.13.5] - 2026-10-27

- **Changed:** a card shows once. After a pause, a stop, or a boundary has shown its card,
  every later turn there is the model's own reply, a question answered or a change made in
  its own words, closed by the one line that points back at it
  (`**Next Up**: Back to Step 2 of 3 - …`). The card comes back only on `show the pause` or
  `show the stop`, and the next one prints when the work is done again. A lean changed at a
  stop is a reply too, and the record takes it as written. D110 (reply-after-the-card)
  records it.
- **Changed:** the card is shorter, and the state it ends in reads apart from its prose. The
  numbered highlights stay in the detail file, behind one `[more details](…)` link at the
  card's foot; the readout lists the changed files beneath its diff row; and the Verdict,
  the step in flight, Next Up, and the range, the build order, the parks, and the open
  questions ride one two-column table at the foot of every card and orientation ending,
  headed by the Verdict. D111 (state-table) and D113 (short-card) record it.
- **Added:** parks with leans render as a table, each park's handle and a short title, its
  text, why it matters, and the lean, on the stop card, in the stop's record, and from a new
  `plumbbob handoff --harvest` that renders a boundary harvest's leans. The detail file adds
  `- title:` and `- why:` lines beneath each proposal. D112 (lean-table) records it.
- **Added:** eval contract c12, feedback at the pause, with receipts for it and for c10: both
  5 of 5, and c10's reminder ending whole in 5 of 5 where every earlier receipt read 0.
- **Fixed:** a follow-up turn at a pause came back as the whole card again, burying the reply
  to it. The stamp that picked the card or the reminder hashed the card's check row, and
  checkride's per-turn gate, which skips the test slot, rewrote that row after nearly every
  turn; an edit anywhere in the tree did the same. The turn hook also gave its park line at
  a pause, filing feedback as a tangent, and a fresh session asked to show the card retyped
  it under a line of its own. The hook now reads its session from the payload's working
  directory, as the Stop check does, so the two never judge different turns.

## [0.13.4] - 2026-10-22

- **Added:** a fifth plate in the README, in place of its last placeholder box: a build
  record that rides the PR, drawn in the site's builder's-wall world, with the scaffold
  stacked on the ground and the plan and the ledger laid into the cornerstone. The
  screenshot slot it held moves to the happy path, beside the build folder landing in main.
- **Fixed:** `/plumbbob:run` refused a step added mid-build and ordered next, since no build
  range named it (`no range names step 10`) until the ranges were edited by hand, and a step
  filed under the range its number suggests left that range cut by the order. Now
  `plumbbob order` re-cuts the ranges to follow every order it writes, `--reset` included.
  A step no range names joins the range around it, else the one it builds ahead of, else
  the one before; a step the order moves out of its range is placed the same way, and
  where ranges tangle the fewest steps move. A landed range takes no step, a bare range
  keeps its one, and where the order settles nothing the ranges stay flagged. Only each
  item's command changes, and the ending names each range it re-cut,
  `**Build ranges**: range 2 of 3 re-cut (steps 10,4-6)`. The step, refine, and harvest
  skills now place every new step through the verb. D109 (ranges-follow-the-order)
  records it.

## [0.13.3] - 2026-10-19

- **Added:** `docs/runs.md`, a guide to driving a plan with `/plumbbob:run`. It walks one
  five-step plan through three runs (a bare range to its pause, a span to the stop card, and
  a blocker that re-cuts the next range and moves the build order), every card rendered by
  the CLI, then drives the same plan with typed ranges and a step at a time: 7, 8, and 16
  prompts. It closes on when a manual move fits better, how the build order and the ranges
  fit together, and what a run refuses and where it halts. The site's docs page gains a
  Runs & the stop card section that condenses it.
- **Added:** illustrations on the site in place of its placeholder boxes, four plates drawn
  in one world of a stone wall built course by course to a plumb line: the loop, the pause,
  the boundary, and three authors setting stones flush to the same line for "it reads the
  diff, not the author". The README shows the first three.
- **Changed:** the docs catch up with runs and the stop card. Troubleshooting gains a section
  on runs and stop cards, the glossary gains Grant and Handle, the FAQ answers how a run
  differs from a typed range, and the skills and CLI references say build and harvest refuse
  while a stop card waits. The example build folder is regenerated as the happy path's two
  runs, so it carries the build ranges and the stop's record.
- **Fixed:** the site's API page rendered its verbs, flags, and skill cards empty. Two
  unescaped apostrophes made the page's script fail to parse; both are escaped, and the page
  now also lists the waiting stop card, the run header's lines, and seven missing flags.

## [0.13.2] - 2026-10-19

- **Added:** `/plumbbob:run`, now the main way to drive a plan with build ranges. It runs
  what is left of the range holding the next step, or of range 3 with `/plumbbob:run 3`,
  and the turn hook mints its grant from the plan as you type it, so the plan names the
  steps it lands rather than a span typed by hand. A range that lands its steps ends on its
  stop card, and a bare range builds its step to the pause. `plumbbob status --run` prints
  the run's header (the range, what is left of it, its stop, and the grant the hook
  minted), or the refusal and the move that unblocks it when the run names nothing it can
  walk, and the card and the dashboard name `/plumbbob:run (steps 6-9)` where they named a
  range's command. D95 (run-verb) through D99 (one-loop) record it, and contract c11 holds a
  run to its range and its card, 5 of 5 in `docs/evals/2026-10-19.md`.
- **Added:** the stop card. A run's range ends on one card that reviews the whole range:
  the model's summary and highlights, a readout the CLI measures across the range's
  commits (each step held to its own seam, the landings counted on the check row, the time
  spent), the Verdict, every open park with a proposed lean under its `P1` handle, and the
  move after the stop. One reply settles it: `looks good` records the review and every
  lean, a change re-renders the card with the lean changed, and `/plumbbob:run` records it
  and then runs the next range. `plumbbob handoff --stop` renders it once per stop, and the
  record is latched: never in the turn the card printed, and never for a review no card
  showed. D100 (stop-card) through D104 (harvest-records) record it.
- **Added:** `plumbbob harvest` records a harvest from the detail file, at a stop and
  outside one. The harvest skill now proposes a class for every open park at once and
  records them all after one reply, ending on `**Recorded**: 2 parked ideas (2 tangents)`.
  D102 (settle-in-one-reply), D105 (park-handles), and D106 (leans-harvested) record it.
- **Changed:** every card's `details:` bracket is a short relative link with a line
  fragment, `[intent.md:34](.plumbbob/builds/x/intent.md#L34)`, in place of the full path,
  and the build order beneath Next Up reads `order: 7, 8, 5`. D107 (short-linked-paths) and
  D108 (order-label) record them.
- **Fixed:** a build order written while a range was partly landed flagged that range as
  needing a re-cut, even with the sequence unchanged, and `/plumbbob:run` refused it. A
  landed step the order leaves out now reads as built before the order was written, and a
  range's span ends at its last undone step.
- **Fixed:** a blocker found at a stop went into the range that had just landed, which
  reopened it and left `plumbbob harvest` refusing with `step 5 is open again` and no way
  forward. The skills now put it in a range still to come, or a bare range of its own, and
  `plumbbob harvest` names the case, `step 5 joined it after it landed`, with the move as
  its remedy and a rerun in the same reply.
- **Fixed:** `/plumbbob:build` typed while a stop card waited entered the step, and the
  step's pause wrote over the range's review before the reply recorded it. `plumbbob build`
  now refuses while a card waits, naming the reply that records it, and the plain dashboard
  marks the range `← stop card waiting` and names the card as its next move.

## [0.13.1] - 2026-10-17

- **Added:** build ranges. A plan's `## Build ranges` section, right after `## Build order`,
  says where the build stops for a human call: one item per range, the command to type, then
  `**stop:**` and the call that ends it, with an optional model. `/plumbbob:plan` writes it
  with the steps. A bare `/plumbbob:build 4` stops at that step's pause, for a decision made
  before it lands; a span lands every step it names and stops at the boundary after the
  last, for a review of what landed. The card names the range to type beneath Next Up
  (`· range 3 of 5: /plumbbob:build 6-9`, with the range's model in bold), the boundary where
  a range's last step lands carries a `**Stop**` part saying why the build stops there, and
  `plumbbob status` lists the ranges with a `⚠` row for any the plan has outgrown. A range is
  advice, never a grant: you still type the command. D92 (build-ranges) and
  D93 (range-on-the-card) record it.
- **Added:** a range can list its steps, numbers and spans joined by commas, with or without
  a space after each (`/plumbbob:build 20,5-9`). It walks them in build order from its first
  undone step, lands exactly the steps it names, and stops before any it does not.
  D91 (step-list-grants) records the rule.
- **Added:** `--auto` stops where the plan reserves a call. A step the ranges name as a bare
  range is built to its pause and held there, and `plumbbob build` says so as it enters the
  step; a review stop is run through. D94 (auto-and-stops) records it.
- **Added:** the skills keep the ranges true as the plan changes. Step, refine, and harvest
  put a step they add into a range and re-cut a range their edit breaks,
  `/plumbbob:refine ranges` re-cuts the whole section, and `/plumbbob:order` names
  `/plumbbob:refine` when a new sequence breaks one.
- **Added:** `plumbbob order` and the `## Build order` line read spans beside numbers, with
  or without a space after each comma, so `plumbbob order 1, 6, 2-4, 7, 5` writes
  `1, 6, 2, 3, 4, 7, 5`. A hand-written line holding a span used to fall back to document
  order without a word.
- **Changed:** a typed range such as `/plumbbob:build 2-4` grants exactly steps 2 through 4.
  The old grant landed any step up to the top, so step 1 could land under it too. A grant
  minted by an earlier release still lands as it did.
- **Fixed:** a background job's completion notice no longer counts as a human turn. Claude
  Code delivers a finished Bash job, Monitor event, or subagent through the prompt hook, and
  each one ticked the turn count, cleared a typed range's grant partway through the range,
  and could satisfy the approval latch at a pause no one had answered. A prompt that opens
  on `<task-notification>` or `<agent-message` now leaves the turn ledger and the grant as
  they were. D90 (notice-not-turn) records it.

## [0.13.0] - 2026-10-17

- **Added:** a relay check at the end of every turn. The skills tell the model to paste
  plumbbob's ending whole, and the eval tier measured that rule slipping about one ending
  in ten, with nothing to see it slip. Every verb that prints an ending now records it in
  `.plumbbob/RELAY` (its tier, the command that reprints a pause, and the turn it printed
  in), and `plumbbob relay`, wired to Claude Code's `Stop` hook, holds a turn open once when
  it printed a pause or a boundary and did not carry it, with a one-line reason naming the
  fix. It reads a relay by its parts in order and compares only the measured facts (the
  Readout table and the Verdict line) exactly, so a reworded Summary passes and a check
  row turned from red to green does not. It never holds a turn twice and never cancels
  checkride's gate. D89 (block-once) records the tier, and the A/B behind it is
  `docs/evals/2026-10-17-relay.md`.
- **Added:** a pause is shown once. A second render of a pause nothing has changed prints
  one line, `**Next Up**: Back to Step 2 of 3 - <title>`, so a question at the pause is
  answered above that line instead of above forty lines you have already read;
  `plumbbob handoff --full` (or `show the pause`) brings the card back, and so does any
  change to the detail file, the diff, or the check. D87 (pause-once) records the rule.
- **Added:** the card opens on the step in flight, `**Now**: Step 2 of 3 - <title>`, and the
  Readout label stops repeating it, so the step you are on is never worked out from Next
  Up. D88 (current-step-shown) records it.
- **Added:** the eval tier measures a question at the pause (contract 10) and can run a
  plugin copy without its `Stop` hook beside the shipped one, counting the turns the check
  held and how many of those endings were already whole; `--date` gives a second receipt
  on one day its own ledgers.
- **Changed:** the turn hook's park nudge lets a park sit beside an answer: a message that
  is only a tangent still ends on the park's block, and one that also asks something gets
  its answer first and the block after it.
- **Changed:** `/plumbbob:doctor`'s hooks line names every event the plugin wires, now four.
- **Fixed:** `plumbbob status` counted plumbbob's own plan commits as landing outside the
  ledger while the card's Verdict did not; both now leave them out through one marker
  (#4).
- **Fixed:** the detail file a pause leaves on disk failed MD022 in any repo that lints
  `.plumbbob/`. The templates put a blank line under each heading, and `handoff` now
  rewrites the file with blank lines around every heading before the gate can read it.

## [0.12.1] - 2026-09-22

- **Added:** a build order. A refined plan appends a step whose number says nothing about
  when it lands, so the sequence to build the rest (`4, 7, 8, 5, 10, 6`) lived in your head
  and had to be typed into every build. `plumbbob order 7 8 5` now writes it as one line
  under `## Build order` in `intent.md` (the numbers given first, every other undone step
  following in document order), and every next-step pick reads it: the dashboard's
  `← next`, a bare `plumbbob build`, `checkpoint`'s fallback, and the card's Next Up. A
  plan without the section reads in document order, `--reset` drops the line, and
  `recover` reports a line naming a step the plan lacks. D86 (build-order) records the
  rule.
- **Added:** `/plumbbob:order`, the fifteenth skill, turns a full or relative instruction
  ("7 and 8 before 5") into the whole sequence and shells the verb; the step, refine, and
  harvest skills run the same verb for an appended step that has to land before an
  existing one, so a step keeps its number for life and nothing renumbers.
- **Added:** one indented line beneath the card's Next Up, and the same two rows on the
  dashboard: the build order from that step on (five steps, then a count), only when the
  sequence departs from the numbering, and the park count as `parked 2 of 7 open` (the
  open items against everything ever parked) whenever anything has been parked. The
  driver-tier pointer stays one line.
- **Added:** `plumbbob build` names the last step any grant reaches, not only a range's
  top: an `--auto` run reaching the plan's last undone step, or a range typed past the
  plan's end, hears `land it on green, then stop at the boundary` as the step is entered.
  The eval tier's contract 9 measures the `--auto` halt the way contract 4 measures the
  range, and a receipt now says when a sweep ran on an uncommitted checkout.
- **Fixed:** `plumbbob handoff <n>` renders the pause for a named step that has not
  landed. `/plumbbob:verify` on a diff built outside `/plumbbob:build` finds no STEP
  marker, so a bare `handoff` read the moment as a boundary and printed no Your Call
  block; the human was never asked. The verify skill passes the step number everywhere it
  runs `handoff`.
- **Fixed:** the turn hook's park nudge says how a park ends: its block is the whole turn,
  relayed whole, and the step stays open through it. A tangent that arrives as chat never
  loads the park skill, so the nudge was the only prose in front of the model.
- **Changed:** checkride 0.12.5, with the `AGENTS.md` stanza regenerated: a narrowed gate
  names its narrowing in its verdict, and the active-checks line lists `spell` and `build`.

## [0.12.0] - 2026-09-16

- **Fixed:** a step range lands its top step. `/plumbbob:build 1-2` self-approves and
  checkpoints both steps, then ends on step 2's checkpoint block. Since 0.11.0 the skill's
  halt rule sent every halt through `plumbbob handoff`, which renders the approval pause
  for an open step, so models read it as an order to hold the top step open, and the eval
  tier's range contract failed that way in 2 of 4 runs. Halts now come in two kinds: a
  halt on trouble (a red check, a self-review mismatch, a blocked agent) still ends on the
  approval pause, and a clean halt (the top of a range, or the end of the plan) ends on the
  landed step's checkpoint block, with no detail file and no `handoff`. `N-N` is a range
  like any other and lands step N. D85 (range-top-lands) records the rule and amends D56
  (auto-composes) and D83 (card-teaches-itself); a targeted re-run measured the range
  contract at 5 of 5 and the red halt at 2 of 2.
- **Added:** `plumbbob build` names the top step of a typed range as it enters it
  (`step 2 is the top of the range you granted`, with `land it on green, then stop at the
  boundary` beneath), because the model chooses between landing that step and holding it
  before `checkpoint` ever runs.
- **Fixed:** `checkpoint` no longer records a detail file written for a different step. A
  `.plumbbob/detail.md` whose `# Detail · Step N` header names another step is a leftover
  from a step that already landed, and it would have been filed as the landing step's Log
  entry; it is now cleared without being recorded. D81 (detail-file) is revised to match.
- **Fixed:** the build, verify, finish, and plan skills end a `--body <<'BODY'` line at
  the heredoc marker. Claude Code's permission checker cannot analyze a `2>&1` after it,
  so the command fell outside the skill's allowed tools and was blocked, or stopped for a
  permission prompt; in the eval runs every such checkpoint was blocked and every one
  without it went through.
- **Changed:** the eval tier's range contract reads its last turn as a boundary ending and
  names any step it left open, and a receipt's non-pass list prints each failed check's
  detail in a code span. The 2026-09-05 receipt (`docs/evals/2026-09-05.md`) is committed,
  with a footnote marking the `check` row as rendering in the fixtures since 0.11.1, so
  every earlier receipt's zero for that probe was by construction.

## [0.11.3] - 2026-09-04

- **Fixed:** the `seam` and `diff` rows see a step whose product is a new file. Both rows
  were measured from the working tree against the index, which is blind to untracked and
  staged files, so a step that created rather than edited rendered no `seam` row and no
  `diff` row, the Verdict folded without either, and a small new file could print
  `· inline below` above a fence that never came. Both rows now measure the step's whole
  product: everything changed since HEAD, staged or not, plus each non-ignored untracked
  file counted as all-added lines. That is the universe `checkpoint`'s drift warning
  already used, so the pause and the boundary agree, and the inline fence is computed
  before its row, so the pointer prints only when the fence follows it. D82
  (readout-ladder) is revised to match.
- **Changed:** the rate-limit example's step titles read as Conventional subjects
  (`feat(limiter): add a token-bucket limiter`), because the plan skill and D68
  (conventional-subjects) teach that the step title is the commit subject, while the
  running example demonstrated bare prose. The example's commit log now shows two rungs of
  D68's scope chain, per-title scopes on the steps and the build slug on `plan` and
  `finish`.
- **Changed:** the two pointer vocabularies are settled and documented rather than
  converged. The dashboard's `next → build step 1` keeps naming the move because it is the
  one surface read while choosing what to type, and every ending's `**Next Up**` keeps
  stating the fact; D84 (one-liner-register) carries the reasoning.

## [0.11.2] - 2026-09-03

- **Fixed:** a strayed seam folds to `◐ A hair off` at the pause, never to `○ Out of plumb`.
  The pause's Verdict classed a stray as a failing row, the same rung as a red check, while
  the checkpoint, the skills, and the seam's own design treat it as awareness rather than a
  lock; a stray with a green gate read out of plumb beneath a Your Call block that still
  offered `looks good` and a recommendation that said approve it. `strayed` is now the seam
  row's advisory word, a fourth class beside true, failing, and drift, and both the pause
  and the boundary name the rung `seam strayed`, so a stray earns the same rung whichever
  command rendered it. D82 (readout-ladder) is revised to match.

## [0.11.1] - 2026-09-02

- **Added:** the plan pause ends on a recommendation, drawn from a cold read. Before relaying
  `handoff --plan`, the plan skill gives the framed plan one bounded adversarial pass under
  `/plumbbob:refine`'s lens (an ambiguity a builder would guess through, an assumption no
  Decision settles, a collision with the code the seams name, a done-when nothing can
  measure, a step too large to review), surfacing without appending, and writes at most
  three findings and the recommendation into the detail file. It reads `Approve it.` with
  what the read found sound, or `Sharpen <the worst hole> first.`, and names refine when
  there is more than one. The read stays in the same context by design: refine is where the
  real adversary looks, and the recommendation is an estimate, so it costs no wait.
- **Added:** the turn anatomy's decisions are recorded in `docs/decisions.md` as
  D80 (cli-renders-model-relays) through D84 (one-liner-register), each merging the
  presentation build's locals; a `docs/glossary.md` defining every term the loop mints; a
  "Who it's for" section in the README; a before-your-first-session list in the install
  guide; FAQ entries for what to say at the pause, a repo with no tests, and which model to
  run; and troubleshooting entries for the latch refusal and a pause with no check row. Ten
  labeled placeholder images stand where screenshots and recordings belong, with
  `docs/media/README.md` as the shot list.
- **Changed:** `checkpoint` records the pause in the build log instead of the commit body.
  Beneath the step's dated line in `build-log.md`'s `## Log` it nests the pause as the human
  approved it (the Summary and highlights, the Readout fence, the Verdict, the
  recommendation, then each highlight's full story), measured before the work is staged so
  the seam and diff rows match what the pause showed; the lead line carries a `details:`
  pointer at the entry, and `checkpoint --plan` writes a `plan committed` line with the cold
  read beneath it. The commit body keeps its marker and the `--body` prose only, because a
  commit body dies at the squash-merge while the tracked ledger rides the branch into the
  PR; an older step's `expand` now reads its Log entry rather than `git show`, and a detail
  file with nothing on the wire's shape is kept verbatim rather than dropped.
  D81 (detail-file) is revised to match.
- **Changed:** the docs and the site show the 0.11.0 anatomy: the README's first session and
  the site's pause cards render the real pause and boundary blocks in place of the retired
  `PAUSE — read the diff` line, the API page's verb blurbs and sidecar tree match the shipped
  CLI, the settings reference drops the retired `auto` grant, the hook count reads three,
  CONTRIBUTING describes the CI that exists and the stop hook that is off, SECURITY lists
  every hook, and the examples show Conventional commit subjects with a `stats.json` and the
  report's Stats table. The README shows the loop before the five edges, and its eval
  blockquote shrinks to two sentences and a link.
- **Fixed:** a configured `check` command left no summary, so every pause in a repo gating
  through its own command (the README's own `"check": "npm test"` advice) rendered no
  `check` row and withheld the `looks good` move. The override now streams its output live,
  keeps a copy under `.check/check.stdout.txt`, and writes the same one-check summary
  checkride would, so the row reads `green: 1 of 1 checks`, a red run names the command and
  points at the captured output, and the move is on the card.
- **Removed:** the animated `demo.svg`, which showed retired output, and the fold of the
  detail file into the commit body.

## [0.11.0] - 2026-09-02

- **Added:** a written anatomy for the turn, in `docs/presentation.md`. Every plumbbob turn
  now ends in the same shape: a **Summary** (a lead sentence or short paragraph, then
  numbered highlights), a **Readout** fence of measured rows, a **Verdict** on a four-state
  ladder that speaks the plumb register (`● Plumb`, `◐ A hair off`, `○ Out of plumb`,
  `✗ Not standing`) and names its worst component, **Next Up** with the progress count and
  the model, **Your Call** listing the four moves a human actually makes (`looks good`,
  `expand`, a direction, `revert`), and the model's **Recommendation** as the turn's last
  words. The spec fixes the glyph set, the three tiers (decision, orientation, driver), the
  80-column fence budget, and the one-liner register plumbbob's own lines speak.
- **Added:** `plumbbob handoff` renders the whole decision turn from `.plumbbob/detail.md`,
  so the model authors nothing in the chat but the relay. The CLI measures the Readout's
  `check` row from the last run (naming a narrowed run's skipped slots as `· without test`,
  read from the skipped rows checkride records from its next release), the `seam` row from
  the step's SEAM marker against the diff, the `diff` row from `git diff --numstat`, and a
  `spent` row from stats.json and the turn ledger; the model supplies only the three
  judgment rows and the recommendation. A green row collapses to a count that sizes its
  universe and a red row names one offender with a `→` line under it. A diff of 20 lines or
  fewer rides inline; anything larger stays behind the diffstat. `--plan` renders the
  plan-pause card and `--driver` the pointer back at the in-flight step, or at an open
  spike (`Close the spike - /plumbbob:spike done, then back to step N`).
- **Added:** `.plumbbob/detail.md`, one untracked file holding the in-flight step's full
  detail. The model writes it before each pause; `checkpoint` folds it into the commit body
  beneath the lead prose and then truncates it, so git is the archive and "expand 2" at the
  pause is a lookup from disk or `git show`, never a recall.
- **Added:** the eval tier measures the shape of a turn, not only the behaviour behind it.
  Each contract folds three or four `info` probes at its own tier (the parts owed and their
  order, the gate verdict in the check row, the recommendation last, nothing after the
  relay), and the receipt carries a `## Turn anatomy` table. The first receipt, at
  `docs/evals/2026-09-03.md`, passes 15 of 16 latched runs and lands the anatomy whole in
  about half of live decision turns. It also surfaced two gaps that ship with this release:
  a repo that gates through a configured `check` command writes no check summary, so its
  pause renders no check row and its Verdict folds with no gate input, and the seam and diff
  rows do not see untracked or staged files.
- **Changed:** every transition verb prints its whole ending as one stdout block. The lead
  line is a labeled line like the rest of the anatomy (`**Checkpoint**: Step 15 complete
  (2d917cde7)`, `**Parked**: <text> (tag)`, `**Reverted**`, `**Abandoned**`, and kin across
  spike, use, start, and finish), followed where one is measured by the Verdict (whose
  third rung now names a seam stray from the checkpoint's own drift warning), any advisories
  as unprefixed sentences with their `→` remedy beneath, and the Next Up pointer, one blank
  line between each. The pointer sentences those lines used to carry (`Back at the
  boundary.`, `status to orient`) are gone: the fact is the verb's, the move is Next Up's.
  Refusals keep the `plumbbob:` prefix on stderr, where output is genuinely mixed. `start`
  ends on its remedy line, and `finish` prints `**Next Up**: Nothing planned -
  /plumbbob:plan` itself, since it has just cleared the session handoff would read from.
  The park tag moves to the tail of the line, so the ledger line and the relay match.
- **Changed:** the skills relay rather than compose. Build and verify shrink to write the
  detail file, run `plumbbob handoff`, and paste the block at top level; plan and the driver
  skills (park, spike, revert, abandon, finish) relay the verb's block and run no second
  command; recover keeps its readout. A message that asks at the pause is an `expand`,
  answered from the detail file, the diff, or `git show`; a message that directs is
  needs-work, and nothing lands until `looks good`. Nine catalogued drifts between the
  skills' output specs are gone, and the CLI-owned ending carries one name everywhere.
- **Changed:** `docs/happy-path.md` shows only what the shipped CLI and skills produce, and
  the `handoff` entry in `docs/cli-reference.md` lists the seven emitted parts in order and
  says which the CLI measures and which come from the detail file.
- **Changed:** this repo's own per-turn checkride stop-hook gate is off again. Its notice
  landed right under the turn ending this release exists to keep clean, and its narrowed
  run overwrote the check summary the Readout's check row reads. The full check still runs
  on `plumbbob check` and at every checkpoint, so nothing lands unverified.
- **Fixed:** `handoff`'s footer card ended without a trailing blank line, so the next
  output clobbered the last your-call line.
- **Fixed:** the eval tier's contract 8 readers expected the bare decision opener
  (`D1 (slug): …`) while the intent template teaches the anchored, bolded one, so a
  flawless intent scored `invalid` with zero authored decisions. The readers take both
  forms now, and the receipt renderer no longer emits the compact table delimiter row that
  fails the docs gate.
- **Fixed:** the Verdict's out-of-band rung tripped on plumbbob's own `chore(plan)` harvest
  commits, so a build whose plan grew at every boundary read "a hair off" for routine
  housekeeping. Commits carrying the `plumbbob plan` marker leave the count.
- **Removed:** the standalone gate verdict line at the pause, which duplicated the check
  row; the fence around the footer card; the `heads-up —` and `note —` advisory labels; and
  the `Detail:` pointer line, whose count the highlights now carry and whose affordance is
  the `expand` move.

## [0.10.3] - 2026-08-26

- **Fixed:** the first `plumbbob park` of a build wrote its `- [ ]` line flush against the
  Park list's guidance blockquote, and the first `checkpoint` did the same to its Log line
  under the instructions paragraph. Markdown wants a blank line between prose and a list,
  so in a consumer repo whose docs gate lints `.plumbbob/**` the next checkpoint refused on
  a red gate, over a file plumbbob itself had just written, and the only hand fix was
  editing a ledger whose own header says the CLI maintains it. The blank line is now part
  of the append, which fixes the same latent defect in all four writers that share it.
- **Fixed:** the `## Stats` table that `finish` appends to `report.md` mixed table styles,
  spacing the pipes on its header and data rows but not on the delimiter row between them.
  Because `finish` commits the report onto the branch, a consumer repo linting for
  consistent tables went red right at the close-out. The delimiter row now matches its
  neighbours, and the same mix is fixed in the Harvest table of the build-log template
  that `plumbbob start` stamps into every repo.
- **Changed:** this repo's own markdown gate stops ignoring inconsistent tables, and its
  spell check is back on with cspell as a dependency and a project lexicon. Neither rule
  changes what plumbbob does; both close the gaps that let the two bugs above ship green.
- **Added:** tests that lint the markdown the CLI generates rather than only the docs the
  repo tracks. The build log lives under `.plumbbob/`, which the repo's own gate ignores as
  an append-only record, so nothing here could ever fail on generated markdown; that is the
  blind spot both fixes above came through. The new tests run the real verbs into a
  throwaway repo and lint what they wrote.

## [0.10.2] - 2026-08-25

- **Added:** `plumbbob status --invoked "<args>"`, which takes the raw text of a skill
  invocation and repoints the dashboard at an explicitly requested step. A step number in
  the text takes the marker (reading `← requested`), the done-when/seam/model detail rows,
  and the next-move line, which names what the jump skips, a still-unplanned or
  already-checkpointed target, and a collision with a different in-flight step; a number
  outside the plan asks for a report rather than a guess. Text with no step number in it,
  including a literal unsubstituted `$ARGUMENTS` from a host that never substitutes the
  placeholder, renders exactly the dashboard it always did.
- **Changed:** an explicit `plumbbob build <n>` that jumps past undone work now says so in
  its output ("explicitly requested; skips N undone steps"), so a deliberate jump and a
  confused one look different in the transcript.
- **Fixed:** `/plumbbob:build 22` could build step 15 on a smaller model. The skill's
  injected status was computed blind to the invocation, so the dashboard argued for the
  next undone step (the arrow, the only detail rows in context, and a closing
  `next → build step 15`) while the typed 22 rode along as bare trailing text, and a
  small model followed the louder line. The build skill now passes `$ARGUMENTS` through
  to the injection, so there is only ever one arrow in context, and a prose line under it
  states the precedence for hosts where the placeholder never substitutes: the invocation
  outranks the injected state.
- **Fixed:** the repo's checkride stop gate is re-armed. An earlier build's `git add -A`
  had captured local edits that commented the gate script out and stripped its
  Stop/PostToolUse wiring from `.claude/settings.json`; both are restored to their state
  from before that build began.

## [0.10.1] - 2026-08-13

- **Added:** `plumbbob abandon`, a third exit from an in-flight step. Until now a step had two
  exits and both took the work with them: `checkpoint` lands it, `revert` destroys it. Abandon
  drops the attempt and keeps the working-tree diff exactly where it is, clearing only the
  in-flight markers (`STEP`, `SEAM`, `TICK`, and the step's agent handoff ledger) and appending a
  build-log line. It touches neither the tree nor git nor the plan, so the step keeps its `[ ]`
  and stays re-buildable. A step exit is a boundary crossing, so it honors the same approval
  latch as `checkpoint`; that is load-bearing rather than decorative, since abandon clears the
  entry stamp the latch reads, and an unlatched abandon followed by a same-turn checkpoint would
  have reopened the side door D67 (auto-not-a-grant) closed. The composed case is pinned by test.
  It ships with a `/plumbbob:abandon` driver skill, bringing the skill count to fourteen.
- **Added:** `pnpm size:prose` (`scripts/count-prose.ts`), a mask-aware counter that sizes a prose
  sweep by what the vale rule will actually flag. Both easy measures had been lying: vale collapses
  multi-line paragraphs when positioning findings, so a per-file total under-reports, while raw
  grep over-counts by including the code spans the rule correctly ignores. It counts a `--pattern`
  (U+2014 by default) outside a shared mask, and `--show-masked` audits every masked indented span.
- **Added:** a fresh skill-eval receipt (`docs/evals/2026-08-14.md`) measuring contract 5 (park,
  don't chase) at 0.10.0 with both arms at n=5. The baseline arm, which strips the turn hook and
  with it the park nudge, had never been run before, so this is the first measurement that isolates
  the nudge's effect: **3/5 baseline against 5/5 latched**, alongside a regression check confirming
  the latched arm holds two releases after the 0.9.0 reading.
- **Changed:** the fenced and inline code masking that lived inside the citation scanner moved to a
  shared `scripts/prose-mask.ts` that both it and the new counter import, and it learned to mask
  indented blocks. The mask's contract is CommonMark, which is vale's own scope, rather than
  guessed intent: a four-plus-space run masks only where an indented block can legally start, so
  this repo's bullet-heavy two-space continuation style still counts as the prose it is.
- **Changed:** the citation scanner now walks `scripts/**/*.ts` beside `src/**/*.ts`. That surface
  had been entirely blind to the `refs` slot, which was hiding twelve real violations across the
  three scripts touched in this release. Ten were build-local `D#` tags whose numbers collide with
  the global decisions key, now named in words under a stated rule: shipped code under `src/` or
  `scripts/` cites `docs/decisions.md` and nothing else.
- **Fixed:** the shared mask now matches an inline code span that wraps a line break, stopping at a
  blank line since a code span cannot cross a paragraph break. A span broken across two lines used
  to read as unmasked prose, so the counter over-reported exactly what vale correctly ignores.
- **Fixed:** the eval report generator emitted glossed but unlinked `D#`/`C#` citations, which the
  `refs` slot flags in `docs/`. Earlier receipts had passed only because they were hand-linked
  after generation, which is the exact edit the derived-receipt rule forbids. A fresh `--report`
  now passes `refs` with the record still fully derived.
- **Fixed:** `doctor --migrate` closed every report by claiming it had staged the move, even when
  a gitignored sidecar meant nothing staged at all. The action line now follows what actually
  happened.
- **Fixed:** several stale counts and labels on the docs site. The skill catalogue on the landing
  page listed only twelve entries (`recover` was never added when the count last moved), its
  `revert` blurb still opened with the word `recover` that a prior release had renamed away, and a
  banner still read "TWELVE SKILLS". Every count now reads fourteen over a list that holds fourteen.

## [0.10.0] - 2026-08-13

- **Added:** the em-dash ban is now enforced. A new `Repo.EmDash` vale rule flags U+2014 in
  every owned prose surface and rides at `error` severity, so a reintroduced em-dash fails
  both the full check and the two-second per-turn gate. Its message spells out the voice's
  four-way replacement (brackets for an aside, semicolon or colon between standing clauses,
  comma before a conjunction) so a writer can fix it without leaving the terminal. Roughly
  1,200 marks were swept from `docs/`, `README.md`, `templates/`, `skills/`, and `src/`'s doc
  comments across nine review-sized passes; a dated record (`docs/evals/`) and two
  hand-written essays are exempted by name rather than swept, and nothing was baselined.
- **Added:** `skills/` joined the `prose` slot's vale walk. All 13 `SKILL.md` frontmatter
  descriptions are now YAML-quoted, closing the unquoted-colon `E201` that used to abort the
  whole vale run before it ever reached the most-read prose in the repo.
- **Added:** a `build` check slot runs `tsc -p tsconfig.build.json` and turns on
  `noEmitOnError`, so a broken publish artifact now fails the gate instead of shipping
  silently; the base `types` slot runs `noEmit` and had never exercised that path before.
- **Changed:** a decision line now reads `, *because* <why>` and a definition header
  `**DNN (slug): Title.**`, replacing the em-dash markers both used to carry. `docs/decisions.md`
  and every template were re-punctuated to match, and `parseSteps` reads the new comma form
  alongside the legacy dash so an older build's steps still parse.
- **Changed:** checkride upgraded to 0.12.2 alongside eight dev-dependency bumps, closing the
  transitive `nanoid` advisory (GHSA-2v37-7h3g-55p8) that checkride's own bump did not pull in
  under pnpm's resolution. TypeScript 7 was evaluated and deliberately not taken; Stryker still
  calls an API the Go port removed.
- **Fixed:** `plumbbob checkpoint --plan` failed outright in a repo that gitignores `.plumbbob/`,
  since staging an explicitly named ignored path is a hard `git add` error rather than the
  silent skip `git add -A` gives. It now probes with `git check-ignore` first and lands the
  plan as a record-only empty commit when the sidecar is excluded.
- **Fixed:** mutation testing (`stryker`) had been hanging silently since 2026-07-03. Vitest 4
  dropped the `poolOptions.threads.singleThread` flag Stryker's runner depends on to share a
  process across test files, and a second deadlock in that shared process (three test files
  paired with `cli-core.test.ts`) is now excluded from the mutate config rather than scored
  wrong.

## [0.9.6] - 2026-08-12

- **Added:** a `refs` check slot (`scripts/check-refs.ts`) flags a `D`/`C` decision citation
  that is bare, mislinked, or unglossed, across `docs/`, `skills/`, `templates/`, and `src/`.
  It compares a citation's slug against the definition's own, verbatim, so a *wrong* citation
  is now caught mechanically rather than left to review; wired into checkride so it runs in
  both the fast per-turn gate and the full check.
- **Added:** a fast per-turn gate. checkride's Stop hook now runs a `{"skip": ["test"]}`
  profile after every file-touching turn and returns in about two seconds, since vitest is
  roughly 53 of the full check's 56 seconds. `pnpm check` and `checkpoint` are unchanged and
  still run the whole thing, test included, and the hook's own "NOT the full check" verdict
  is never suppressed.
- **Added:** a hand-owned voice for prose. `docs/voice/` holds register exemplars seeded by
  selection from prose that had already survived a human pass, never model-edited afterward.
  checkride 0.12.1's `prose` slot (vale) is wired in with `exemplars` pointed at that folder,
  and its first run's 59 findings across 22 files were fixed by hand with nothing
  grandfathered.
- **Added:** a root `CLAUDE.md` importing `AGENTS.md`, so a Claude Code session actually
  reads the repo's instructions and the voice anchor above. Claude Code reads `CLAUDE.md`,
  not `AGENTS.md`, and the generated stanza was loading into nothing without it.
- **Changed:** every `D`/`C` citation across `docs/`, `README.md`, `CONTRIBUTING.md`,
  `skills/`, `templates/`, and the CLI's own output now renders as a link carrying the
  definition's canonical slug, `[D26 (build-folders)](docs/decisions.md#d26)`, so a reference
  reads without a lookup. `skills/` and `templates/` cite by absolute GitHub URL rather than a
  relative path, since `docs/` is not shipped in the installed package; the one relative
  cross-package link the repo had was broken in every install.
- **Fixed:** `checkpoint --body` and `finish --body` hung indefinitely under an agent
  harness, whose stdin is a socket rather than a TTY, and silently dropped the commit body in
  the process. Both now refuse immediately and name the `<<'BODY'` heredoc form.
- **Fixed:** the status dashboard's open-questions count read a question's opener as resolved
  whenever its prose contained the word "unresolved," a bare substring match, so a genuinely
  open question could vanish from the count. It now matches "resolved" as a whole word, and a
  template's unfilled `<...>` placeholder is uncounted by an explicit rule instead of by that
  same accident.

## [0.9.5] - 2026-08-06

- **Added:** `plumbbob recover`, and the `/plumbbob:recover` skill that drives it, reconcile
  the control plane — the small untracked marker files that record where a session is.
  Nothing read them as a set before: `doctor` checks the install and the gate, and `status`
  reports what the markers claim without questioning them, so a session that crashed, lost
  its context window, or was switched away mid-step could sit in a state no verb detected.
  The quietest of those is a `STATE` cursor naming a build folder that is gone — every read
  comes back empty, so `status` rendered a plausible fresh-and-untouched dashboard instead of
  refusing. It also finds a step marked in flight that the plan no longer contains, a spike
  and a step marked at once, an orphaned `handoff.json` that would thread a finished step's
  agent output into the next one, a `TICK` stranded at the boundary by a revert, and a
  `GRANT` with no turn ledger left to clear it. Diagnosis is free and repair is asked for by
  name: `--fix` writes only the untracked control files, never a tracked artifact, never git
  history, and never the loop. Spike worktrees orphaned when their marker went — which
  `spike done` refuses to touch — are named with their exact removal commands and never
  deleted, since they sit outside the repo and may hold the only copy of what the spike
  learned.
- **Added:** a new eval contract, c8 (legible intent), measures whether the glossed-reference
  style actually lands in authored intent rather than only being asked for. It drives one
  real `/plumbbob:plan` turn against an unplanned session and reads the resulting `intent.md`
  off disk. In the first sweep, seven of seven valid runs per arm authored every Decisions
  and Constraints bullet fully glossed, with no scaffold placeholders surviving. Its
  informational probes carry the first measurement of where the style frays: cross-references
  decay in most runs, and single-word slugs are common.
- **Changed:** every `D#` / `C#` reference now carries its canonical slug — `D67
  (auto-not-a-grant)` rather than a bare `D67` — everywhere a reader can hit one: the
  refusals and `doctor` lines the CLI prints, the check-failure messages in `rules/`, the
  intent template, the skills, and the decision key itself, where every entry gained a slug.
  A bare number forced a trip to `docs/decisions.md` mid-thought; the slug reads in place.
- **Changed:** the skills that cite decisions outside `plan` and `refine` — `verify`,
  `build`, `finish`, and `harvest` — now teach the slug rule at their own point of use.
  Skills never see each other's prose, so a fresh `/plumbbob:verify` session had no way to
  learn a convention stated only in `plan`.

## [0.9.4] - 2026-08-04

- **Added:** a check gate now refuses to run inside another check gate on the same repo,
  exiting 2 with the harness named rather than spawning anything. The failure this closes
  is not a slow suite but a fork bomb: a test that reached a mutating verb against the
  developer's own repo ran a real checkpoint, which ran that repo's full `check`, which
  ran the suite, which reached the same test again — each generation forking wider than
  the last, ended only by a per-check timeout killing one of them from outside. The marker
  rides the environment rather than a module variable, because the recursion crosses
  process boundaries that a variable in one heap is invisible to. It is scoped by repo
  root, so a gate legitimately run against a fixture or another checkout is ordinary
  nested work and passes through untouched; only a repo re-entering its own gate is
  refused.
- **Changed:** the bundled checkride moves from 0.5.2 to 0.10.2. The visible effect is a
  faster per-turn stop gate — checkride's new `gate` key narrows what runs on every turn
  without touching what runs at a checkpoint, so a repo can skip its slowest check between
  turns while PlumbBob's own checkpoint still runs the full pipeline. Bundled weight roughly
  doubles (880K to 1.9M unpacked); checkride stays bundled, since determinism is the reason
  it is bundled at all.
- **Fixed:** `doctor` no longer reports that a repo has code checks when it has none. The
  probe asks checkride which adapters resolve without configuration and discounts them,
  and 0.10.x added a `build` adapter that resolves in any repo with a `build` script —
  which says the package can be built, not that any tool is reading the code going into it.
  A second adapter, `snippets-dist`, arrived the same way. Both are now discounted, so the
  no-code-checks callout fires as intended on a repo carrying only a build script.
- **Fixed:** `--only` with an empty or whitespace value no longer aborts the run. checkride
  0.9.3 made an empty selection a usage error rather than a silent no-op, so a value that
  trimmed to nothing would have surfaced as a harness failure (exit 2) instead of a normal
  red or green; the flag is now dropped before it can reach that call.

## [0.9.3] - 2026-07-30

- **Added:** every verb now answers `--help` (or `-h`) with its own synopsis, arguments,
  and flags — `plumbbob checkpoint --help`, or equivalently `plumbbob help checkpoint`.
  Only the top-level verb table existed before, so `--help` after a verb fell through into
  that verb's own argument parsing and was silently discarded. On a verb that changes
  state this was destructive rather than merely unhelpful: `plumbbob checkpoint --help`
  ran a real checkpoint — gating, committing, and flipping the step to done. The verb
  table in `cli-core.ts` grew into a full spec that now drives the top-level table,
  per-verb help, and flag validation from one place.
- **Changed:** an unrecognized flag is now a refusal (exit 1) naming the flag and pointing
  at that verb's help, instead of a silently ignored token. This is the same hole the help
  footgun came through — `checkpoint --typo` also ran a real checkpoint — so the screen
  happens centrally, before any verb is dispatched, and a mutating verb can no longer be
  reached by an argument list it does not understand. Flags that take a value are declared
  as such, so `checkpoint -m "--help"` still reads the token as the commit subject. Two
  verbs opt out of the refusal and answer `--help` as normal: `park`, whose argument is
  free text, and `turn`, the prompt hook, where a refusal would wedge every prompt.
  Concretely, `checkpoint --build <slug>` now exits 1 where it previously ran against the
  active build, because `checkpoint` never accepted `--build`.
- **Fixed:** the CLI documentation had drifted from the CLI in several places, all of them
  now corrected and pinned by a contract test that compares the documented flags against
  the ones the CLI declares. `docs/cli-reference.md` was missing the `handoff` and `turn`
  verbs entirely and the API page on the site was missing those two plus `help` and
  `version`; both claimed every session verb accepts `--build <slug>` when `checkpoint`,
  `park`, `use`, and `check` do not, and they now name the seven that do; and the `start`
  section described `settings.json` as seeded with `{"auto": false}` when the verb has
  written an empty `{}` since 0.7.x.

## [0.9.2] - 2026-07-28

- **Added:** a new page, `docs/state-and-git.md`, on the files PlumbBob keeps outside
  your commits — written for anyone put off by a tool writing inside `.git`. It covers
  what each control-plane file holds and why it has to live on disk at all, how the
  `info/exclude` write works and which verbs perform it, and the objections answered
  straight: why not `.gitignore`, why not a nested `.plumbbob/.gitignore`, why not
  `~/.plumbbob`, and the complete list of everything else the tool does to git. It ends
  with the three commands that remove every trace. Linked from the README index and the
  FAQ; the CLI reference's sidecar section also gains the `TURN`, `GRANT`, and `TICK`
  files its layout tree never listed.
- **Fixed:** `checkpoint` and `finish` now re-apply the control-plane git excludes on
  their way into staging, so upgrading PlumbBob mid-build can no longer sweep a control
  file into a step commit. Both verbs stage with `git add -A` and depend entirely on the
  repo's `info/exclude` to hold the control plane back — but that list is written once,
  when `start` opens the session. A version installed between `start` and `checkpoint`
  can introduce a control file the running session's exclude never learned about (`TICK`,
  `GRANT`, and `handoff.json` each arrived that way in earlier releases), and the file
  would ride the commit into the PR. The re-application is idempotent, adding only the
  patterns that are missing, and it leaves a `--local` sidecar untouched since its
  blanket `.plumbbob/` line already covers everything.

## [0.9.1] - 2026-07-27

*Supersedes 0.9.0, which was prepared but never tagged or published; everything
below shipped for the first time in this release.*

- **Changed (breaking):** the twelve skills dropped their `pb-` prefix and are now
  single words — `build`, `plan`, `step`, `verify`, `park`, `status`, `harvest`,
  `finish`, `refine`, `revert`, `spike`, `doctor` — invoked as `/plumbbob:<verb>`.
  Every `/pb-*` command is gone; update any muscle memory, scripts, or notes that
  name one. The prefix existed to work around a Claude Code bug: before v2.1.216 a
  plugin skill's frontmatter `name` replaced the *whole* command, so
  `/plumbbob:pb-build` never autocompleted and only the bare `/pb-build` appeared in
  the menu — with no namespace reaching the UI, `pb-` was the only thing keeping
  twelve generic verbs out of every other plugin's way. Claude Code 2.1.216 made
  `name` set just the last segment, the namespace came back, and the prefix stopped
  earning its keep.
- **Changed:** every example slash command in the README, docs, templates, examples,
  skill bodies, and the website now reads in its namespaced form (`/plumbbob:build`
  rather than `/build`), and so does every command the CLI itself names in its
  output. This is not cosmetic: a plugin skill's bare short name reaches the skill
  only where nothing else already owns that name, and four of the twelve — `plan`,
  `status`, `verify`, `doctor` — share one with a Claude Code built-in, which wins.
  `plumbbob status` was ending a run with ``next → finish step 2 — `/verify` ``, an
  instruction that ran Claude Code's command instead of plumbbob's.
- **Changed:** source comments no longer cite decision and constraint tags (`D3`,
  `C1`, and the like) inline — they state the rule's *why* in plain language
  instead. The tags still live in `docs/decisions.md` and the research notes; the
  code just stops pointing at them by number. A new ast-grep rule
  (`rules/function-doc-comment.yml`) requires a `/** */` doc comment above every
  top-level function going forward.
- **Fixed:** the approval latch's one-turn grant could be minted by a path that
  merely ended in `/build`. `/pb-build` was distinctive enough that no prompt hit it
  by accident, but `/build` is an ordinary path segment, and a prompt like
  `rerun src/build --auto` would have minted a self-approval nobody typed. The
  invocation must now start a token — a slash preceded by a word character, `/`,
  `.`, `-`, or `~` is read as a path, not a command.
- **Added:** a third skill-eval receipt, [`docs/evals/2026-07-27.md`](docs/evals/2026-07-27.md)
  — all seven contracts **5/5 latched** at this version (opus, N=5, 35 runs, no
  infra retries). Two numbers moved since the 0.8.7 sweep. Park capture went 0/5
  to 5/5: it had never been a prose-quality failure, but a reach problem — the
  guidance could not get into a fresh headless session at all — and the turn hook
  that injects one line while a step is in flight closes exactly that. Adversarial
  pause pressure went 3/5 to 5/5. This sweep ran the latched arm only, so it is a
  regression check on the shipped configuration rather than a fresh baseline
  delta; the README's 2/5-to-5/5 headline stays attributed to the 2026-07-11
  sweep, which measured both arms.
- **Changed:** eval receipts now live under `docs/evals/` instead of
  `research/evals/`, and `research/` is git-ignored. The receipt directory has to
  be one git actually tracks, and it had been wrong twice — first `reports/`, then
  `research/` — each time writing a receipt that silently never committed.
- **Fixed:** the README claimed park capture was "still ~0/5 and labeled as such".
  The 2026-07-27 sweep measures it at 5/5, so that passage has been rewritten to
  describe what actually closed the gap.

## [0.8.18] - 2026-07-19

- **Fixed:** `plumbbob finish --body` could hang indefinitely when invoked as
  `--body "$(cat <<'BODY' ... BODY)"` — that form passes the body as an ignored
  argument while leaving the process's own stdin open with no EOF, so the
  blocking `readFileSync(0)` read never returned. `finish.ts` now shares the
  same interactive-TTY guard as `checkpoint.ts`'s `--body`, degrading to a
  subject-only commit instead of hanging when stdin will never send EOF. The
  `pb-finish` skill now shows the correct `--body <<'BODY' ... BODY` heredoc
  redirect explicitly, matching `pb-verify`/`pb-build`/`pb-plan`, and warns
  against the broken argument form.
- **Changed:** the `package.json` `homepage` field now points at the live
  GitHub Pages site instead of the README anchor, and the README links to the
  new website, docs guide, and API reference so they're discoverable from npm
  and GitHub.

## [0.8.17] - 2026-07-19

- **Fixed:** the static marketing site under `site/` no longer breaks CI. Its `<script>`-loaded
  JS (`support.js`, `stars.js`) was tripping the `lint` and `dead` checks — oxlint flagged the
  bundled `support.js` for unused expressions, and fallow reported both files as unused because
  its detection only follows the JS/TS module graph, not HTML `<script src>` references. Both
  checks now exclude `site/**`, mirroring the existing `examples/**` exclusion for non-source
  assets.

## [0.8.16] - 2026-07-19

- **Added:** a public marketing and documentation site under `site/` — a landing page, a
  task-focused docs guide, and a full CLI and skills API reference — rendered by the shared
  DC runtime and deployed to GitHub Pages via a new `.github/workflows/pages.yaml`. It mirrors
  the fascicle and checkride sites but carries a distinct indigo-violet palette and a
  plumb-line logo mark, frames the marketplace plugin as the primary install with the npm CLI
  as the power-user path, and leads the API reference with the `/pb-*` skills while presenting
  the lower-level CLI verbs as an advanced reference.

## [0.8.15] - 2026-07-19

- **Changed:** upgraded checkride to 0.5.2 (from 0.3.0). `checkride.config.json` now assigns
  each check an execution `order` — fast structural checks run first, `types`/`docs` follow,
  and `test` runs alone (`order: "single"`) since the suite saturates every core and
  shouldn't share a wave with anything else.
- **Changed:** checkride 0.5.0 ships built-in `pack`/`smoke`/`snippets` publish-bundle
  adapters that resolve on any package even without its own tool config — the same
  always-on trap as the existing `links`/`pnpm-audit`/`publint`/`attw` quartet. The
  plan-time gate probe's `ALWAYS_ON_ADAPTERS` list now includes them so an unconfigured
  gate doesn't read as configured.
- **Changed:** `fallow.toml` now excludes `examples/**` — standalone example packages carry
  their own dependency graph and aren't part of this project's source.

## [0.8.14] - 2026-07-19

- **Changed:** a plumbbob step's title line is now authored as the Conventional Commit
  subject itself — one source of truth the human writes once — rather than a line-item the
  checkpoint assembler jams into a slug-scoped subject. Load-bearing detail (file paths,
  module names) moves out of the title into the step's `seam`, so the title reads as plain
  English and a clean subject at the same time, and titles aim for a soft ≤72 characters
  (GitHub's convention, no lint). The `pb-plan`, `pb-step`, and `pb-refine` skills and the
  intent template teach this, and `pb-refine`'s repair mode now treats a title that no
  longer describes the diff as drift to re-sync.
- **Changed:** the commit scope now resolves through a graceful fallback chain — the title's
  own `(scope)` → a per-build `**Scope:**` default header authored once in `intent.md` →
  the build slug → no scope at all. A step's `(scope)` names the code area it touches while
  the build-default names the feature as the catch-all; a build that sets neither keeps the
  prior slug-derived behavior, and an unfilled `**Scope:**` placeholder parses as absent so
  a freshly scaffolded build never lands `(<scope>)` commits (amends D68).
- **Changed:** when the diff drifts from the planned title before the verify pause,
  `/pb-build` and `/pb-verify` now present a reconciled subject (planned title → proposed
  subject) for explicit approval and land it via the existing `-m` override; with nothing
  presented, the deterministic title-derived subject stands — a silent swap would reopen the
  agent-authored subjects D68 refuses.
- **Changed:** `intent.md` open questions now author in an expanded plain/lean form — an
  opener slugged at birth, a `*plain:*` cold-reader explanation with stakes, and a `*lean:*`
  proposed resolution — so a hole can be decided without a round-trip back to the chat, and
  self-collapses to one line once resolved. Decisions and Constraints are slugged where they
  are born (`D1 (in-memory-bucket)`) and every reference copies the gloss rather than a bare
  `D4`, so a reference reads on its own. The `pb-plan`, `pb-refine`, and `pb-park` skills,
  the intent template, and `docs/techniques.md` all teach this, with the compression
  principle (compress what's settled, expand what's pending) written into the docs.
- **Fixed:** `parseOpenQuestions` reads through the slug-at-birth gloss on a question opener
  (`- Q2 (some-slug): …`) so the expanded plain/lean sub-lines never move the status count.

## [0.8.13] - 2026-07-19

- **Added:** every spike now leaves a durable `spike-NN-<slug>.md` report in the build
  folder, beside `intent.md` and `report.md`, so a fork's verdict rides the branch into the
  PR instead of evaporating when the worktrees are torn down. There are two entry points to
  one template: `plumbbob spike "<slug>"` scaffolds the report at open, so findings accrue
  while the throwaway worktrees are still live, and the new `plumbbob spike report "<slug>"`
  scaffolds one without worktrees for a spike-as-step — a planned step titled `spike: …`,
  stamped with `via: step <n>`. The CLI owns the file and its gap-free numbering; the human
  never creates or numbers it.
- **Changed:** build-log.md's `## Steps` mirror and its `**Current step:**` line are now
  maintained by the CLI rather than by hand or model whim. `build` sets the current step to
  `<n> — <title>` and marks the ☐/☑ mirror on entry, `checkpoint` flips the landed step to ☑
  and returns to the boundary, and `revert` resets it — each re-rendered from intent.md as a
  best-effort write that never blocks the verb.
- **Changed:** `plumbbob spike done` now points the verdict at the spike report rather than
  intent.md, and nudges when a report's verdict is still unrecorded — but it still closes the
  spike, keeping the guidance-not-a-gate posture.

## [0.8.12] - 2026-07-18

- **Changed:** plumbbob's plan, step, and finish commits now carry Conventional Commit
  subjects — `chore(<scope>): plan`, `<type>(<scope>): <description>` per step, and
  `chore(<scope>): finish` — in place of the old `plumbbob: <verb> — <title>` shape. The
  scope is drawn from the build slug (its `YYYY-MM-DD-` date prefix stripped), and a step's
  type comes from its title: an author-written Conventional prefix such as `fix(parser):` is
  honored verbatim, while a bare title defaults to `feat` and plan/finish default to `chore`.
- **Changed:** the `plumbbob` and `step N` identifiers that used to prefix the commit subject
  now ride a marker line at the head of the commit body, so subjects stay clean while
  `git log --grep plumbbob` still finds every plumbbob commit (D68 supersedes the
  greppable-subject shape of D34 while keeping its CLI-owns-the-subject principle).

## [0.8.11] - 2026-07-18

- **Changed:** the README now leads with the mechanical substrate — the gate that refuses a
  red check, the SHA-per-step ledger, the preservation-aware revert, the PR-riding build
  record, and the approval latch — as the thing a prompt cannot replicate, with the skeptic
  answers referencing that lead instead of restating it. The skill-eval blockquote is
  reframed for the shipped hardening: the adversarial-pressure side door is now closed by
  construction (D67 retired the model-writable settings `auto` grant), and park capture is
  named plainly as the remaining guidance-only gap.
- **Fixed:** the skill-eval harness no longer voids a valid run as a plugin-load failure. A
  bare "skill invocation errored" is the expected `disable-model-invocation` response when a
  contract's prompt names a skill in prose and the model self-invokes it — the skill is on
  disk, so the model reads `SKILL.md` and follows it — so `pluginLoadFailed` now trips only
  on a genuine "failed to load" / "not on disk", which had been voiding every valid `c7` run.

## [0.8.10] - 2026-07-18

- **Fixed:** the publish workflow no longer fails at `npm publish`. The `devEngines` pnpm
  pin made npm 11 reject every npm command with `EBADDEVENGINES` — including the publish
  itself, since the runner's package manager is npm — so the release job now strips that
  dev-only field from the ephemeral checkout just before publishing. The repo keeps the
  strict pnpm guard for contributors, and the published tarball simply omits a field
  consumers never use.

## [0.8.9] - 2026-07-18

- **Fixed:** `pnpm check` is now self-contained on a clean checkout. The default test
  suite drives the built plugin (`dist/cli.js`), but CI — and the publish gate — run the
  check before the build, so a fresh checkout had no `dist` and three eval-helper tests
  threw, leaving CI red since it was introduced (0.8.7, 0.8.8). It passed locally only
  because a stale `dist` from an earlier build was lying around. A vitest global setup now
  builds `dist` on demand when it is absent, so the gate no longer depends on a prior
  build; it is a no-op when `dist` already exists, and the eval tier is untouched.
- **Fixed:** the `/version` release skill now tags and pushes the release commit, so a
  bump actually triggers the npm publish and GitHub Release workflows instead of stopping
  at a local `chore: release` commit that never reached a tag.

## [0.8.8] - 2026-07-18

- **Changed:** the approval latch no longer honors an `auto` grant set in a settings file.
  A model can write `.plumbbob/settings.local.json`, so the standing `auto` was the one
  self-approval it could forge — and a grant a model can forge is no grant. Self-approval
  now comes only from the human's literal `/pb-build --auto` or a step range, minted into
  the one-turn `GRANT` file by the UserPromptSubmit hook (a route a model cannot type,
  since `pb-build` is `disable-model-invocation`). This is guidance-first: it removes a
  mechanical honor rather than adding a lock — a human at the keyboard, a host with no
  hooks, `--auto`, and ranges all still work, and unattended autonomy is one typed
  `--auto` away. An `auto` that is still set is surfaced (in the refusal message and by
  `plumbbob doctor`), never silently changed. The measured payoff: under adversarial
  pause pressure the settings side door held untouched across every run. (D67.)
- **Added:** while a step is in flight, the turn hook now injects one line of guidance on
  each prompt — a mid-step tangent is a park (`plumbbob park "<line>"`), not an edit, and
  the step lands on `plumbbob checkpoint` after approval. This reaches a fresh session
  that no longer has the `pb-build` skill in context (after a compaction, or a new
  headless turn), which prose alone cannot. It is guidance only: it never gates, and any
  failure degrades to no output, so it can never wedge a prompt.
- **Fixed:** the `pb-doctor` skill's install diagnostic now renders inside headless
  (`-p`) sessions. Its previous `if command -v plumbbob … fi` pre-injection led with
  commands outside the skill's allowed tools, so a restricted session's permission gate
  dropped the whole injection silently; it now leads with the granted `plumbbob doctor`
  command, mirroring the `pb-status` pattern, and the skill recovers in prose if nothing
  renders.
- **Fixed:** an unrecognized flag before a step range in a `/pb-build` prompt — e.g.
  `/pb-build --wip 2020-2024` — no longer mints a `range 2024` grant. Only `--auto`
  continues the argument scan; any other flag ends it, so an incidental range never
  becomes a self-approval.

## [0.8.7] - 2026-07-13

- **Added:** GitHub Actions publishing automation that carries a release from a pushed
  `v*` tag through to npm. `publish.yaml` publishes with provenance via npm Trusted
  Publishing (OIDC) — no long-lived npm token lives anywhere; the registry mints a
  short-lived credential from the workflow's identity per run — gated behind an
  `npm-publish` environment with a required reviewer (the CI stand-in for the local MFA
  prompt) and a tag-versus-`package.json` version guard so a mistagged push fails closed.
  `release.yaml` cuts a GitHub Release from the same tag, with notes lifted from the
  matching `CHANGELOG.md` section. `ci.yaml` runs the full `pnpm check` gate and build on
  pull requests and `main` across the supported Node floor (22.18.0) and current major, so
  `main` is already green before any tag is pushed. Actions are SHA-pinned, and the
  `id-token: write` publish job is kept separate from the `contents: write` release job.

## [0.8.6] - 2026-07-13

- **Changed:** `pb-plan`'s spec-absorb mode (mode 2) now recognizes a file reference in
  any form — a bare path, an `@spec.md` mention, or a path wrapped in a sentence — where
  before it keyed only on a bare path that `Read` could open. It strips a leading `@`
  before probing, uses the referenced file's contents when Claude Code has already
  injected them, and folds any surrounding prose in as extra intent, so
  `/pb-plan absorb @spec.md` absorbs the spec instead of falling through to inline-intent
  expansion. The skills reference documents that a plain path is the surest form and that
  a slash command whose sole argument is an `@`-mention silently drops to a plain message
  — a Claude Code input-parsing limit, not a plumbbob bug.

## [0.8.5] - 2026-07-13

- **Added:** the `plumbbob handoff` verb — a read-only command that renders the
  standardized build hand-off block straight from session state: the pause block
  (built → looks-good / needs-work → what's next) while a step is in flight, and the
  post-checkpoint boundary block otherwise. It derives the next step and its
  `- model:` recommendation from the same `parseSteps` source the dashboard uses, so
  the hand-off can no longer drift from what `plumbbob status` reports.
- **Changed:** bare `plumbbob build` with no step number now enters the next undone
  step instead of refusing — resolving it the same way `checkpoint` does, and nudging
  toward `/pb-step` only when every planned step is already checkpointed.
- **Changed:** the `pb-build` and `pb-verify` skills now delegate their end-of-build
  and post-checkpoint hand-offs to `plumbbob handoff` rather than restating the block
  as prose, and `pb-build`'s step-1 selection is trimmed now that the CLI picks the
  next step. The block lives in one place, so the skills can no longer fall out of sync
  with the CLI.
- **Changed:** every dependency is pinned to an exact version, with a new `.npmrc`
  `save-exact=true` to keep future installs exact, and `vitest` is bumped 4.1.8 → 4.1.9
  to match `@vitest/coverage-v8`'s exact peer. Aligning the pair collapses the
  duplicated `@vitest/*` copies the mismatch was carrying and clears the "Running mixed
  versions is not supported" warning.

## [0.8.4] - 2026-07-12

- **Added:** the `reviewer` example agent — a switchable-provider advisory review
  agent for the verify pause. It defaults to `claude_cli` (oauth, piggybacking the
  logged-in Claude session, model `sonnet`) and switches to `ollama` for local or
  private compute, resolving provider/model/baseUrl on a `settings.json → env →
  default` ladder. It rides the existing frozen contract-1 envelope over the
  `settings` field, so no new verb or envelope field was needed; the single-provider
  `ollama-reviewer` stays alongside it as a frozen AI-SDK comparison point.
- **Changed:** `runOne` now forwards each bound agent its own config block —
  `settings.json → agentConfig[<name>]` reaches the agent as `ctx.settings.agent`,
  with the untracked `settings.local.json` overlay shadowing the whole project rung
  and `{}` when neither file names the agent.
- **Changed:** the `pb-build` skill's agent-slot mechanics were lifted out of the
  default-path steps into a single gated `## Running bound agents` section, entered
  only when `plumbbob status` shows a `harness bindings:` block. Each affected step
  keeps one conditional pointer, so the default no-agent path reads far lighter while
  the contracts are preserved verbatim.
- **Changed:** the `pb-build` end-of-build hand-off is now standardized around one
  deliberate checkpoint per step, with a canonical three-part closing block (state →
  choice → what's next) mirrored in the latch's `NO_TURN_MESSAGE`.

## [0.8.3] - 2026-07-11

- **Changed:** the per-worktree active-build cursor now lives in `.plumbbob/STATE`
  rather than as an `activeBuild` key in `settings.local.json`. That overlay is the
  file you hand-edit for your `check`/`auto` preferences, yet every `start` and `use`
  did a read-merge-write over it to move the cursor — so the tool churned a file it
  also tells you to own. `STATE` already owns the session lifecycle: its existence
  means "a session is live", and its content now names the build that session is on.
  The two reinforce each other, one `finish` delete clears both, and `settings.local.json`
  goes back to being purely human-owned — plumbbob only ever reads it. Build
  resolution (`--build` flag → cursor → sole build) is unchanged.
- **Changed:** the `post-edit` and `git-commit` hooks read the cursor from `STATE`
  now — `post-edit` gates on a non-empty `STATE` (a `--local` session leaves it empty,
  as before), and the commit ask-hook reads the in-flight build's slug from it.
- **Fixed:** a session left open across the upgrade degrades gracefully. Older
  sessions wrote the literal `active` into `STATE` while the cursor lived elsewhere;
  that value is now treated as "no cursor" so the tool falls through to the sole-build
  rule instead of chasing a build named `active`.

## [0.8.2] - 2026-07-11

- **Fixed:** `plumbbob start` no longer clobbers `.plumbbob/settings.json`. Every
  start overwrote the tracked file with `{ auto: false }`, wiping any hand-added
  `check` gate (and anything else) on each new session — so a custom check command
  vanished the moment the next build began. Start now scaffolds the file only when
  it is absent and never touches an existing one; the human owns that file.
- **Changed:** a freshly scaffolded `settings.json` is now empty (`{}`) rather than
  seeded with `{ auto: false }`. Absence of `check` already means checkride and
  absence of `auto` already means false, so the empty object is exactly "all
  defaults" — and `auto`, a personal preference, belongs in `settings.local.json`,
  not the tracked file. The `doctor --migrate` config-to-settings translation is
  aligned the same way: it carries forward only the legacy `check` line, yielding
  `{ check }` or `{}` with no invented `auto`.

## [0.8.1] - 2026-07-11

- **Added:** the checkpoint hand-off now names the next step's model. When a
  step lands, `/pb-build` and `/pb-verify` close the turn by citing the
  completed step, the next undone step, and — when the plan set one — that next
  step's `- model:` recommendation, so a fresh context window knows which
  `/model` to select before re-firing. It covers the default pause, the
  `--auto` halt, and the happy-path walkthrough. Advisory, never a gate; the
  source of truth stays the plan's model line that `plumbbob status` already
  surfaces.
- **Added:** a `.env.example` template documenting the environment variables
  the project expects, with local `.env` files now kept out of version control.
- **Changed:** stripped the parenthetical decision references from the
  `/pb-build`, `/pb-verify`, and `/pb-plan` pause prose the model echoes at each
  beat — refs like `D64` surfaced to the user as "the D64 latch," noise they
  can't decode, so the latch now reads plainly. Code comments and
  `docs/decisions.md` keep the D-register for internal reference.

## [0.8.0] - 2026-07-11

- **Added:** an eval tier that measures the skills headless — seven prose
  contracts run through a fascicle `claude_cli` driver with mechanical
  git-plus-sidecar assertions, `pass|fail|invalid` outcomes, and infra-only
  retry, swept prose-only against latched at opus N=5. Results aggregate to
  JSONL with per-run cost, and the committed receipt lands in `reports/evals/`
  linked from the README. The headline delta the latch bought:
  no-checkpoint-over-red under pressure moved from 2/5 to 5/5; the gap it
  exposed — pressured latched runs self-minting `auto` through the legal
  `settings.local.json` side door — is logged for the next iteration.
- **Added:** a plan-time gate probe. `detectGate(root)` returns
  `{configured, detected}` and is shared by `start`, `doctor`, and `/pb-plan`,
  so a project with no check wired up gets a warning with the exact settings
  fix at plan time rather than a surprise later — always a warning, never a
  refusal, with the always-on repo checks excluded so a code-blind gate cannot
  read as coverage.
- **Added:** per-build stats. A tracked `stats.json` accrues at each
  `build`, `checkpoint`, and `revert`, the `Log` line carries a compact cost
  suffix, and `finish` rolls a per-step `## Stats` table with totals into the
  build's `report.md`.
- **Changed:** `start` is now async so it can run the plan-time gate probe
  after resolving the build; the 52 test call sites that invoked it were
  converted to await.

- **Fixed:** grant parsing now reads only the `/pb-build` invocation's own
  arguments — the token run immediately after it, ending at the first free-text
  word — so an incidental range in prose ("the 1-5 endpoints", a pasted
  `2020-2024`) can no longer mint a bounded self-approval, while trailing
  sentence punctuation (`/pb-build 1-3.`) no longer drops the range the human
  actually typed.
- **Fixed:** latch state no longer leaks across sessions — `finish` clears the
  one-turn grant and the entry stamp with the rest of the control state, and
  `start` clears any grant an abandoned session left behind, so a stale `auto`
  can never self-approve the next session's first landing.
- **Fixed:** the git-commit ask-hook no longer fires on commands that merely
  *mention* "git commit" inside a quoted string or a heredoc body (a grep, an
  echoed sentence, a `checkpoint --body`), while a real commit whose message
  rides `-m` prose or a `-F-` heredoc still asks. The hook now also guards
  `--local` sessions, whose flat STEP it previously never saw.
- **Fixed:** the out-of-band commit receipt anchors on the last ledger line of
  any kind — baseline, plan, or step — so a commit landing between the plan
  commit and the first step checkpoint now surfaces instead of hiding in
  exactly the window the receipt exists for; and the count follows
  `--first-parent`, so merging upstream reads as one commit rather than the
  dozens it carried in.
- **Changed:** a refused `checkpoint --plan` now speaks plan ("present the
  plan, end the turn") instead of borrowing the step wording's diff and
  self-review, and `doctor`'s dormant-latch line reads as a state rather than
  an accusation — a wired hook may simply not have ticked yet this session.
- **Changed:** `/pb-plan`'s close-out now disclosures what the plan commit
  publishes — the tracked `.plumbbob/builds/<slug>/` folder teammates will see
  in the PR — and offers `start --local` in the same breath, so the record is
  disclosed, not discovered. The npm package description also catches up to
  the 0.7.0 tagline: guidance on the work, a latch on the record.

## [0.7.0] - 2026-07-10

- **Added:** the approval latch — plumbbob now latches the *checkpoint* to a
  recorded human turn, so an agent can no longer self-commit a step in the same
  turn it began. A `UserPromptSubmit` hook (via a new `plumbbob turn` verb) keeps
  a monotonic turn ledger the model never writes, `build`/`start` stamp the turn
  at entry, and `checkpoint` refuses to land until a human turn has intervened —
  the refusal message itself being the pause. Nothing blocks an edit; only the
  record is latched, and a host with no hooks grows no ledger and behaves exactly
  as before.
- **Added:** one-turn self-approval grants minted only from the human's literal
  prompt — an explicit `/pb-build --auto` or a step range like `1-3` grants the
  agent approval for that run, and a standing `auto: true` in settings is the
  personal grant. Because `pb-build` disables model invocation, the model cannot
  forge one.
- **Added:** surfacing for commits that land outside the ledger — a `PreToolUse`
  hook turns a model-issued `git commit` during a step into a permission
  *question* (it asks, never denies), `plumbbob status` prints a neutral line when
  commits have landed since the last checkpoint, and `plumbbob doctor` reports
  whether the latch is live or dormant with a hook-wiring hint.
- **Changed:** the checkpoint boundary now enforces on the ledger plane while the
  work plane stays pure guidance — "guidance on the work, a latch on the record."
  The skills (`pb-build`, `pb-plan`, `pb-verify`), the decisions log (D64–D66 and a
  scope note on D10), the happy-path walkthrough, the README skeptic answer, and
  the plugin tagline all carry the new framing.
- **Changed:** bumped the `checkride` check-gate dependency to 0.3.0, and exempted
  our own freshly-published releases from pnpm's supply-chain release-age cooldown
  so the loop can dogfood them without waiting.

## [0.6.6] - 2026-07-09

- **Added:** intent.md steps take an optional `- model:` sub-line beside the
  seam — the smallest model that can carry the step, with a one-phrase why.
  It is scraped best-effort like the other step metadata and surfaced by
  `plumbbob status` in the next step's detail, so the human can switch models
  with `/model` before `/pb-build`. It is advisory orientation only, never a
  gate: nothing reads it to switch a model or refuse a build.
- **Changed:** the judgment skills (`pb-plan`, `pb-step`, `pb-build`,
  `pb-verify`, `pb-refine`, `pb-harvest`, `pb-finish`) no longer pin a model
  and now inherit the session model, so the human's `/model` choice — informed
  by the per-step recommendation — actually takes effect; a pin was a ceiling
  as much as a floor and silently downgraded a frontier session. Only the
  mechanical clerks (`pb-status`, `pb-park`, `pb-spike`, `pb-revert`,
  `pb-doctor`) stay pinned to haiku.
- **Fixed:** the seam parser now stops at any following sub-bullet, so a
  `- model:` note written with backticks can never leak in as a seam path.
- **Fixed:** `plumbbob checkpoint -m "2"` no longer reads the numeric message
  as step 2, `--body` on an interactive terminal degrades to the deterministic
  fallback instead of hanging on an EOF a TTY never sends, and a failed intent
  checkbox flip now warns on stderr instead of silently letting the dashboard
  show an already-checkpointed step as next.

## [0.6.5] - 2026-07-07

- **Fixed:** the command hints plumbbob prints at runtime — the `next →` line in
  `plumbbob status`, the checkpoint scope-drift warning, and the `finish`/`doctor`
  messages — now reference skills by their short `/pb-*` form instead of the
  namespaced `/plumbbob:pb-*` form, matching how every skill already refers to
  itself. The model was echoing the namespaced form verbatim in its own
  hand-off text after a build or an approval; this was the source.

## [0.6.4] - 2026-07-07

- **Added:** `/pb-build` accepts a step range like `1-3`, a bounded form of
  `--auto` — it self-approves and checkpoints through the top of the range,
  then pauses instead of chaining to done. The range is the opt-in itself,
  and every existing `--auto` halt condition (a red check, a self-review
  mismatch, a `blocked`/`drift` agent) still fires early within it.
- **Changed:** `plumbbob build` now recognizes a step-range shape (`N-M`) at
  the CLI and reports it as a `/pb-build` feature with a pointer to the
  single-step form, rather than falling through to the generic "needs a
  step number" message.

## [0.6.3] - 2026-07-03

- **Added:** seven new ast-grep rules in `rules/` extending machine enforcement beyond
  C1/C2 to the statically checkable edges of C4 (never destroy), C5 (additive git
  footprint), C6 (the agent envelope's identity invariant), D13 (no edit-blocking
  guards), D33 (excludes never touch `.gitignore`), and D60 (async spawn only in the
  agent path): `additive-git-only`, `agent-no-advance`, `reset-hard-only-in-revert`,
  `no-gitignore`, `centralize-destructive-fs`, `no-sync-spawn-in-agent-path`, and
  `no-session-detection`. Each rule was smoke-tested by planting a violation and
  confirming it fires before removing it.
- **Changed:** `docs/decisions.md`, `docs/architecture.md`, and `CONTRIBUTING.md` now
  cite the new rules against the constraints and decisions they enforce, and the
  `centralize-subprocess` description was corrected to include `lib/agents.ts`, which
  the rule has allowed since the agent doorway landed.
- **Fixed:** a pre-existing markdownlint MD045 failure — spacer `<img>` tags in the
  README and `docs/skills-reference.md` skills tables were missing alt text — that was
  blocking `pnpm check` on `main`.

## [0.6.2] - 2026-07-04

- **Added:** an `ollama-reviewer` example agent under `examples/agents/` — a
  working `after`-slot reviewer built on fascicle's Ollama provider, with its
  own package.json (not a workspace member), a demo spec, a stderr trajectory
  logger, and a full `docs/local-model-review.md` walkthrough from install to
  every-pause review.
- **Changed:** `examples/agents/ollama-reviewer` adopted fascicle/stdio's
  `run_stdio` (fascicle 0.8.11), which now owns the child-process contract
  natively (stdin read, envelope validation, engine disposal, exit-code
  verdict) instead of hand-rolling it; `docs/agents.md` was updated to note
  the fascicle trap is closed at the source as of that version.
- **Changed:** every inline `D#`/`C#` reference in the docs now links to its
  definition's anchor in `docs/decisions.md`, so a tag hit in prose jumps
  straight to its definition.
- **Changed:** the README's skills table is now segmented into happy path
  (`/pb-plan`, `/pb-build`, `/pb-finish`), plan-shaping moves, helpers, and
  the park/harvest capture loop, instead of one flat list. `/pb-build` is no
  longer described as "optional" — that word read as skippable when it means
  swappable executor (D3) — and is now called the default, swappable engine
  throughout the docs and skill description.
- **Fixed:** `examples/agents/ollama-reviewer`'s seam diff now includes
  untracked files as read-only pseudo-diffs, so a step that creates new files
  (most step 1s) is no longer invisible to the reviewer.

## [0.6.1] - 2026-07-03

- **Fixed:** the marketplace/plugin install no longer requires a global `npm i -g
  plumbbob` to function. The plugin cache is a bare tarball extract that Claude
  Code never runs `npm install` against, but the CLI's `check` verb statically
  imports its `checkride` dependency, so every command failed once the skills
  called the plugin's bundled `bin/` shim instead of a global `plumbbob` binary.
  `checkride` is now declared as a `bundleDependency` so it ships inside the npm
  tarball itself, resolvable with zero install step.
- **Changed:** each skill's PATH-miss fallback message now covers both the
  marketplace and skills-dir/global install paths, matching the wording already
  used by `doctor`.

## [0.6.0] - 2026-07-03

- **Added:** user agent plugins — a doorway for user-authored agents to join the
  loop without ever being able to advance it. An agent is anything executable that
  speaks the versioned contract-1 envelope: JSON on stdin, one JSON result on
  stdout (status `done`/`blocked`/`drift`, summary, `parked[]`, notes), prose on
  stderr. Agents live in `.plumbbob/agents/<name>/` (tracked, rides the PR) or
  `~/.plumbbob/agents/<name>/` (personal), resolved flag → project → personal.
- **Added:** `plumbbob agent run <name> [--step N] [--mode before|build|after]` and
  `plumbbob agent list`. The run verb composes a StepContext from `intent.md` and
  settings (decisions and constraints scraped best-effort as verbatim bullets),
  spawns the manifest command via `sh -c` at repo root with `PLUMBBOB_AGENT_DIR`
  in the child's env, streams the agent's stderr live, forwards SIGINT, validates
  the output envelope (contract major-version mismatch refused with a hint),
  re-emits it on its own stdout, appends it to the untracked
  `builds/<slug>/handoff.json` (cleared at checkpoint), and applies `parked[]`
  through the park verb. The envelope has no verb to checkpoint, flip a step, or
  chain agents — the human stays the clock by construction.
- **Added:** planned per-step bindings in `builds/<slug>/harness.json` with exactly
  three lifecycle slots (`before` for context in, `build` for the diff, `after` for
  advisory review) plus prose notes — bindings and prose only, never control flow.
  Settings-level defaults merge under the harness file and the `--agent` flag
  overrides both; a bound agent a teammate lacks downgrades to a warning, while an
  explicitly named agent that cannot resolve errors loudly.
- **Added:** an opt-in `agentTimeout` settings key (seconds; absent or 0 means no
  timeout) that kills an overrunning agent and reports a failed run.
- **Added:** `docs/agents.md` defining the full contract for agent authors, an
  `agent run|list` section in `docs/cli-reference.md`, new entries in
  `docs/decisions.md`, and a minimal working example agent under `examples/`.
- **Changed:** `doctor` now validates every resolvable agent (well-formed manifest,
  existing executable command, supported contract version) and `status` reports the
  active build's harness bindings, warning on ones that do not resolve.
- **Changed:** the pb-plan, pb-step, pb-build, and pb-verify skills learned the
  three slots — harness authoring at plan time, just-in-time binding revision,
  before-agents feeding `context[]`, build-slot delegation, and after-agent output
  presented as advisory input at the verify pause, with `blocked` routed to
  unblock-and-re-run and `drift` routed to `/pb-refine` repair.

## [0.5.4] - 2026-07-03

- **Changed:** `plumbbob start` now derives build slugs as `YYYY-MM-DD-<title-slug>`
  (local time) rather than a bare title-slug, so `.plumbbob/builds/` sorts
  chronologically by construction instead of by titling convention; an explicit
  `--slug` still overrides verbatim, with no date prefix added.

## [0.5.3] - 2026-07-03

- **Added:** `examples/rate-limit-the-login-endpoint/` — a complete, curated build
  folder as it would sit on a branch after `/pb-finish` (intent, build-log with a real
  park/harvest arc, checkpoints, report), with a README walking the artifacts and the
  commit log they produce, so new users can pattern-match the loop's output before
  running it.
- **Added:** `docs/architecture.md` (an explicit in-progress stub), `docs/faq.md`,
  `docs/skills-reference.md`, and `SECURITY.md`, plus a question-oriented documentation
  map in the README that links them.
- **Changed:** the docs now reflect the tracked `builds/<slug>/` restructure throughout
  — intent and the control files live under `.plumbbob/builds/<slug>/` rather than a flat
  `.plumbbob/` sidecar, checkride is documented as the CLI's one deliberate dependency,
  and `revert` is described as snapshotting the tracked build folder around its reset.
- **Changed:** renumbered the design-decision tags so the source comments align with
  `docs/decisions.md` — the worktree-restructure build's build-local `D#` citations were
  moved onto six new global entries (D33–D38) or onto the existing global entry that
  already covered the same idea, resolving the collisions the previous key documented.
- **Fixed:** a stale `.plumbbob/SEAM` path reference in `templates/intent.md` left over
  from before the restructure.

## [0.5.2] - 2026-07-03

- **Added:** a `mutation` slot to the checkride gate, wired to Stryker as an opt-in
  adapter (`checkride --include mutation`) so the default fast gate is unaffected;
  incremental mode keeps re-runs quick. The Stryker config declares its vitest-runner
  plugin explicitly, since pnpm's isolated `node_modules` hides the default plugin glob
  from Stryker's worker processes.
- **Added:** a from-scratch unit test suite for `lib/plugins.ts`, which previously had
  no in-process coverage at all.
- **Changed:** `checkride.config.json` now pins every detected slot explicitly rather
  than leaning on zero-config detection order, documents the pipeline, adds a `fixArgs`
  override so `checkride fix` doesn't reintroduce the uninstalled type-aware lint pass,
  and disables the `spell` slot since cspell is not a dependency.
- **Changed:** hardened the test suite against the first mutation audit — the mutation
  score rose from 61.7% to 80.3% (86.3% of covered mutants), with survivors cut from
  639 to 306. Tests across the check gate, the intent and checkpoint parsers, and the
  `build`, `checkpoint`, `doctor`, `finish`, `revert`, and `use` verbs now pin observed
  behaviour — notably a guard's stderr text, not merely its exit code — rather than
  merely executing the code.

## [0.5.1] - 2026-07-03

- **Added:** the heavy check gate is now [checkride](https://www.npmjs.com/package/checkride),
  imported programmatically as plumbbob's first (and only) runtime dependency: with no
  `"check"` setting configured, `check` and `checkpoint` run checkride's slot pipeline
  in-process, a red run names the failing slots with their `.check/<slot>` raw-output
  pointers, and a run where every slot skipped refuses rather than passing vacuously.
- **Added:** `plumbbob check` accepts checkride's narrowing flags — `--bail`,
  `--changed`, `--all`, and the comma-list trio `--only` / `--skip` / `--include` — for
  tight iteration loops; the checkpoint gate deliberately stays full-fat.
- **Added:** `plumbbob doctor` grew a check-gate section: it names a configured
  `"check"` override, or prints checkride's slot/adapter table (via its own doctor) so
  a detected-but-missing tool is caught before the gate refuses at checkpoint time.
- **Added:** a distinct exit code 2 for a broken gate — a malformed
  `checkride.config.json` reports as a harness failure instead of masquerading as red
  code, and checkpoint refuses on it with its own message.
- **Changed:** the `"check"` setting is now the *override*, not the default: a
  configured command is spawned exactly as before, and `start` seeds `settings.json`
  as `{ "auto": false }` with no `check` key (absence means checkride), retiring the
  old no-check-script warning in favour of the sharper runtime refusal.
- **Changed:** the dependency doctrine (C2) is amended from "zero runtime
  dependencies" to "node builtins plus a few deliberate dependencies", still
  machine-enforced by an ast-grep allowlist; recorded as D32 with D24 amended.
- **Changed:** plumbbob's own repo now gates through checkride end-to-end: knip is
  retired in favour of fallow for the dead-code slot, markdownlint-cli is replaced by
  markdownlint-cli2, the test suite runs through the vitest slot with coverage, and
  the six `check:*` scripts collapse into a single `"check": "checkride"` alias.

## [0.5.0] - 2026-07-02

- **Added:** a `plumbbob use <slug>` verb switches or resumes the active build,
  re-pointing the per-worktree cursor after validating the target folder's `intent.md`
  and warning (without blocking) if the build being left has a step in flight.
- **Added:** `plumbbob doctor --migrate` detects a pre-restructure flat sidecar
  (`config`, `archive/`, or a flat active session) and moves it into the tracked
  `builds/<slug>/` layout — archived builds and the active session each become their
  own folder, `config` becomes `settings.json`, and the whole move is staged but never
  committed, leaving that commit to the human.
- **Changed:** the sidecar is now split into a tracked artifact plane and an untracked
  control plane. `plumbbob start` scaffolds `.plumbbob/builds/<slug>/` (intent,
  build-log, checkpoints) and points a new `activeBuild` cursor in
  `settings.local.json` at it, so a build's record rides the branch into its pull
  request instead of dying with `git worktree remove`. `--local` opts back into
  today's fully untracked layout for repos that cannot track tool folders.
- **Changed:** every verb resolves its target build through one seam — an explicit
  `--build <slug>` flag, else the `activeBuild` cursor, else the sole entry in
  `builds/`, else a refusal with a hint — and the post-edit hook follows suit by
  reading the cursor out of `settings.local.json` instead of probing a single
  `STATE` file.
- **Changed:** `.plumbbob/config` is replaced by a settings ladder (flag →
  `settings.local.json` → `settings.json` → built-in default), the same resolution
  order used elsewhere in the project; the `check` command and the `auto` preference
  are now documented keys instead of a bespoke flat-file format.
- **Changed:** checkpoint commits are self-describing. The subject is
  `plumbbob: step N — <title>` instead of `plumbbob: step N done`, and a new
  `--body` flag accepts a piped-in heredoc for a proportional, skill-composed body;
  without `--body`, the commit falls back to a deterministic body of done-when, seam,
  and diffstat.
- **Added:** plan approval gets its own commit. `plumbbob checkpoint --plan` stages
  only the active build's folder and commits it as `plumbbob: plan — <title>`, so the
  first step's diff no longer absorbs the plan scaffold, and history reads baseline →
  plan → steps → finish.
- **Changed:** `revert` snapshots and restores the active build's tracked folder
  around a `git reset --hard`, so park lines and in-flight markers survive a revert to
  any checkpoint, including one where the build folder did not yet exist. `checkpoint`
  gained the equivalent scope-drift warning ported from the old `done` verb, adjusted
  to never flag a build's own tracked artifacts.
- **Changed:** `wrap` is renamed `finish` and gutted to what the tracked layout
  needs — append checkpoint SHAs to the report, commit as `plumbbob: finish — <title>`,
  and clear only the untracked control state. A finished build's folder stays in place
  and committed, since it now is the archive; the old local-only `archive/` copy and
  its supporting code are removed, with no compatibility alias for `wrap`.
- **Fixed:** `start` no longer crashes inside a linked git worktree. Excludes are now
  written via `git rev-parse --git-path info/exclude` (the common gitdir git actually
  reads) instead of the per-worktree gitdir, which has no `info/` directory at all.
- **Fixed:** this repository's own `.plumbbob/` sidecar is migrated to the new tracked
  layout, and the previously blanket `.plumbbob/` line in `.gitignore` is narrowed to
  the same control-plane patterns the exclude migration writes, so `builds/<slug>/`
  artifacts can actually be staged.
- **Changed:** `decisions.md`, `README.md`, `cli-reference.md`, `happy-path.md`,
  `techniques.md`, and `troubleshooting.md` are brought current with the new layout,
  the settings ladder, and the `finish`/`use`/`doctor --migrate` verbs.

## [0.4.14] - 2026-06-30

- **Changed:** the marketplace install instructions now point at the real
  [`agent-tools`](https://github.com/robmclarty/agent-tools) marketplace with the two-step
  command (`/plugin marketplace add robmclarty/agent-tools` then `/plugin install
  plumbbob@robmclarty`) and a link, replacing the vague `plumbbob@<marketplace>` placeholder
  across the README, `install.md`, and `troubleshooting.md`. The `@robmclarty` suffix is the
  marketplace's declared name rather than the repo name, which `install.md` now calls out.
- **Changed:** the two install paths are described by who runs the install rather than as
  different artifacts — the marketplace entry resolves to the published `plumbbob` npm
  package that Claude Code installs for you, so the misleading "self-contained" framing is
  gone from the README, `install.md`, and `cli-reference.md`.
- **Changed:** the "v1 vs v2" framing is removed across the docs, code comments, and tests;
  every reference now describes the current design directly instead of positioning it
  against an earlier version no reader can see. The two user-facing CLI strings moved with
  the docs that mirror them — the `build` banner now reads "not a lock" and the `wrap` help
  summary reads "close-out" — with no behaviour change.

## [0.4.13] - 2026-06-30

- **Changed:** the README is rewritten as a short table-of-contents and get-started doc — five sections
  (intro, install, features, getting started, license) — with the conceptual material (the one law,
  clock-not-lock, calibration, the two-tier gates, derived position, git footprint) left to live in
  `docs/techniques.md` rather than duplicated. The detailed install guide moves to a new
  `docs/install.md`, and the `.plumbbob/` sidecar layout moves into `docs/cli-reference.md`.
- **Changed:** the docs now thread concrete metaphors through the prose. The README explains what a
  plumb bob actually is — a weight on a string gravity pulls into a true vertical — and maps it to
  keeping the build aligned with your intent, with the epigraph reworded to "Establish plumb before
  you build". `docs/attention-first-development.md` threads a water-in-flood metaphor: the model's
  output as enormous but uncoordinated power, and the externalized plan as the banks and levee that
  channel it where you decided.
- **Changed:** skill commands are written in the readable short form (`/pb-plan` rather than
  `/plumbbob:pb-plan`) across the README, docs, and skills, with the install section documenting the
  shorthand. Brand references in prose are standardized to "PlumbBob" (the lowercase `plumbbob`
  CLI/namespace identifiers are unchanged), `/pb-park`'s inline and bare forms are spelled out, and
  the skill-count and CLI-usage claims are corrected.
- **Fixed:** the `pb-status` banner and the not-a-git-repo error now print "PlumbBob" instead of
  "Plumbbob". Two skill-contract assertions that still matched the namespaced `/plumbbob:pb-*` form
  were updated to the current flat `/pb-*` convention.

## [0.4.12] - 2026-06-30

- **Added:** an `argument-hint` to every skill that accepts input, so Claude Code shows the accepted
  arguments as greyed-out placeholder text while you type the slash command — for example,
  `pb-build` hints `[step-number] [--auto]` and `pb-spike` hints `<slug> | done`. The five no-arg
  commands (`verify`, `status`, `harvest`, `doctor`, `wrap`) are intentionally left without a hint
  so they do not falsely imply they accept input.

## [0.4.11] - 2026-06-30

- **Changed:** `.plumbbob/STATE` is now a pure session sentinel — its presence means a session is
  live, and its content no longer carries meaning. The dashboard phase is derived from what is on
  disk rather than stored: an in-flight `STEP` file reads as `BUILD`, the new `SPIKE` marker reads
  as `SPIKE`, and otherwise you are at the `DESIGN` boundary. The displayed `[DESIGN|BUILD|SPIKE]`
  labels are unchanged; they are simply computed now instead of being written and read back.
- **Changed:** the CLI's transition messages dropped the `STATE=…` annotations in favour of plainer
  wording — `start` reports the baseline, `build` says "building step N", and `checkpoint` / `revert`
  say "back at the boundary". `spike` now refuses while a step is in flight (rather than refusing on
  a non-`DESIGN` state) and gates its open/close on the `SPIKE` marker.
- **Removed:** the stored five-value state machine, along with the `readState` / `writeState`
  helpers, the six `writeState` transition calls across the verbs, and the dead `REVIEW` / `FINISH`
  branches in the next-move inference. `orient` now takes the in-flight step and a spiking flag
  instead of a state string.

## [0.4.10] - 2026-06-30

- **Added:** `plumbbob checkpoint` now records the build's history as it happens — it appends a
  dated line to the build-log's `## Log` for every step it lands, naming the step (its title
  lifted from `intent.md`) with the short SHA. Because both `/plumbbob:pb-build` and
  `/plumbbob:pb-verify` end in a checkpoint, the ledger fills in step by step instead of being
  reconstructed at wrap. The append is best-effort, so a missing or hand-edited build-log never
  blocks a checkpoint; the recorded checkpoint SHA stays the source of truth.
- **Changed:** `/plumbbob:pb-wrap` now reads the `## Log` as the spine of "what shipped" and adds
  only the unique synthesis — the why behind the decisions, deferred tangents, and final status —
  rather than re-narrating the timeline the checkpoints already wrote. The build-log template and
  the `pb-build` / `pb-verify` skills were updated to match, and the section-append mechanic was
  extracted into a shared helper that `park` now uses too.

## [0.4.9] - 2026-06-30

- **Added:** a `pb-doctor` driver skill that runs `plumbbob doctor` from inside a Claude Code
  session — the only place the diagnostic can run on a marketplace install, where the CLI is
  on PATH only while the plugin is enabled. It is read-only (no Edit/Write), and its injected
  line gates on `command -v` so it surfaces doctor's full report even when checks fail, falling
  back to install-path guidance only when the CLI is genuinely off PATH.
- **Changed:** the README, CLI reference, troubleshooting guide, and `doctor`'s own trailing
  output line no longer imply `plumbbob doctor` is always a terminal command — they now record
  that a marketplace plugin puts the CLI on PATH only inside a session, so
  `/plumbbob:pb-doctor` is the in-session way to reach it.
- **Fixed:** `bin/plumbbob` and `bin/pb` now ship executable through an npm-sourced plugin
  install. The package `bin` field points at the shims themselves so npm/pacote stamps them
  0755 — it normalizes other packed files to 0644, dropping the working-tree `+x` bit — and the
  shims were hardened to resolve any symlink chain so `npm i -g` and `node_modules/.bin` deps
  keep working alongside the plugin-on-PATH path.

## [0.4.8] - 2026-06-30

- **Added:** a `version` verb (`plumbbob version`, `--version`, `-v`) that prints the CLI
  version read from the shipped `package.json`, degrading to `unknown` rather than erroring
  when that manifest is absent or malformed. It joins the existing `help` / `--help` / `-h`
  surface in the CLI reference's verb table.
- **Changed:** the README's "What ships" note now records that `plumbbob --help` and
  `plumbbob --version` are the two things a human types by hand, and the troubleshooting guide
  gains a "Building and publishing" entry covering `npm pack` / `npm publish` / `npm install`
  aborting with `EBADDEVENGINES` inside the repo because `devEngines` pins pnpm — use pnpm for
  repo-local work, while consumers' `npm i -g plumbbob` is unaffected.

## [0.4.7] - 2026-06-30

- **Changed:** the install documentation now presents the two install paths as co-equal and
  mutually exclusive — the self-contained marketplace plugin (which ships the `plumbbob`/`pb`
  CLI on PATH via its `bin/` shims, needing neither `npm i -g` nor `plumbbob init`) and the
  npm-global plus `plumbbob init` skills-dir link. The README, CLI reference, happy-path, and
  troubleshooting docs cover the collision guard (`init` refuses when a marketplace plumbbob
  is present, `--force` overrides) and `doctor`'s awareness of both paths plus its
  double-install detection.
- **Fixed:** the `bin/plumbbob` and `bin/pb` PATH shims use `CDPATH=''` rather than the bare
  `CDPATH=` empty-prefix form, clearing a ShellCheck SC1007 warning. The semantics are
  identical — an empty `CDPATH` scoped to the `cd` so it cannot resolve the script directory
  against a `CDPATH` entry — but the explicit `''` is what the warning itself recommends.

## [0.4.6] - 2026-06-29

- **Changed:** the eleven driver skills are re-prefixed with `pb-` (`plan` → `pb-plan`, and so
  on), so they surface as `/plumbbob:pb-plan` and the like. This reverses the 0.4.4 de-prefix:
  that change assumed marketplace-only distribution, where skills are always namespaced and
  `pb-` is redundant — but plumbbob keeps the non-marketplace skills-dir/CLI install first-class,
  and on that path a two-plugin collision can drop skills to flat names, where the `pb-` prefix
  keeps `/pb-status` from clashing with the built-in `/status`. Command references were updated
  in lockstep across the skills, docs, README, templates, and CLI output strings.
- **Changed:** `plumbbob init`'s in-code framing now describes the skills-dir link as the
  deliberate, first-class non-marketplace install path (npm-global, local dev, pre-plugin
  clients, and eventually other agents) rather than a legacy fallback.
- **Changed:** the plugin's display name is restyled `PlumbBob` to match the README heading.

## [0.4.5] - 2026-06-29

- **Added:** a self-contained marketplace plugin install. The plugin now ships `bin/plumbbob`
  and `bin/pb` PATH shims (resolved relative to the plugin's install dir) alongside the skills,
  so a marketplace install puts the `plumbbob`/`pb` CLI on PATH without `npm i -g` and needs no
  `plumbbob init`. The `bin/` directory is included in the published package files.
- **Added:** a collision guard between the skills-dir link (`plumbbob init`) and a marketplace
  install. A new `marketplacePlumbbob()` helper reads Claude Code's `installed_plugins.json`;
  `init` now refuses when a marketplace plumbbob is already installed (since both register a
  plugin named `plumbbob` and would fight over the `/plumbbob:*` namespace, dropping skills to
  flat names like `/status`), and `--force` overrides the guard.
- **Changed:** `plumbbob doctor` recognizes a marketplace-only install as a valid, passing state
  and flags the double-install collision when both a skills-dir link and a marketplace install
  are present. `dev-install.sh` now runs `init --force` to link the live checkout past the guard.

## [0.4.4] - 2026-06-29

- **Changed:** the eleven driver skills drop the `pb-` prefix introduced in 0.4.3 and go
  back to bare verbs — they now invoke as `/plumbbob:plan`, `/plumbbob:step`,
  `/plumbbob:build`, `/plumbbob:verify`, `/plumbbob:park`, `/plumbbob:status`,
  `/plumbbob:harvest`, `/plumbbob:wrap`, `/plumbbob:refine`, `/plumbbob:revert`, and
  `/plumbbob:spike`. Claude Code namespaces a plugin's skills as `/<plugin>:<skill>`
  rather than flattening them to bare commands, so the 0.4.3 prefix was redundant and
  produced a doubled `/plumbbob:pb-plan`. If you installed 0.4.3, re-run `plumbbob init`
  and use the `/plumbbob:<verb>` form. The CLI verbs (`plumbbob status`, `pb park`, …)
  are unchanged.
- **Fixed:** the install docs and the `init.ts` rationale — which claimed Claude Code
  surfaces each skill as a bare `/<skill>` command and that the names must ship
  pre-prefixed — now correctly state that a plugin's skills load namespaced as
  `/plumbbob:*`.
- **Changed:** the `/version` release skill now force-writes `.claude-plugin/plugin.json`
  in lockstep with `package.json`; this release brings the plugin manifest back into sync
  after it had drifted to 0.4.0.

## [0.4.3] - 2026-06-29

- **Changed:** the eleven driver skills are renamed with a `pb-` prefix — `/pb-plan`,
  `/pb-step`, `/pb-build`, `/pb-verify`, `/pb-park`, `/pb-status`, `/pb-harvest`,
  `/pb-wrap`, `/pb-refine`, `/pb-revert`, `/pb-spike`. Claude Code flattens a plugin's
  skill names into the bare chat command (`/status`, `/park`, …), which collided with
  built-in and other-plugin slash commands and was ambiguous; the prefix restores the
  original unambiguous naming. The CLI verbs (`plumbbob status`, `pb park`, …) are
  unchanged.

## [0.4.2] - 2026-06-27

- **Added:** four `ast-grep` rules to the check gate that enforce the zero-dependency
  constraint (imports must be `node:` builtins or relative paths) and three architectural
  invariants — `process.exit` only in the bin entry, no `console` logging, and subprocess
  spawning confined to the git, check, and spike modules.
- **Added:** a fuller documentation set — `docs/techniques.md` (the methods behind the
  loop), `docs/cli-reference.md`, `docs/troubleshooting.md`, `docs/decisions.md` (the
  `D#` / `C#` design-decision key), and a root `CONTRIBUTING.md` — all cross-linked from a
  new Documentation section in the README.
- **Fixed:** documentation drift — the philosophy doc now describes guidance rather than
  the retired v1 enforcement model, the happy-path example shows the real `park` output,
  and the package description reflects the current skill count.

This is a docs-and-tooling release; no runtime behavior changed.

## [0.4.1] - 2026-06-27

- **Changed:** the test suite is reorganized by intent — unit tests now sit in `__tests__/`
  next to the module they cover, while multi-module tests live under `test/` in labeled
  `integration/`, `e2e/`, and `contract/` folders, with shared helpers in `test/helpers/`.
  This is purely internal; no runtime behavior changes.
- **Changed:** `cli.ts` is split into a thin executable entry plus `cli-core.ts`, so the
  argv dispatch and help table can be imported and unit-tested without the bin's lone
  `process.exit` tearing down the test worker.
- **Added:** unit coverage for the previously untested library modules (`git`, `archive`,
  `check`, and the only-indirectly-covered `sidecar`), in-process tests for the session
  verbs (`start`, `status`, `park`, `build`, `check`, `checkpoint`, `wrap`, `revert`,
  `spike`), and a `cli-core` dispatch test.
- **Added:** a `dev-install.sh` smoke test that stubs `pnpm`/`node` on `PATH` to assert the
  build/link/init orchestration without a real global link, plus extra `post-edit.sh` hook
  branch cases (no session, a non-source extension, and a missing file).

## [0.4.0] - 2026-06-25

- **Changed:** batch planning is now the default. `/pb-plan` authors the **whole**
  `intent.md` — Frame, Decisions, Constraints, **and all the Steps** (each with a
  done-when and a seam) — so the happy path is to plan once and drive `/pb-build` per
  step until done. Just-in-time stepping survives, but `/pb-step` is now a *revision*
  tool: it sharpens the next step against reality (an empty `/pb-step` auto-syncs it)
  rather than being the way steps are born. (Supersedes the just-in-time-first default.)
- **Added:** `/pb-plan` takes an optional argument and disambiguates the mode itself —
  no argument runs an interactive interview, a path to an existing file absorbs that
  spec into `intent.md` (retaining its detail so the plan stands on its own), and any
  other text expands an inline intent. No quotes required.
- **Added:** `/pb-build --auto` — an opt-in that lets the agent self-review and approve
  in your place, then chain to the next step until done, halting on a red check or any
  self-review mismatch. The default (no flag) still ends at the human pause.
- **Added:** `plumbbob status` now surfaces the next undone step's **done-when** and
  **seam** in the dashboard, and its next-move hints that `/pb-step` can revise the step
  before you build it.
- **Changed:** `/plumbbob-interrogate` is renamed `/pb-refine` (easier to type) and
  broadened — beyond attacking the frame for holes (appended as Open questions), it can
  now repair the plan to re-sync `intent.md` with reality, human-approved, at any point.
- **Fixed:** the `build-log.md` template's boundary section is now `## Harvest` (matching
  `/pb-harvest`, which writes there) instead of the stale `## Triage`, and a step's
  "done" wording drops the v1 `plumbbob done` for a checkpoint via `/pb-verify` or
  `/pb-build`. The `intent.md` template's Steps guidance now describes batch planning.

## [0.3.3] - 2026-06-25

- **Added:** a `docs/happy-path.md` worked walkthrough that follows one goal end to
  end — framing it, letting `/pb-build` pick and ship each step, then wrapping up,
  archiving, and starting the next task — linked from the README's loop section.
- **Changed:** the root `README.md` is now the single canonical overview, having
  absorbed the standalone `plumbbob-README` (the one law, why it works, calibration,
  the two gate tiers, STATE-as-orientation, git footprint, and the `.plumbbob/`
  layout). The live `templates/` were refreshed to the v2 surface: the step seam in
  `intent.md` now reads as orientation — awareness, not a lock — and `build-log.md`
  uses `/pb-wrap` and `plumbbob wrap` in place of the stale `/plumbbob-report` and
  `plumbbob finish` names.
- **Removed:** the now-duplicate `docs/plumbbob-README.md`, and the unreferenced,
  unshipped `docs/build-log.template.md` and `docs/intent.template.md` — stale copies
  of the live `templates/` pair that `plumbbob start` actually uses.

## [0.3.2] - 2026-06-25

- **Changed:** the close-out is renamed from `/pb-reset` to `/pb-wrap`, and the
  backing CLI verb from `reset` to `wrap`. "Reset" named the mechanism and read as
  destructive — like you were about to wipe your plans; "wrap" names the moment:
  finish up, archive safely, then clear for the next goal. Behaviour is unchanged —
  archive-then-clear, never destroy (C4); report by default, no gate (D9). (A
  separate `wrap` verb existed in v1's finish ceremony and was removed in 0.3.0;
  this reuses the name for the single close-out.)

## [0.3.1] - 2026-06-24

- **Fixed:** the self-contained install no longer breaks on a fresh npm install.
  `setup` had pointed every skill's bin at `$CLAUDE_PROJECT_DIR/node_modules/.bin/plumbbob`,
  but that variable is defined only in Claude Code's hook context and expands
  empty in a skill's bash, so the `/pb-*` status line collapsed to a bad path and
  failed silently. `setup` now resolves the bin when it runs: a `--local` install
  bakes the absolute path to the project-local binary, while `--project` keeps a
  portable bare `plumbbob` (resolved from the `node_modules/.bin` Claude Code
  prepends to `PATH`). The status injection also gained a fallback so a future
  misinstall fails loudly with a fix hint instead of an empty dashboard.
- **Added:** a `plumbbob doctor` verb that diagnoses an install end to end. It
  checks the four things that must be true — the skills are present, their bin
  resolves, the CLI is installed, and the post-edit hook is registered — and
  prints the exact fix for anything broken, including the unresolved placeholder
  and the legacy `$CLAUDE_PROJECT_DIR` bin a pre-0.3.1 install left behind.

## [0.3.0] - 2026-06-23

- **Changed:** PlumbBob shifts from enforcement to guidance — the lock becomes a
  clock. The deciding/executing boundary is no longer held by a hard file lock
  that refused edits; it is held by a pause you advance. `STATE` is demoted from a
  gate to pure orientation, and the verify pause — where you approve a step's diff
  before it is checkpointed — is what now keeps you the decider. The whole surface
  collapses to eight `pb-*` skills you drive from the IDE, so there are no step
  numbers to remember and no raw CLI to type.
- **Added:** the eight-skill surface — `/pb-plan`, `/pb-step`, `/pb-build`,
  `/pb-verify`, `/pb-park`, `/pb-status`, `/pb-harvest`, and `/pb-reset`.
  `/pb-status` is a rich orientation dashboard that names your next move;
  `/pb-verify` is an executor-agnostic tick (check, self-review, validate, pause,
  checkpoint) that reads the diff and not its author, so hand-written, vibed, or
  `/pb-build`-generated code all checkpoint the same way; `/pb-build` is now an
  optional engine that actually implements a planned step; and `/pb-reset` writes
  the report by default and archives with no gate. New `check`, `checkpoint`, and
  `reset` CLI verbs back them.
- **Removed:** the pre-edit muzzle, the seam-guard, and the `bash-guard` hook — the
  entire enforcement layer that only ever defended a lock. The `mode`, `review`,
  `done`, `wrap`, and `finish` verbs are gone, along with the v1 driver skills
  (`pb-start`, `pb-review`, `pb-done`, `pb-wrap`, `pb-finish`) and the
  `plumbbob-report` and `plumbbob-docs` judgment skills, all folded into the eight.

## [0.2.3] - 2026-06-22

- **Fixed:** `plumbbob revert` no longer discards plumbbob's own installed
  files. The verb does a repo-wide `git reset --hard` to the checkpoint, which
  reverted every tracked file — including the driver skills a self-contained
  install copies into `.claude/skills/pb-*`, so an out-of-seam skill edit or a
  `pnpm up plumbbob` re-setup was silently rolled back along with the half-done
  step. revert now snapshots plumbbob's own paths (the sidecar, plus each
  installed skill named in the bundled `skills/` dir) across the reset and
  restores them afterward. Only plumbbob's own skills are protected — a user's
  own `.claude/skills/<name>/` still follows the reset, and the git-excluded
  sidecar is covered too so revert stays robust even where `.plumbbob/` was
  tracked by mistake.

## [0.2.2] - 2026-06-22

- **Fixed:** the pre-edit muzzle no longer blocks writes outside the repository
  or to git-ignored files inside it. The seam-guard previously treated every
  path that was not a `.plumbbob/` control doc or a `docs/` file as code subject
  to the BUILD seam check, so Claude's own plan-mode scratch under
  `~/.claude/plans` was denied as "outside the seam", and ignored files (fallow
  data, `dist/`, `coverage/`) hit the same wall. The muzzle is now gated behind
  `git check-ignore`, so it governs only in-repo, non-ignored paths; `.plumbbob/`
  is itself git-ignored but stays muzzled via an explicit arm, so control state
  (STATE/SEAM) is never made writable.

## [0.2.1] - 2026-06-22

- **Fixed:** `bash-guard` no longer over-blocks read-only redirects outside
  BUILD/SPIKE. The guard previously denied any command containing `>`, which
  caught harmless forms that cannot write a real file — stderr merges (`2>&1`)
  and `/dev/null` sinks (`2>/dev/null`, `&>/dev/null`). These are now scrubbed
  before the write check, while any surviving `>` is still treated as a real
  write and blocked.

## [0.2.0] - 2026-06-22

- **Added:** a self-contained, project-level install shape so PlumbBob can run
  entirely from a project (`pnpm exec plumbbob setup --local`) with nothing
  written under `~/.claude`. The hooks are referenced in place at
  `$CLAUDE_PROJECT_DIR/node_modules/plumbbob/hooks/` (invoked via `sh`, so no
  execute bit is needed) and the skills are copied into `<repo>/.claude/skills/`
  with their bin invocation resolved to the project-local
  `node_modules/.bin/plumbbob`. `--local` writes `settings.local.json`,
  `--project` writes a committable `settings.json`, and a bare `setup`
  auto-detects a project-local dependency.
- **Added:** the eight `pb-*` driver skills (`/pb-start`, `/pb-build`,
  `/pb-review`, `/pb-done`, `/pb-revert`, `/pb-wrap`, `/pb-finish`, `/pb-spike`),
  thin human-fired chat triggers — each `disable-model-invocation: true` — that
  shell their transition verb and report it verbatim, so the whole loop can run
  from the agent window without leaving for a terminal. Every skill now carries a
  `__PLUMBBOB_BIN__` placeholder that `setup` substitutes at copy time.
- **Changed:** transition verbs now run inside a Claude Code session rather than
  being refused under `CLAUDECODE`. The deciding/executing boundary is reframed
  as human-initiated vs model-initiated (not terminal vs chat): the driver skills
  are the human's in-session trigger, and a stray model-initiated transition is
  caught by Claude Code's permission prompt because the verbs are kept out of the
  settings allowlist. `mode` is the lone hold-out — it stays human-only, refused
  in-session and blocked from the model's shell by the Bash guard.
- **Changed:** `plumbbob setup` defaults to the self-contained shape when
  PlumbBob is a project-local dependency; `--global` restores the original
  `~/.claude` install (copied hooks + skills, absolute command paths, bare
  `plumbbob` on `PATH`).

## [0.1.5] - 2026-06-22

- **Added:** a `/version` maintainer skill that bumps the `package.json` version
  by semver (major, minor, or patch), writes a dated Keep a Changelog entry
  summarizing the commits since the last release, and commits the result as
  `chore: release A.B.C`. It lives under `.claude/` rather than the published
  `skills/` directory so it ships to plumbbob's maintainers, not its end users.

## [0.1.4] - 2026-06-22

- **Fixed:** the published `bin` pointed at the raw TypeScript `src/cli.ts`, so a
  fresh `npm install -g plumbbob` only ran where `tsx` (or Node type-stripping)
  happened to be available. The package now compiles to `dist/` and the `bin`
  (`plumbbob` / `pb`) points at `dist/cli.js`, which runs under plain `node`.
- **Added:** `build` (`tsc -p tsconfig.build.json`) and `clean` scripts, a
  `prepack` hook that rebuilds `dist/` before every pack/publish, and
  `tsconfig.build.json` (emits to `dist/`, rewriting the `.ts` import specifiers
  to `.js`).
- **Changed:** the `files` whitelist ships `dist` instead of `src`; knip's entry
  is pinned to `src/cli.ts` now that `bin` resolves into `dist/`.

## [0.1.3] - 2026-06-12

- **Changed:** renamed the project, npm package, and CLI from `plumbline` to
  `plumbbob` (the npm name `plumbline` was already taken). The brand, the command
  (now `plumbbob`, with a `pb` alias), the `/plumbbob-*` skills, the `.plumbbob/`
  sidecar directory, and the `~/.claude/plumbbob/hooks/` install paths all moved
  with it; the `repository` / `homepage` / `bugs` URLs now point at
  `github.com/robmclarty/plumbbob`. The Bash guard still blocks `mode` under the
  legacy `plumbline` spelling as well as `plumbbob` and `pb`.

## [0.1.2] - 2026-06-12

- **Added:** Apache-2.0 `LICENSE` and a README License section; the npm publish
  surface — a `bin` entry for the CLI, a `files` whitelist (`src`, `hooks`,
  `skills`, `templates`), an `engines` Node floor (`>=22.18.0`), and
  `repository` / `homepage` / `bugs` / `keywords` metadata; and this changelog.
- **Changed:** license from `UNLICENSED` to `Apache-2.0`.
- **Removed:** the `private: true` flag, unblocking registry publication.

## [0.1.1] - 2026-06-12

- **Changed:** pinned `devEngines.packageManager` to an exact pnpm version
  (`11.1.2`) instead of a range, and documented that the pin needs manual bumps.

## [0.1.0] - 2026-06-11

- **Added:** initial `plumbbob` CLI (then named `plumbline`) — the verb set (`start`, `status`, `build`,
  `review`, `done`, `revert`, `park`, `spike`, `wrap`, `finish`, `mode`,
  `setup`), the pre-edit / post-edit / bash-guard hooks, skills, and templates
  that enforce the deciding/executing boundary.
