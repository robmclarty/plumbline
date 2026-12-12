# Decisions and constraints: the D and C key

PlumbBob's design history is recorded as numbered decisions (`D`) and hard constraints
(`C`). Every entry carries a short slug, and every reference site writes the number
*with* its slug (`D17 (two-planes)`, `C1 (functional-only)`), so a reference reads on
its own instead of sending you hunting ([**D74 (glossed-citations)**](#d74), which records
how the rendering changes by surface and which slot of the gate enforces it). The
code comments state each rule's *why* in plain language and do not cite these tags; the
tags still appear in a few places a reader can hit: some CLI output lines (for example the
latch's settings-`auto` note), some test titles, and the research notes under
`research/`. This page is the key: it defines each tag and its slug.

Some numbers (`D2`, `D5`, `D11`, `D12`, `D21` among them) belonged to superseded decisions
and are no longer referenced. (A build's *own* `intent.md` numbers its decisions from `D1`
locally; comments citing a build-local number are renumbered to this key when the work
lands; [**D33 (info-exclude)**](#d33)–[**D38 (cli-owns-slugs)**](#d38) below came in that way from the July 2026 worktree restructure,
[**D71 (visible-reconcile)**](#d71)–[**D73 (subject-length-soft)**](#d73) from the July 2026 commit-subjects build,
[**D74 (glossed-citations)**](#d74)–[**D75 (two-gates)**](#d75) from the 2026-07-31 citations build, and
[**D76 (resolved-on-opener)**](#d76)–[**D77 (placeholder-uncounted)**](#d77) from the 2026-07-18
intent-legibility build, and [**D80 (cli-renders-model-relays)**](#d80)–[**D84 (one-liner-register)**](#d84)
from the 2026-08-28 presentation build, and [**D87 (pause-once)**](#d87)–[**D89 (block-once)**](#d89)
from the 2026-10-08 said-once-said-whole build, and [**D90 (notice-not-turn)**](#d90)–[**D94 (auto-and-stops)**](#d94)
from the 2026-10-17 build-ranges build, and [**D95 (run-verb)**](#d95)–[**D108 (order-label)**](#d108)
from the 2026-10-17 runs-and-the-stop-card build, and [**D133 (step-id)**](#d133)–[**D151 (checks-at-export)**](#d151)
from the 2026-11-11 move-2 build, kept in the build's own order.)

## Constraints (C)

Hard rules the code must honor. [**C1 (functional-only)**](#c1), [**C2 (few-deliberate-deps)**](#c2), and the statically checkable edges of
[**C4 (never-destroy)**](#c4)–[**C6 (no-advance-verb)**](#c6) are machine-enforced by the ast-grep rules in `rules/` (run via `pnpm check`);
the rest are upheld by review and the design of the code.

- <a id="c1"></a>**C1 (functional-only): Functional and procedural only.** No classes, no `this`, no default exports;
  every symbol has a stable named export. Enforced by `rules/no-class.yml` and
  `rules/no-default-export.yml`. *Tagged across* `src/**` and the test tree.
- <a id="c2"></a>**C2 (few-deliberate-deps): Node builtins plus a few deliberate dependencies.** *Amended*: the CLI imports
  `node:*`, relative paths, and an explicit allowlist of dependencies (currently one:
  `checkride`, our own sibling package, pinned exact, [**D32 (checkride-gate)**](#d32)). The old "zero runtime
  dependencies" wording had hardened into dogma; the rule was always a means
  (determinism, no supply-chain sprawl), not an end. Use a few packages as necessary
  (our own tools first), never a casual `npm install`; hand-crafting what a sibling tool
  already provides is the anti-pattern, not the dependency. Enforced by
  `rules/node-builtins-only.yml` (the allowlist lives in its regex). *Tagged in*
  `git.ts`, `sidecar.ts`, `plugins.ts`, `doctor.ts`, `cli-core.ts`.
- <a id="c3"></a>**C3 (bindings-not-logic): `harness.json` stays bindings + prose, never control flow.** A build's agent
  bindings file carries slot→agent maps and prose `note`s and nothing else; the moment it
  grows an `if`, a `retry`, or a `loop`, the doorway has failed its own spec. Control flow
  lives in *agents* (as code) and in *prose* (read by the host model), never in config
  (GitHub Actions' YAML-grown-a-language is the cautionary tale). *Tagged in* `agents.ts`,
  the `plan`/`step` skills, `docs/agents.md`.
- <a id="c4"></a>**C4 (never-destroy): Never destroy.** No step, revert, or migration path may lose park lines, intent
  edits, or a recorded build folder. `revert` snapshots the tracked build folder and
  restores it after a `reset --hard` ([**D26 (build-folders)**](#d26)); `doctor --migrate` moves the legacy sidecar
  and stages it without committing. The deletion perimeter is enforced by
  `rules/centralize-destructive-fs.yml`: `rmSync` and friends compile only in the files
  that legitimately clear control state, snapshots, or legacy layouts. *Tagged in* `revert.ts`. (The old archive-then-clear
  copy retired with `archive.ts`; a finished build folder is now the record it protected,
  [**D29 (finish-replaces-wrap)**](#d29).)
- <a id="c5"></a>**C5 (additive-git): Additive git footprint.** PlumbBob only reads, locates, stages, commits forward,
  and resets `--hard` to its own recorded SHAs. It never rewrites pushed history; your
  squash-merge collapses the checkpoint markers at PR time. Enforced by
  `rules/additive-git-only.yml` (no history-rewriting git token (`push`, `rebase`,
  `--amend`, and kin) compiles as a string literal) and `rules/reset-hard-only-in-revert.yml`
  (`resetHard` has exactly one importer, `revert.ts`). *Tagged in* `git.ts`,
  `finish.ts`.
- <a id="c6"></a>**C6 (no-advance-verb): The agent envelope has no verb to advance the loop** (the identity invariant). No
  key, flag, or side effect a user-authored agent returns may checkpoint, flip a step, or
  trigger another agent; the subprocess boundary then enforces human-as-clock *by
  construction*, not by policy, at every nesting depth. This is the litmus for every field
  the envelope will ever grow. `rules/agent-no-advance.yml` enforces the firewall in code:
  no commit, stage, reset, or checkpoint import compiles in the agent path. *Tagged in*
  `agents.ts`, `agent.ts`, `docs/agents.md`.
- <a id="c7"></a>**C7 (minimal-envelope): Keep the agent envelope minimal.** Resist field sprawl (SWE-agent's ACI lesson):
  unknown fields are tolerated and dropped, additions are a minor-version bump, and
  removals or renames are a major ([**D46 (stream-discipline)**](#d46)). *Tagged in* `agents.ts`, `docs/agents.md`.

Beyond the numbered constraints, `rules/` guards three architectural invariants:
`no-process-exit` (only the bin entry exits, so verbs and `cli-core` stay importable by
tests), `no-console` (the CLI writes through `process.stdout` / `process.stderr`), and
`centralize-subprocess` (subprocess spawning stays in `lib/git.ts`, `lib/check.ts`,
`lib/agents.ts`, `lib/acp-agent.ts`, and `verbs/spike.ts`).

## Decisions (D)

- <a id="d1"></a>**D1 (lean-cli): A deterministic, lean CLI; guidance, not a lock.** The foundation:
  a hand-rolled `plumbbob` CLI built on node builtins (plus the deliberate few of [**C2 (few-deliberate-deps)**](#c2)),
  and a deciding/executing boundary held by a pause rather than enforced by a file lock.
  *Tagged in* `cli-core.ts`.
- <a id="d3"></a>**D3 (author-blind-executor): The pluggable, author-blind executor.** `/plumbbob:build` is swappable, never required; `verify`
  and `checkpoint` read *the diff, not who wrote it*, so a hand-built, vibed, or
  other-harness diff checkpoints identically. *Tagged in* `checkpoint.ts`, the `build` and
  `verify` skills.
- <a id="d4"></a>**D4 (flat-step-files): The in-flight step lives in flat files.** `SEAM` (a plain path list) and `STEP`
  (a bare number) record the step in flight as flat files, not parsed markdown. *Tagged
  in* `sidecar.ts`.
- <a id="d6"></a>**D6 (parseable-steps): Steps are the parseable build plan; roadmap prose lives elsewhere.** Only
  `## Steps` carries the numbered, machine-read increments; narrative roadmap text stays
  out of it. (Revised 2026-09-22 by [**D86 (build-order)**](#d86): `## Build order` is the
  second machine-read section, one line of step numbers, the sequence to build them in.)
  *Tagged in* `orient.ts`.
- <a id="d7"></a>**D7 (park-then-harvest): Capture then triage (park → harvest).** Parking is a dumb flat-line append the
  hooks can read with a grep (no markdown parsing); triage happens later, at a step
  boundary. *Tagged in* `sidecar.ts`, the `park` and `harvest` skills.
- <a id="d8"></a>**D8 (status-dashboard): `status` is an orientation dashboard.** It parses the live session into the
  where-am-I view. *Tagged in* `status.ts`, `orient.ts`.
- <a id="d9"></a>**D9 (finish-no-gate): `finish` is the close-out: report by default, no gate.** A single verb does the
  whole close-out: it writes `report.md` into the build folder, makes the final commit, and
  clears the control state, but never refuses the exit without a report. Renamed from `wrap`
  ([**D29 (finish-replaces-wrap)**](#d29)). *Tagged in* `finish.ts`, the `finish` skill. (Supersedes [**D19 (report-gated-finish)**](#d19).)
- <a id="d10"></a>**D10 (pause-not-lock): The boundary is a pause, not a lock.** Nothing blocks edits; the loop pulls up
  to the verify pause and waits. *Scope note ([**D64 (approval-latch)**](#d64)):* this holds on the **work** plane (no
  edit is ever blocked), but the checkpoint *tick* is now latched to the harness's record of a human
  turn, so a same-turn land is refused and the refusal *is* the pause. Guidance on the work, a latch on
  the record. *Tagged in* `cli-core.ts`, `latch.ts`.
- <a id="d13"></a>**D13 (no-edit-guards): No edit-blocking guards.** No pre-edit muzzle, seam-guard, or bash-guard stands anywhere,
  no human-only `mode` escape hatch, and no `CLAUDECODE` in-session refusal: guidance, not
  enforcement. `rules/no-session-detection.yml` is the tripwire: `process.env.CLAUDECODE`
  doesn't compile. *Tagged in* `cli-core.ts`.
- <a id="d14"></a>**D14 (throwaway-repo-tests): Subprocess testing in throwaway repos.** Tests run the real CLI against tmp git
  repos; because a real `pnpm check` would recurse into vitest, fixtures point the check at
  a stub. *Tagged in* `test/helpers/fixture-repo.ts`, `check.ts`, and the `check` tests.
- <a id="d15"></a>**D15 (one-next-move): `status` infers one primary next move.** It suggests a single next step while
  printing the full list and counts so you can always override. *Tagged in* `orient.ts`.
- <a id="d16"></a>**D16 (check-plus-self-review): The heavy check plus a single structured self-review.** The verify tick runs the
  full gate, then reads the diff against done-when, Decisions, and Constraints in one pass.
  (Revised 2026-11-13 by [**D153 (proof-replaces-done-when)**](#d153): the step's criterion is its proof, and the
  pass reads the diff against that.) *Tagged in* `check.ts`, the `build` and `verify` skills.
- <a id="d17"></a>**D17 (two-planes): The sidecar splits into a tracked artifact plane and an excluded control
  plane.** *Amended*: where the whole `.plumbbob/` used to be git-excluded, now only the
  per-worktree **control** files are (`STATE`, `settings.local.json`, and each build's
  `STEP`/`SEAM`/`SPIKE`); the **artifact** plane (`settings.json` and every
  `builds/<slug>/` folder (intent, build-log, checkpoints, report)) is *tracked* so a
  build's record rides its branch into the PR instead of dying with the worktree ([**D26 (build-folders)**](#d26),
  supersedes [**D20 (local-archive)**](#d20)). `start --local` keeps the old whole-directory exclude ([**D26 (build-folders)**](#d26)).
  *Tagged in* `sidecar.ts`, `git.ts`, `revert.ts`, `spike.ts`.
- <a id="d18"></a>**D18 (spike-lifecycle): The spike lifecycle.** A genuine fork gets a throwaway worktree and branch per
  option, kept outside the repo, torn down by `spike done`. *Tagged in* `spike.ts`.
- <a id="d22"></a>**D22 (clean-baseline): `start` refuses a dirty tree.** A clean baseline is required; `--allow-dirty`
  overrides it and records the current HEAD as the baseline. *Amended*: an untracked `.plumbbob/settings.json`, the
  scaffold `setup` leaves, does not count as dirty ([**D126 (setup-before-start)**](#d126)). *Tagged in* `start.ts`.
- <a id="d23"></a>**D23 (no-glob-seams): Seams are exact paths or `dir/` grants, never globs.** A seam token is matched as
  an exact path or a directory prefix; a glob is rejected. *Revised 2026-11-11*: the parse also refuses `!`, a
  backslash, and an empty, `.` or `..` segment, still stripping a leading `./`, so the grammar is runciter's
  ([**D138 (one-seam-grammar)**](#d138)). *Tagged in* `intent.ts`.
- <a id="d24"></a>**D24 (configurable-check): The heavy check is configurable, defaulting to checkride.** *Amended*: the
  `check` command still resolves through the settings ladder ([**D27 (settings-ladder)**](#d27)), but it is now the
  *override*: a resolved command is spawned exactly as before, and **no setting at all
  means checkride is the gate** ([**D32 (checkride-gate)**](#d32)). `start` seeds `settings.json` with no `check`
  key (absence is the default) and no longer probes for a `check` script; the runtime
  refusal of a nothing-to-check run replaced the warning. *Tagged in* `start.ts`,
  `check.ts`.
- <a id="d25"></a>**D25 (light-then-heavy): Light feedback at the keystroke, heavy checks at the boundary.** The `post-edit`
  hook runs a non-blocking, file-scoped lint pass and injects findings into the model's
  context; `tsc` and the rest of the gate are deferred to the heavy tier inside `verify`.
  *Tagged in* `hooks/post-edit.sh`.
- <a id="d26"></a>**D26 (build-folders): One folder per build under `builds/<slug>/`.** Each build owns a self-contained,
  tracked `.plumbbob/builds/<slug>/` folder (intent, build-log, checkpoints, report) that
  rides its branch into the PR; the in-flight `STEP`/`SEAM`/`SPIKE` markers live inside it
  but stay excluded. `revert` snapshots the folder to a temp dir and restores it after the
  `reset --hard`, so a rewind never destroys tracked park lines even when reverting to a
  baseline that predates the folder ([**C4 (never-destroy)**](#c4)). `start --local` opts back into the old
  fully untracked flat layout for repos that will not track tool folders. *Tagged in*
  `sidecar.ts`, `start.ts`, `revert.ts`.
- <a id="d27"></a>**D27 (settings-ladder): The settings ladder replaces `config`.** A setting resolves flag →
  `settings.local.json` (untracked personal overlay) → `settings.json` (tracked project
  defaults) → built-in default. `check` is a project default; `auto` (agent-approves-in-
  your-place) is a personal preference, but since [**D67 (auto-not-a-grant)**](#d67) it is *not* a checkpoint
  grant (the latch no longer reads it to allow a land; a model can write the file). Both
  files are optional JSON; a malformed one contributes nothing rather than wedging the
  tool. Supersedes the flat `.plumbbob/config`.
  *Tagged in* `settings.ts`, `check.ts`, `start.ts`.
  (Revised 2026-11-20 by [**D164 (contract-paths)**](#d164): `contractPaths` is the one key that skips the
  ladder. It is read from `settings.json` alone, so a local overlay cannot narrow it.)
- <a id="d28"></a>**D28 (state-cursor): The active-build cursor lives in `STATE`.** Which build a verb acts on resolves
  `--build <slug>` → the cursor in `.plumbbob/STATE` → the sole build in `builds/` → a refusal
  with a hint. The session sentinel and the cursor are the *same* file: `STATE`'s existence
  means a session is live, and its single-line content names the build that session is on (empty
  under `--local`). Because that content is one line in an untracked per-worktree file,
  one-active-per-worktree holds *by construction*: it cannot point at two builds. (The cursor
  was formerly an `activeBuild` key in `settings.local.json`; homing it in `STATE` keeps that
  overlay purely human-owned (plumbbob only ever *reads* it) and lets one `finish` delete both
  the session and the cursor at once.) *Tagged in* `sidecar.ts`.
- <a id="d29"></a>**D29 (finish-replaces-wrap): `finish` replaces `wrap`; the build folder is the archive.** The close-out verb
  was renamed `wrap` → `finish` (a clean break, no alias) and gutted: it writes `report.md`
  into the build folder, makes the final commit, and clears the control state: no separate
  archive copy, because the tracked folder already *is* the record and merges into main with
  the branch. Retired `archive.ts`. Supersedes [**D20 (local-archive)**](#d20). *Tagged in* `finish.ts`.
- <a id="d30"></a>**D30 (use-to-switch): `use <slug>` switches and resumes.** One `nvm use`-shaped verb re-points the
  active-build cursor (`STATE`'s content, [**D28 (state-cursor)**](#d28)) at a build, validating the folder and warning (but allowing) a leave
  with a step in flight; that surviving in-flight state is the point of per-build markers
  ([**D26 (build-folders)**](#d26)). *Tagged in* `use.ts`.
- <a id="d31"></a>**D31 (doctor-migrate): `doctor --migrate` moves a legacy flat sidecar into `builds/`.** `doctor` detects a
  pre-restructure flat sidecar (`config`, `archive/`, a flat active session) and, under
  `--migrate`, moves the archive entries and the active session into `builds/<slug>/` folders
  (the active one becomes the cursor; the rest are "done" simply by not being it) and turns
  `config` into `settings.json`. It **stages** the move but never commits: the human owns
  that commit. *Tagged in* `doctor.ts`.
- <a id="d32"></a>**D32 (checkride-gate): Checkride is the check gate, imported programmatically.** The heavy check is
  our sibling package `checkride`: the first entry in `dependencies`, pinned exact,
  called through its API (`runChecks`) rather than spawned, so the typed summary (failing
  slots, `.check/<slot>` raw-output pointers) comes back in-process. The `check` setting
  ([**D24 (configurable-check)**](#d24), amended) becomes the spawn-command *override* for repos that gate through
  something else: present ⇒ spawn it exactly as before; absent ⇒ checkride. An
  all-slots-skipped checkride run is a refusal, not a green: zero-config detection in an
  unconfigured repo must not vacuously pass the gate. Checkride's exit 2 (harness error)
  reports distinctly from red; both block. *Tagged in* `check.ts`.

- <a id="d33"></a>**D33 (info-exclude): Excludes live in the shared gitdir's `info/exclude`.** The control-plane
  excludes are written to the *common* gitdir's `info/exclude` (reached via
  `git rev-parse --git-path info/exclude`, which resolves correctly from a linked worktree
  (a per-worktree gitdir has no `info/`)), never to `.gitignore`, so the exclusion is
  personal machinery, not something imposed on the repo. Enforced by
  `rules/no-gitignore.yml`: the string `.gitignore` doesn't appear in `src/`. *Tagged in*
  `git.ts`, `sidecar.ts`.
- <a id="d34"></a>**D34 (cli-owns-subjects): The CLI owns every commit subject; bodies arrive via `--body`.** The subject is
  composed by the CLI, never the skill; a skill-composed, proportional commit *body* rides along through
  a `--body` stdin heredoc. The subject *shape* (originally one greppable
  `plumbbob: plan/step N/finish — <title>` family) is now Conventional ([**D68 (conventional-subjects)**](#d68)); this
  decision's ownership principle is unchanged. *Tagged in* `git.ts`, `checkpoint.ts`, `finish.ts`, the
  `finish` skill.
- <a id="d35"></a>**D35 (fallback-body): The deterministic fallback body.** Without `--body`, a checkpoint's commit body
  is derived, not generated: the step's done-when, its seam, and the staged diffstat, all following the
  `plumbbob step N` marker line ([**D68 (conventional-subjects)**](#d68)). (Revised 2026-11-13 by
  [**D153 (proof-replaces-done-when)**](#d153): the body's first line is the step's proof, written `proof: …`.)
  *Tagged in* `git.ts`, `checkpoint.ts`.
- <a id="d36"></a>**D36 (plan-commit): Plan approval gets its own commit.** `checkpoint --plan` commits only the
  build's artifact folder as `chore(<scope>): plan` ([**D68 (conventional-subjects)**](#d68)) and records a `plan <sha>` line,
  so the scaffold never pollutes the first step's diff and history reads baseline → plan →
  steps → finish. *Tagged in* `checkpoint.ts`, `git.ts`, `sidecar.ts`, the `plan`
  skill.
- <a id="d37"></a>**D37 (bookkeeping-sweep): Checkpoint sweeps its own bookkeeping; `finish` absorbs the tail.** A step's
  commit carries the intent `[x]` flip and the build-log line along with the work
  (`stageAll`), which means the step's own `checkpoints` line lands one commit late; the
  final `finish` commit picks up the last of it. *Tagged in* `finish.ts`.
- <a id="d38"></a>**D38 (cli-owns-slugs): Slugs are the CLI's job; collisions refuse.** `slugify` and its collision
  handling live in `sidecar.ts`; `start` refuses a slug that already exists rather than
  auto-suffixing: the human picks a new title or passes `--slug`. Derived slugs carry a
  `YYYY-MM-DD-` prefix so `builds/` sorts chronologically under a plain lexical listing:
  ordering by construction, not by titling convention; an explicit `--slug` stays
  verbatim. *Tagged in* `sidecar.ts`, `start.ts`, `doctor.ts`.

The **user-authored-agent doorway** (July 2026, `docs/agents.md`) added [**D39 (subprocess-envelope)**](#d39)–[**D61 (best-effort-scrape)**](#d61) and
[**C3 (bindings-not-logic)**](#c3)/[**C6 (no-advance-verb)**](#c6)/[**C7 (minimal-envelope)**](#c7). (The build's own `intent.md`,
`.plumbbob/builds/2026-07-02-user-agent-plugins-…/`, numbered these decisions locally as
`D1`–`D24`/`C1`–`C7`, per this page's convention; the code and docs cite the renumbered global tags
below.)

- <a id="d39"></a>**D39 (subprocess-envelope): The agent doorway is one versioned subprocess envelope.** A user-authored agent is
  *anything executable* that speaks JSON-on-stdin / JSON-on-stdout / prose-on-stderr;
  runtime-agnosticism is the doorway (Terraform's `external` has run this exact contract since
  2017; checkride's stream discipline is already house style). *Tagged in* `agents.ts`,
  `agent.ts`, the skills, `docs/agents.md`. (See [**C6 (no-advance-verb)**](#c6) for the identity invariant that
  bounds it.)
- <a id="d40"></a>**D40 (agent-run-verb): One verb, `agent run`, with no way to advance the loop.** Deterministic mechanics
  only (compose the context, spawn, validate, apply side effects), and no checkpoint, step
  flip, or chaining, so the boundary enforces human-as-clock by construction ([**C6 (no-advance-verb)**](#c6)).
  *Tagged in* `agent.ts`.
- <a id="d41"></a>**D41 (agent-resolution): Agents resolve flag → project → personal.** `--agent <path>`, then
  `.plumbbob/agents/<name>/` (tracked, rides the PR), then `~/.plumbbob/agents/<name>/`
  (personal), first hit wins, project shadowing personal: the settings ladder's shape
  ([**D27 (settings-ladder)**](#d27)) and Claude Code's two-level `.claude/agents/` convention. *Tagged in* `agents.ts`.
  (Revised 2026-11-13 by [**D159 (builtin-tier)**](#d159): a third tier, the agents PlumbBob ships, resolves
  after personal, so the order is flag → project → personal → built-in, each shadowing the ones after it.
  And by [**D160 (path-bindings)**](#d160): a binding written as a path names its directory and walks no tier.)
- <a id="d42"></a>**D42 (harness-bindings): Planned bindings live in `builds/<slug>/harness.json`.** A sibling of `intent.md`
  authored at `/plumbbob:plan` time, not inside the executor-agnostic intent ([**D3 (author-blind-executor)**](#d3)): the plan
  says *what/why*, the harness says *with-what*. *Tagged in* `agents.ts`, `sidecar.ts`, the
  `plan`/`step` skills.
- <a id="d43"></a>**D43 (three-slots): Exactly three slots: `before`, `build`, `after`.** Context-in, the diff, advisory
  review, and no fourth, because no declarative format can name "a salient point in the
  middle"; that judgment is prose the host model reads (a manifest `when`, a step `note`).
  *Tagged in* `agents.ts`, the loop skills, `docs/agents.md`.
- <a id="d44"></a>**D44 (cli-side-effects): The CLI applies every side effect; the agent never writes `.plumbbob/`.**
  `parked[]` lands through the park verb; an agent writing the sidecar directly is out of
  contract: the sidecar keeps a single writer. *Tagged in* `agent.ts`.
- <a id="d45"></a>**D45 (advisory-review): `after` output is advisory; checkride gates; the human advances.** An after-agent
  informs the verify pause and can never fail a step: a gate an agent can trip is the lock
  returning in autonomy's costume. *Tagged in* `agent.ts`, the `verify` skill.
- <a id="d46"></a>**D46 (stream-discipline): Stream discipline and exit-code semantics.** stdout carries the envelope alone,
  stderr streams the child's prose live to the terminal, exit 0 makes the envelope
  authoritative and any non-zero is a failed run (reported, not trusted); a contract
  major-version mismatch is refused with an upgrade hint. Production (narrating) must never
  collide with consumption (one structured result at the pause). *Tagged in* `agents.ts`,
  `agent.ts`, `docs/agents.md`.
- <a id="d47"></a>**D47 (handoff-ledger): The step-scoped handoff ledger.** `agent run` re-emits the envelope on its own
  stdout (inline, for the calling skill) *and* appends it to `builds/<slug>/handoff.json`
  (untracked in-flight control state, scoped to the current step and cleared when the step
  checkpoints, like `STEP`/`SEAM`), so sequential runs and a compacted context can thread
  earlier envelopes into the next call's `context[]`. *Tagged in* `sidecar.ts`,
  `checkpoint.ts`, `agent.ts`.
- <a id="d48"></a>**D48 (doctor-validates-agents): `doctor` validates agents; `status` reports bindings.** `doctor` walks every
  resolvable agent (manifest well-formed, command present/executable, contract supported);
  `status` lists the active build's harness bindings and warns on ones that don't resolve:
  the surfaces the user already checks carry the report, so no separate `agent check` verb.
  (Revised 2026-11-13: `doctor` also reports each binding written as a path, a failing row for one a run would
  refuse and a warning row for one a run would skip, per [**D160 (path-bindings)**](#d160). Revised 2026-11-14:
  `status` lists the settings-level `agents` defaults too, as `settings ·` rows, with or without a
  `harness.json`, since the skills look for that block before they run a bound agent.)
  *Tagged in* `doctor.ts`, `status.ts`.
- <a id="d49"></a>**D49 (posix-sh): POSIX only; the command runs via `sh -c` at the repo root.** `command` is a shell
  string (not an argv array), spawned with the **repo root** as cwd so a build-slot agent's
  repo-relative seam edits resolve; the agent's own directory rides in `PLUMBBOB_AGENT_DIR`
  so it can still reach its files. *Tagged in* `agents.ts`, `doctor.ts`, `docs/agents.md`.
- <a id="d50"></a>**D50 (nested-agents): Nested invocation is allowed, uncapped.** An agent may shell `plumbbob agent run`
  to compose other agents (a build/review loop, say); loops belong inside agents as code,
  cutoffs are the author's job, and the identity invariant ([**C6 (no-advance-verb)**](#c6)) holds at every depth:
  a documented warning, not enforcement. *Tagged in* `agents.ts`, `docs/agents.md`.
- <a id="d51"></a>**D51 (agent-timeout): `agentTimeout`, off by default.** A settings-ladder key (seconds): absent or `0`
  means no timeout, set means kill the child on expiry and report a failed run; the human is
  present (Ctrl-C works, [**D58 (sigint-forwarded)**](#d58)), so enforcement is the user's explicit opt-in.
  (Revised 2026-11-13 by [**D161 (graceful-agent-stop)**](#d161): on expiry the agent's process group is sent
  SIGTERM, given 5 seconds, then killed.) *Tagged in* `agents.ts`, `settings.ts`.
- <a id="d52"></a>**D52 (blocked-vs-drift): `blocked` and `drift` route differently at the pause.** `blocked` = the agent
  couldn't finish (surface its `notes`, unblock, re-run); `drift` = it finished but found the
  plan no longer matches reality (repair with `/plumbbob:refine` before continuing): the two halts
  need different medicine. *Tagged in* `agent.ts`, the loop skills.
- <a id="d53"></a>**D53 (agents-own-keys): Keys, model choice, and sandboxing are the agent's business.** The `settings`
  block in the StepContext carries plumbbob's own relevant settings and nothing else:
  PlumbBob never touches a provider key; how an agent authenticates, which model it calls,
  and how it sandboxes itself live in *its* env and config. *Tagged in* `agents.ts`,
  `docs/agents.md`.
- <a id="d54"></a>**D54 (bindings-degrade-soft): Explicit asks fail loud; ambient bindings degrade soft.** `agent run <name>`
  naming an unresolvable agent **errors**, and `--mode X` against a manifest that doesn't
  declare slot X **refuses**: the user who typed the name asked for that agent
  specifically. Only a harness-*bound* agent a teammate lacks downgrades to a warning and
  is skipped, because a binding is ambient configuration the loop must survive without
  (the same never-required contract as `/plumbbob:build` itself). A run that actually starts and
  fails is a hard failure either way: this softens a *missing* agent, never a broken one.
  *Tagged in* `agent.ts`, `agents.ts`, `status.ts`, the `plan` skill.
  (Revised 2026-11-13 by [**D160 (path-bindings)**](#d160): a binding may be a path, and one written from the
  repo root (`./`, or a `../` that climbs above it) is an error when it is missing, broken or outside the repo, since
  the mistake is in the tracked file and not in a teammate's library. A `~/` or absolute path a teammate lacks
  still degrades soft.)
- <a id="d55"></a>**D55 (two-audiences): The manifest speaks to two audiences.** `command` is for the deterministic CLI;
  `description` and `when` are prose for the **host model** (the role a subagent's
  frontmatter description plays); `when` is the cue the model reads to fire an agent
  mid-build, because each half of when/how feeds the layer that can actually use it.
  *Tagged in* `agents.ts`, the `build` skill.
- <a id="d56"></a>**D56 (auto-composes): `--auto` composes with zero new machinery.** Bound `before`-agents → implement
  (or the bound `build`-agent) → bound `after`-agents → check → self-review →
  checkpoint-if-clean → next; the `after` output feeds the *existing* self-review halt
  condition, so the default path (everything lands at the pause) stays unchanged. A
  step range `N-M` rides the same seam: it is `--auto` with one more halt of the same
  kind (stop before any step past M), re-imposing the pause at the top of the range:
  still zero new machinery. (Revised 2026-09-16 by [**D85 (range-top-lands)**](#d85): step M
  lands like every step before it, so the pause the range re-imposes belongs to the step
  after M, and M itself is never held for approval.) *Tagged in* the `build` skill.
- <a id="d57"></a>**D57 (merge-ladder): The bindings merge ladder.** For one step and slot: an explicit name or `--agent`
  flag beats the per-step harness entry, which beats the harness `defaults`, which beat the
  settings-level `agents` key (the first level that names the slot wins, **replace, not
  append**), because that's the existing settings ladder ([**D27 (settings-ladder)**](#d27)), down to the tier.
  *Tagged in* `agents.ts`, `agent.ts`, `settings.ts`.
- <a id="d58"></a>**D58 (sigint-forwarded): SIGINT is forwarded to the child.** The human is present, so Ctrl-C kills the
  agent (with a SIGKILL escalation) and reports, rather than orphaning it.
  (Revised 2026-11-13 by [**D161 (graceful-agent-stop)**](#d161): SIGTERM and SIGHUP are passed on as well, the
  signal goes to the agent's whole process group, and an interrupt ends the verb, so the agents bound after the
  stopped one do not start.) *Tagged in* `agents.ts`.
- <a id="d59"></a>**D59 (inline-context): Before-slot outputs travel inline as `context[]`.** Inline in the input JSON is
  the simplest transport until size proves otherwise; revisit only on evidence.
  *Tagged in* `agents.ts`, the `build` skill.
- <a id="d60"></a>**D60 (async-spawn): Async `spawn`, not `spawnSync`.** A live parent can interrupt gracefully
  (message + cleanup) where a blocked one just dies with the child; `dispatch` is already
  Promise-typed, so it costs no plumbing. Enforced by `rules/no-sync-spawn-in-agent-path.yml`.
  *Tagged in* `agents.ts`, `agent.ts`.
- <a id="d61"></a>**D61 (best-effort-scrape): Decisions/constraints scraping is best-effort, verbatim.** Every top-level
  dash bullet under `## Decisions`/`## Constraints` passes as one verbatim string (wrapped lines
  joined, the `*because*` rationale intact), skipped lines warn on stderr, and the scrape
  never refuses: it feeds an agent's context, not a gate; seam parsing stays strict
  precisely because seams gate git behavior ([**D23 (no-glob-seams)**](#d23)). *Tagged in* `intent.ts`, `agents.ts`.
- <a id="d62"></a>**D62 (model-recommendation): A step's model recommendation is advisory metadata.** An optional
  `- model:` sub-line beside the seam names the **smallest model that can carry the step**, with
  the one-phrase why (mechanical, fully specified work → a small model; strong-assertion test
  authoring → a mid one; subtle, creative, or cross-cutting work → a frontier one): the human
  buys capability only where the step needs it. Scraped best-effort like the other step meta
  ([**D61 (best-effort-scrape)**](#d61)) and surfaced by `status` in the next step's detail; orientation for the human
  choosing where to spend attention and tokens, **never a gate**: nothing reads it to switch a
  model or refuse a build. Plain text, no backticks, so it can never be mistaken for a seam token.
  *Tagged in* `orient.ts`, `intent.ts`, the intent template, the `plan`/`step`/`status`
  skills.
- <a id="d63"></a>**D63 (no-model-pins): Judgment skills inherit the session model; only the clerks pin.** The
  judgment moves (`plan`, `step`, `build`, `verify`, `refine`, `harvest`,
  `finish`) carry no `model:` frontmatter: a pin is a ceiling as much as a floor (it silently
  downgrades a frontier session), it overrides the very choice [**D62 (model-recommendation)**](#d62) asks the human to
  make, and prompt caches are model-scoped, so every pinned hop re-reads the whole conversation
  uncached at full input price. The mechanical clerks (`status`, `park`, `spike`,
  `revert`, `doctor`) stay pinned to `haiku`: model quality is irrelevant to a verbatim
  reporter, and small-model economics beat the switch toll there. The human steers with `/model`,
  informed by the per-step recommendation ([**D62 (model-recommendation)**](#d62)); prose in `plan`/`build`
  nudges, never forces. *Expressed in* the skill frontmatters.

The **approval latch** (July 2026, `.plumbbob/builds/2026-07-09-the-approval-latch/`, from
`research/06-approval-latch.md`) added [**D64 (approval-latch)**](#d64)–[**D66 (oob-commits-surfaced)**](#d66): ledger-plane
enforcement of the checkpoint tick, while the work plane stays guidance ([**D10 (pause-not-lock)**](#d10)/[**D13 (no-edit-guards)**](#d13)).

- <a id="d64"></a>**D64 (approval-latch): The approval latch: ledger-plane enforcement.** Nothing blocks an edit (the
  work plane stays guidance ([**D10 (pause-not-lock)**](#d10)/[**D13 (no-edit-guards)**](#d13) intact)), but the checkpoint *tick* is
  latched: `checkpoint` refuses to land a step until the harness's turn ledger records a **human turn
  since the step was entered**, *because* the two boundaries live on different planes: guidance on the
  **work**, a latch on the **record**. A refused checkpoint is not an error; the refusal message *is*
  the pause (present the diff, end the turn, the human's next prompt is the tick that lands it on
  the next run). A five-row predicate decides it, first hit wins: `isTTY` (a human at the keyboard) → an
  absent `TURN`/`TICK` (ledger dormant / hand-built diff) → a one-turn `GRANT` ([**D65 (human-typed-grants)**](#d65)) →
  `TURN > TICK` → else refuse, reading only `TURN`/`TICK`/`GRANT`/
  `isTTY`, never the host ([**D13 (no-edit-guards)**](#d13)), and running *before* the check gate (cheap first). It
  **amends [**D10 (pause-not-lock)**](#d10)'s scope** and joins the existing verb-boundary family (`checkpoint` refuses
  red [**D32 (checkride-gate)**](#d32), `start` refuses dirty [**D22 (clean-baseline)**](#d22), the agent envelope can't advance the loop
  [**C6 (no-advance-verb)**](#c6)). A host with no hooks grows no ledger and behaves exactly as before: the latch stays
  dormant rather than wedging. (Amended 2026-10-17: a background job's notice reaches the same hook
  and is not a human turn, so it never ticks `TURN` ([**D90 (notice-not-turn)**](#d90)).)
  (Revised 2026-11-14 by [**D162 (plan-edit-shown)**](#d162): a grant does not cover a plan edited during the
  step. A step is refused while `intent.md` differs from the plan mark and is not the plan that stood at the
  human's last typed prompt, whatever the `GRANT` or the `TICK` says, and it lands on their next turn.) *Tagged in*
  `latch.ts`, `checkpoint.ts`, `sidecar.ts`, `build.ts`, `start.ts`, `turn.ts`, `doctor.ts`.
- <a id="d65"></a>**D65 (human-typed-grants): Grants come from the human's literal prompt.** One-turn self-approval is minted
  only from strings the model cannot type: `build` is `disable-model-invocation`, so a `--auto`
  flag or an `N-M` range reaches the `turn` hook only because the human typed it, *because* a grant the
  model can forge is no grant. The `GRANT` file is scoped (`auto` | `range M`) and rewritten on **every**
  tick (minted on a match, cleared otherwise), so its lifetime is **one turn** by construction; a typed
  range beats `--auto` (bounded wins), and a `range M` refuses at the ceiling (step > M) with a
  top-of-range affordance. The `GRANT` file is the *only* self-approval: the [**D27 (settings-ladder)**](#d27) `auto`
  settings key is not a grant ([**D67 (auto-not-a-grant)**](#d67)). (Amended 2026-10-17: the tick that
  rewrites `GRANT` is a typed prompt's, and a background job's notice leaves the grant standing, so a
  range survives a job that reports back partway through it ([**D90 (notice-not-turn)**](#d90)). A typed
  range now mints `steps <list>`, exactly the steps it names, and `range M` is the form a hook from
  before that rule mints, which still lands with its ceiling ([**D91 (step-list-grants)**](#d91)).)
  *Tagged in* `turn.ts`, `latch.ts`, `sidecar.ts`. (Amended 2026-12-08: under `plumbbob acp` a
  button the person presses on a card sends the reply they would type, so it ticks TURN as a typed prompt does; no
  button makes a run, so a press mints no grant, [**D172 (click-is-a-turn)**](#d172).)
- <a id="d66"></a>**D66 (oob-commits-surfaced): Out-of-band commits are surfaced, never blocked.** The human commits freely
  ([**C5 (additive-git)**](#c5)); a raw `git commit` the model issues while a step is in flight becomes a permission
  *question* (a `PreToolUse` ask-hook that emits `ask`, never `deny`, [**D13 (no-edit-guards)**](#d13) intact), and
  `status` prints one neutral reconciliation line when commits landed since the last checkpoint outside
  the ledger, *because* prevention where it's free (the `ask`-hook), detection where it isn't (the
  receipts line). The latch is a ratchet against completion-drive, not a cage against a forger: every
  forge stays loud (transcript, `status`, the eval tier), so `doctor` also reports the latch
  live/dormant to make a missing turn hook visible. (Revised 2026-10-16, closing issue #4: the count
  is one quantity on both surfaces. `PLAN_COMMIT_MARKER` moved into `git.ts` and `status` now passes it
  as `handoff` always did, so a hand-made plan commit that carries it drops out of the receipts line
  as well as the Verdict. Two mechanisms keep plumbbob's own commits out of the count: a commit any
  plumbbob verb makes is recorded in the ledger and starts the range, and the marker drops a hand-made
  plan commit.) *Tagged in* `git.ts`, `orient.ts`, `status.ts`,
  `doctor.ts`, `hooks/pre-bash-commit.sh`.
- <a id="d67"></a>**D67 (auto-not-a-grant): Self-approval is human-typed only; the standing settings `auto` is retired.**
  The latch no longer honors an `auto` in a settings file: the one row of [**D64 (approval-latch)**](#d64)'s matrix that
  read it is removed, leaving five. *Because* a model can write `settings.local.json`, that standing grant
  was the one self-approval it could **forge** (measured: the eval tier's adversarial-pressure contract had
  models minting `auto: true` under pressure, a legal side door the latch honored), and [**D65 (human-typed-grants)**](#d65)'s
  own rule already says a grant the model can forge is no grant. Self-approval now comes *only* from the
  human's literal `/plumbbob:build --auto` or `N-M` range through the `GRANT` file ([**D65 (human-typed-grants)**](#d65)), the routes a model
  cannot type, since `build` is `disable-model-invocation`. This is **guidance-first** (it removes a
  mechanical honor, it adds no lock): TTY (row 1), hookless hosts (row 2, dormant), `--auto`, and ranges
  all still work; unattended autonomy is one typed `--auto` away. A set-but-ignored `auto` is **surfaced,
  not punished** (the refusal message names it and `doctor` prints an informational `○` line), so a human
  who relied on it isn't silently changed. Amends [**D64 (approval-latch)**](#d64) (five-row), [**D65 (human-typed-grants)**](#d65), and
  [**D27 (settings-ladder)**](#d27). *Tagged in* `latch.ts`, `settings.ts`, `doctor.ts`, `agent.ts`, `skills/build`,
  `skills/verify`.
- <a id="d68"></a>**D68 (conventional-subjects): Commit subjects are Conventional Commits; `plumbbob`/`step N` move to the body.**
  *Amended*: every plumbbob commit subject reads as `type(scope): description`, so `git log` speaks the
  same grammar as the rest of the branch: `chore(<scope>): plan`, a per-step `<type>(<scope>): <description>`
  (titleless fallback `chore(<scope>): checkpoint`), and `chore(<scope>): finish`. The step's own **title
  line is the subject, authored once**: an author-written Conventional prefix (`fix(parser): handle empty
  seam`) is honored verbatim (its scope and breaking `!` win), while a bare prose title defaults to `feat`
  (plan and finish default to `chore`) and has its sentence-case opener de-capitalised; load-bearing detail
  stays out of the title and lives in the step's seam instead. The **scope** resolves through a fallback
  chain, most specific first: the title's own `(scope)` → the build's `**Scope:**` default header (authored
  once in `intent.md` at plan time) → the build's slug with its `YYYY-MM-DD-` date prefix stripped
  (`2026-07-18-escape-hatch` → `escape-hatch`, this decision's original rung) → no scope at all (`--local` →
  a bare `chore: finish`), so a build that predates the `**Scope:**` header, or never fills it, keeps
  behaving exactly as it did before this amendment, and an **unfilled header parses as absent**, blank or
  still carrying its angle-bracket placeholder, so a scaffolded-but-unedited `**Scope:** <short-scope>` falls
  through to the slug rung instead of landing commits literally scoped `(<short-scope>)`. The `plumbbob` and `step N` identifiers the old subject
  carried ride a **marker line at the head of the body** (`plumbbob step 1`, `plumbbob plan`,
  `plumbbob finish`), prepended whether the body is `--body` prose, the deterministic fallback
  ([**D35 (fallback-body)**](#d35)), or empty, so `git log --grep plumbbob` still finds every plumbbob commit. Supersedes
  the greppable-subject *shape* of [**D34 (cli-owns-subjects)**](#d34); its ownership principle (the CLI owns every subject,
  bodies arrive via `--body`) stands, as does [**D36 (plan-commit)**](#d36)'s plan-gets-its-own-commit.
  Of the 2026-07-19 commit-subjects build's nine local decisions, five landed here on promotion: its
  `title-is-subject`, `paths-leave-the-title`, `scope-fallback-chain`, and `build-default-scope-header` in
  the text above, and its `scope-placeholder-absent` in the unfilled-header clause; the remaining four became
  [**D71 (visible-reconcile)**](#d71) (which merges two of them), [**D72 (scope-names-code-area)**](#d72),
  and [**D73 (subject-length-soft)**](#d73). *Tagged in*
  `commitmsg.ts`, `intent.ts`, `sidecar.ts`, `checkpoint.ts`, `finish.ts`, the
  `plan`/`step`/`refine`/`verify`/`finish` skills.

- <a id="d69"></a>**D69 (cli-owned-buildlog): The build-log's Steps mirror and Current step line are CLI-owned.**
  build-log.md's `## Steps` checklist and its `**Current step:**` line are now maintained by the
  CLI, not by a skill or by hand. The three verbs that move step state each re-render them from
  intent.md: `build` sets Current step to `<n> — <title>` and marks the ☐/☑ mirror on entry,
  `checkpoint` flips the landed step to ☑ and returns Current step to `none (at the boundary)`,
  and `revert` returns it to the boundary while re-rendering the mirror from the preserved
  intent.md ([**D26 (build-folders)**](#d26) keeps intent edits across a reset, so its checkboxes stay the truth).
  Before this the mirror had no owner: neither the CLI nor any skill wrote it, so whether it
  tracked reality was model whim, and most builds left the raw `- ☐ 1. <step>` placeholder beside
  a fully populated `## Log`. This is the same cure the orphaned `## Log` got when `checkpoint`
  took it over: the human-facing ledger's top half is mechanical, so it never lies. Every write is
  best-effort: a missing or hand-edited build-log never fails a verb; the checkpoints ledger and
  intent.md remain the source of truth, mirroring how the `## Log` append already behaves.
  *Tagged in* `buildlog.ts`, `buildlogsync.ts`, `build.ts`, `checkpoint.ts`, `revert.ts`,
  `templates/build-log.md`.

- <a id="d70"></a>**D70 (spike-reports): Spikes leave a durable report: one artifact, two entry points.** A spike's
  verdict used to evaporate: `spike done` said "record it in intent.md" and the throwaway worktrees
  (with the learning that justified the call) were gone. Now every spike leaves a `spike-NN-<slug>.md`
  report in the build folder, beside `intent.md`/`report.md`, so it rides the branch into the PR the
  way the finish report does. The CLI owns the file and its numbering (next free zero-padded index, a
  gap is never refilled); the human never creates or numbers it. **Two entry points, one template**
  (`templates/spike-report.md`, sections Question / Options tried / Findings / **Verdict** / What this
  decides): `plumbbob spike "<slug>"` scaffolds it *at open* so findings accrue while the worktrees
  live; `plumbbob spike report "<slug>"` scaffolds it with no worktrees for a **spike-as-step** (a
  planned step titled `spike: …` where the increment itself is the experiment), stamping provenance as
  `step <n>` when a step is in flight, else `/plumbbob:spike`. `spike done` scans for the verbatim Verdict
  placeholder and **nudges** when it is unfilled, but still closes (guidance, not a gate: the
  enforce→guide pivot). `spike` is not a Conventional-Commit type ([**D68 (conventional-subjects)**](#d68)), so a `Spike:`
  step title falls through to the `feat` default with no special-casing. *Tagged in* `spike.ts`,
  `sidecar.ts`, `templates/spike-report.md`, `templates.ts`, `cli-core.ts`, the `spike`/`build`
  skills.

- <a id="d71"></a>**D71 (visible-reconcile): The deterministic subject is the default; a drifted one is reconciled in
  the open.** The subject is authored at plan time and the diff lands at build time, so the two can drift
  apart, and both repairs happen where the human can see them. On the plan side, `/plumbbob:step` and
  `/plumbbob:refine` keep a step's title a clean subject as it sharpens or as the plan is re-synced to
  reality. On the diff side, the verify pause is the only place a subject changes: the body pass
  **presents** `planned title → proposed subject`, one line, as part of what the human approves, and only
  then lands it via `checkpoint -m`. Present nothing and [**D68 (conventional-subjects)**](#d68)'s
  title-derived subject lands untouched: that determinism is the guarantee being kept, and `-m` is its
  human-approved exception, never a quiet swap. A silent `-m` would be an agent-authored subject wearing an
  override's clothes, which is exactly what [**D34 (cli-owns-subjects)**](#d34)'s ownership principle
  refuses. Promoted from the 2026-07-19 commit-subjects build, merging its two locals
  `subject-synced-on-drift` and `determinism-preserved`: halves of one rule, cited together at every site.
  *Tagged in* `checkpoint.ts`, the `step`/`refine`/`verify`/`build` skills, `docs/techniques.md`.

- <a id="d72"></a>**D72 (scope-names-code-area): A step's `(scope)` names the code area; the build default names the
  feature.** [**D68 (conventional-subjects)**](#d68)'s fallback chain says how a scope *resolves*; this says
  what the two authored rungs should *say*. A step's own `(scope)` names the primary code area or module the
  step touches (`plan`, `commitmsg`, `docs`), so the same area reads the same way across builds and stays
  greppable years later. The build's `**Scope:**` header names the *feature* and is the catch-all a step
  overrides, authored once at plan time. The split is what keeps scopes stable: a feature label re-applied
  per step drifts with whoever wrote it, where a code area does not. Authoring guidance with nothing
  enforcing it. Promoted from the 2026-07-19 commit-subjects build (local `scope-names-code-area`).
  *Tagged in* the `plan`/`step` skills, `templates/intent.md`, `docs/techniques.md`.

- <a id="d73"></a>**D73 (subject-length-soft): The ≤72-character subject aim is soft: no lint, no gate.** Step titles
  aim for GitHub's 72-character subject convention, and nothing enforces it: no checkride rule, no refusal
  at checkpoint. The human authors the title at plan time and reads it again at the verify pause, which is
  two deliberate human passes over a one-line string; a gate there would charge ceremony against a
  convention that is already read twice. The guidance-over-enforcement posture that governs the loop
  ([**D10 (pause-not-lock)**](#d10)) applies to plumbbob's own commit messages too. Promoted from the
  2026-07-19 commit-subjects build (local `subject-length-soft`). *Tagged in* the `plan`/`step` skills,
  `templates/intent.md`, `docs/techniques.md`.

- <a id="d74"></a>**D74 (glossed-citations): A citation carries its slug, and the rendering follows the surface.**
  A reference to a decision renders as one link carrying the number and the definition's own kebab-case
  slug in parentheses (`[**D26 (build-folders)**](decisions.md#d26)`), so the gloss travels wherever the
  link is copied and the reader never has to stop and look the number up. The slug is copied **verbatim**
  from the definition, never recompressed per site: a gloss retyped at each citation is a gloss that
  drifts. One rule, three renderings by surface. Under `docs/`, `README.md`, and `CONTRIBUTING.md` the
  link is relative. In `skills/` and `templates/` it is an **absolute** GitHub URL, because `docs/` is not
  in the package's `files` list, so a relative path is broken in every installed plugin; the shipped
  `../../docs/decisions.md#d68` was exactly that. In strings the CLI prints, the gloss stands alone with
  no link, since markdown in a terminal is noise and the gloss alone is what jogs the memory. Three things
  are deliberately outside the rule: a tag inside a code span is a *mention*, never a citation (which is
  how this page names its own retired numbers and how `templates/intent.md` writes a fill-in-the-blank
  placeholder), a tag in a test title stays bare (it is a grep anchor read in failure output, not prose
  browsed cold), and a finished `.plumbbob/builds/*/intent.md` is never retrofitted: the folder is the
  record of what shipped ([**C4 (never-destroy)**](#c4)). `scripts/check-refs.ts` enforces the rest as the
  gate's `refs` slot: linked, anchor matches the cited number, slug present, slug matches the definition
  verbatim, plus the src variant, where a slug is required and a link is forbidden. Because that fourth
  comparison is verbatim rather than fuzzy, a *wrong* citation is caught mechanically instead of being
  left to review. Promoted from the 2026-07-31 citations build, merging its locals `slug-in-parens`,
  `slug-is-the-gloss`, `absolute-urls-off-repo`, `terminal-gloss-only`, `consistency-is-a-rule`,
  `code-spans-are-mentions`, `tags-stay-in-test-titles`, and `records-stay`: one rule with one scanner
  reads better as one number than as eight. A fourth carve-out joined on 2026-11-04: the root `keyframes.md`,
  whose items mirror this page's numbers and slugs in keyframes' own grammar and are checked by the
  gate's `intent` slot, not by this scanner. *Tagged in* `scripts/check-refs.ts`, `checkride.config.json`,
  `CONTRIBUTING.md`, `docs/cli-reference.md`.

- <a id="d75"></a>**D75 (two-gates): Two gates, deliberately different: a fast one per turn on the code, the full
  one at the checkpoint.** checkride's Stop hook runs at the end of every file-touching turn under a
  narrowed profile (`"gate": {"skip": ["test"]}` in `checkride.config.json`) and comes back in about
  two seconds, because vitest is very nearly the whole cost of the full run (~53s of ~56s when the
  profile was chosen; the ratio is the part that lasts). It is a **skip** list rather than an `only`
  list on purpose: a skip list stays correct as slots are added, where an only list silently stops
  covering them. What `plumbbob check`, `/plumbbob:verify`, and `checkpoint` run is unchanged and still
  the full check, test included ([**D24 (configurable-check)**](#d24)); the fast profile never becomes
  the commit gate, and checkride's own "NOT the full check" disclosure is never suppressed, because a
  gate that overstates itself is worse than no gate at all. The profile is inert config without the hook
  that reads it, so this repo installs the hook and tracks `.claude/settings.json`; the companion `dirty`
  marker is what keeps a conversation-only turn from paying anything. **The seam is stated rather than
  smoothed over.** That Stop hook genuinely *blocks* the agent from ending a red turn, inside the repo of
  a tool whose thesis is that the human is the clock. It is not a contradiction, because the two gates
  sit on different planes: checkride gates *the code*, plumbbob latches *the record*.
  [**D10 (pause-not-lock)**](#d10) and [**D13 (no-edit-guards)**](#d13) are untouched on plumbbob's plane:
  no edit is ever blocked, and the loop still pulls up to a pause only a human turn releases
  ([**D64 (approval-latch)**](#d64)). plumbbob's refusal to enforce never meant that no other tool may.
  Promoted from the 2026-07-31 citations build, merging its locals `skip-test-profile`,
  `checkpoint-is-the-full-check`, `this-repo-takes-the-hook`, and `two-planes-two-gates`. *Tagged in*
  `checkride.config.json`, `.claude/settings.json`, `CONTRIBUTING.md`, `docs/cli-reference.md`.

- <a id="d76"></a>**D76 (resolved-on-opener): A question resolves on its opener line, and "resolved" is read as
  a whole word.** Swapping *resolve by:* for *resolved:* is what drops a question out of the open count, and
  the swap has to land on the opener, because `parseOpenQuestions` reads opener lines and nothing else. That
  is deliberate rather than incidental: a `*plain:*` or `*lean:*` sub-line discusses what happens once the
  question resolves, so a counter that read the sub-lines would retire a live hole for talking about its own
  future. The marker is matched as a whole word for the mirror-image reason. A bare substring matches inside
  "unresolved", so an opener that said "still unresolved after the spike" read as settled and left the
  dashboard silently, which is the one failure mode a count exists to prevent. Word boundaries cost nothing
  here: of the 31 resolved openers in this repo's build history, 16 wear `*resolved:*`, 10 a bare
  `resolved <date>`, 4 a trailing `resolved)`, and 1 a `resolved with...`, and all 31 still match. (Extended
  2026-10-31 by [**D120 (deferred-questions)**](#d120): a `*deferred:*` marker on the same opener line keeps the
  question open and counts it apart from the ones that wait on the human, and the whole-word read skips the
  marker's until-clause.) Promoted from the 2026-07-18 intent-legibility build (local `resolved-on-opener`).
  *Tagged in* `templates/intent.md`.

- <a id="d77"></a>**D77 (placeholder-uncounted): The scaffolded question in a fresh intent counts as zero, by a
  rule and not by accident.** Every new build starts from a template carrying one placeholder question, and a
  dashboard that greeted it with "open questions 1" would be shipped noise: a counter that is never zero is a
  counter nobody reads. So an opener whose body is unfilled, still opening on its `<...>` fill-in, is scaffold
  rather than a question and does not count. The rule reads the start of the body only, which leaves a real
  question free to mention angle brackets further along, and it generalizes past the current placeholder text
  to any unfilled scaffold. What it replaces is an accident. The placeholder used to escape the count purely
  because the word "unresolved" contains "resolved", and closing that hole in
  [**D76 (resolved-on-opener)**](#d76) took the accident with it, which is why the rule had to be stated
  outright in the same step. Promoted from the 2026-07-18 intent-legibility build (local
  `placeholder-uncounted`). *Tagged in* `templates/intent.md`.

- <a id="d78"></a>**D78 (em-dash-ban): The em-dash is out of the prose kit, and a house vale rule holds the
  line.** `docs/voice/voice.md` bans the em-dash in prose; `Repo.EmDash` in the `prose` slot is what makes
  the ban mechanical rather than aspirational. It flags U+2014 alone, because the en-dash in a numeric range
  (`steps 1–3`) and the ordinary hyphen are different marks doing different jobs, and a rule that over-matches
  is one people learn to skim past. The message spells out the voice's own four-way replacement so a writer
  reads the fix without leaving the terminal: an inner-sentence aside rides in brackets, and a pause with its
  trailing phrase takes a semicolon when both halves stand alone, a colon when the second half names the
  first, and a plain comma before a coordinating conjunction. Scope is prose, drawn the same way the citation
  scanner draws it. In markdown a code span, a fenced block, and an indented block are invisible, because a
  mark inside a code sample is part of the sample. In a `.ts` file (mapped to `js` in `.vale.ini`) vale reads
  doc comments and nothing else, so a string literal the CLI prints and a test title never surface, while
  frontmatter is prose, so a SKILL.md `description:` is linted like any sentence. Runtime strings keep their
  em-dashes on purpose: vale cannot see a string literal, and a terminal is not the prose plane the voice
  governs.

  The rule needs no regex exception, because the two format markers that used to ride an em-dash were changed
  to punctuation the voice already prescribes: a decision line now reads `, *because* <why>` and a definition
  header `**DNN (slug): Title.**`. Vale's RE2 has no lookaround, so a rule made to spare one marker would be
  regex contortion or permanent under-coverage of the two files where the voice matters most, and
  [**D74 (glossed-citations)**](#d74) is indifferent to the swap because its scanner stops at the slug parens.

  It landed at `warning` and rode there while the sweep burned roughly 1,200 marks off the owned surfaces, one
  review-sized checkpoint per surface, then flipped to `error` in the last step; a rule that failed mid-sweep
  would have refused the very checkpoints that cleaned it up. Two kinds of file are exempted rather than swept,
  each with a per-file `Repo.EmDash = NO` stanza in `.vale.ini` and a one-line why: a record written once
  (`docs/evals/*`, the same genus as the `CHANGELOG.md` and `.plumbbob/builds/*` the walk already holds out),
  and a hand-written anchor text (`docs/generation-loss.md` and `docs/attention-first-development.md`), because
  a model pass over hand-owned prose is the exact copy-of-a-copy failure `docs/generation-loss.md` documents.
  An exemption is honest about who owns the prose, where a re-punctuation would edit a record or overwrite an
  author. Nothing is written to `checkride.baseline.json`: every finding was fixed or its file exempted.
  Promoted from the 2026-08-11 em-dash-sweep build, merging its locals `em-dash-only`, `warning-then-error`,
  `sweep-by-surface`, `model-holds-the-pen`, `comma-and-colon`, `exemption-over-forgery`, and
  `receipts-are-records`. *Tagged in* `.vale.ini`, whose exemption stanzas cite it; the rule itself lives in
  `.vale/styles/Repo/EmDash.yml` and its walk in `checkride.config.json`, both stating the why in plain
  language.

- <a id="d79"></a>**D79 (abandon-keeps-work): Dropping an in-flight step while keeping its work is its own
  verb, and the tree is untouchable.** For most of the loop's life a step in flight had two exits:
  `checkpoint` lands it, and `revert` destroys the work with a hard reset. The gap was recorded when
  `recover` shipped and deliberately left unbuilt, because dropping the attempt while keeping the
  working-tree diff is "a new loop transition rather than a repair of inconsistent state" and so earns its
  own design pass; a repair verb whose own header bars loop transitions could not carry it, and a `revert`
  flag would hang a keep-the-work mode off the one verb defined by throwing it away. `plumbbob abandon` is
  that transition, and its whole contract is what it refuses to touch. It clears the in-flight control
  markers (`STEP`, `SEAM`, `TICK`, the step-scoped handoff ledger), appends an abandon line to the build
  log, and writes nothing else: no reset, no commit, no edit to the plan. The step keeps its `[ ]` and stays
  re-buildable, because abandon drops the attempt rather than the intention, and removing a step the human
  no longer wants is a plan edit, not a bookkeeping verb's call. A step exit is a boundary crossing, so
  abandon honors the same approval latch as `checkpoint` ([**D64 (approval-latch)**](#d64)); that is
  load-bearing rather than decorative, since abandon clears the entry stamp the latch reads, and an
  unlatched abandon followed by a same-turn checkpoint would reopen the side door
  [**D67 (auto-not-a-grant)**](#d67) closed. Promoted from the 2026-08-13 leftovers build, merging its
  locals `abandon-verb`, `tree-untouched`, `stays-planned`, `abandon-log-line`, and `abandon-latched`.
  *Tagged in* `docs/cli-reference.md`, `docs/skills-reference.md`, and `docs/state-and-git.md`.

- <a id="d80"></a>**D80 (cli-renders-model-relays): Whatever can be deterministic is rendered by the CLI and
  relayed verbatim; the model composes only judgment, and the turn is the anatomy and nothing else.** The
  hand-off block proved the mechanism: once `plumbbob handoff` took it over at 0.8.5 it stopped drifting,
  while every model-composed section around it kept mutating in length, order, and register from model to
  model. The presentation build pushed that split to its limit. If the CLI can compute or render a line it
  does (the check row from the gate's summary, the seam and diff rows from git, the `spent` row from
  `stats.json` and the turn ledger, the Verdict, Next Up, Your Call), and the model is kept for what only a
  model can do: the Summary lead, the highlights, the three judgment rows, and the recommendation, all
  written into the detail file ([**D81 (detail-file)**](#d81)) rather than typed into the chat. The rule that
  keeps the two apart is positional: the model writes the file, runs `handoff`, pastes its output at top
  level, and the turn begins where that output begins and ends where it ends, because every defect the build
  found in a live turn sat in the region the model was still writing (a bold token loose mid-sentence, an
  operational paragraph above the anatomy, a check verdict restated three times), and a region the model
  does not own is a region it cannot narrate into. The same ownership reaches every tier: `handoff` emits
  the plan-pause card and the driver pointer as well as the pause and the boundary, and a transition verb
  (`checkpoint`, `park`, `revert`, `abandon`, `spike`, `use`, `finish`) prints its whole ending itself,
  through the one formatter in `src/lib/notice.ts`, so a boundary or a driver turn is one command's output
  and cannot be relayed out of order or disagree with itself. The spec for the shape is
  `docs/presentation.md`; a change to the shape is a change to that file first. (Revised 2026-10-26 by [**D110
  (reply-after-the-card)**](#d110): a turn after a card has shown is the model's own reply, closed by the one
  line `handoff` prints, so the positional rule holds for that line and the reply stands above it.) Promoted
  from the
  2026-08-28 presentation build, merging its locals `consistency-from-ownership`, `cli-does-what-it-can`,
  `recap-split-by-nature`, `recap-as-wire`, `turn-is-the-anatomy`, `one-seam-turn`, `zero-seam-turn`,
  `whole-anatomy-emitted`, `handoff-owns-every-pointer`, `verb-prints-its-ending`, and
  `one-notice-formatter`. *Tagged in* `docs/presentation.md`, `docs/architecture.md`, and
  `docs/cli-reference.md`.

- <a id="d81"></a>**D81 (detail-file): One untracked file is the wire the model's judgment travels on, and
  the build log is the archive.** `.plumbbob/detail.md` holds the in-flight step's full detail: the three judgment
  rows under a header rule, the `## Summary` lead, the `## <n>` sections whose titles are the highlights,
  and the `## Recommendation`. It is flat per session rather than per build, overwritten before every pause,
  and control-plane ephemera excluded through `info/exclude` like the rest ([**D33 (info-exclude)**](#d33)).
  `checkpoint` records it beneath the step's dated line in the build-log's `## Log` (the Summary and
  highlights, the Readout, the Verdict, the recommendation, then the full story behind each highlight,
  as the pause showed them) and then truncates it, because the ledger is tracked and rides the branch
  into the PR where a commit body dies at the squash-merge, and a pile of stale detail files is its own
  flood; the commit body keeps its marker and the `--body` prose only, so one durable copy exists, and
  the lead line's bracket points at the entry. The plan commit records the cold read the same way,
  beneath a `plan committed` line. "expand 2" at the pause is a lookup of the file's `## 2`, an older
  step takes its number and is answered from its Log entry, and neither is ever a recall. (Revised
  2026-09-02, before release: the archive moved from the commit body to the ledger, Rob's call.) (Revised
  2026-09-16: `checkpoint` records the file only when its `# Detail · Step N` header names the step
  landing, or names no step, because a detail written after its own step had landed would otherwise
  ride into the next step's entry; it clears the file either way.) (Revised 2026-12-11: the plan's cold read
  is dated to the plan it read, and `/plumbbob:refine` writes the file too at the plan pause,
  [**D173 (read-dated-to-plan)**](#d173).) Hidden detail is always counted and pointed at (the
  visible highlights carry the count, the `expand` move the affordance), because a silent cut reads as
  coverage. Code stays out of the default turn with one exception: a diff of 20 changed lines or fewer rides
  inline below the readout, and anything larger stays in the working tree behind the diffstat row, because
  code is the single largest source of visual flood and the counted row already says what moved. Where to
  look is introduced by one word, `details:`, a code-spanned `path:line` inside the closing bracket of the
  Summary lead and of Next Up, the form that opens in every host and survives as plain text. (Revised
  2026-10-18 by [**D107 (short-linked-paths)**](#d107): the bracket shows the file's name and line as a
  link, `[intent.md:41](.plumbbob/builds/x/intent.md#L41)`, in place of the code-spanned full path.) (Revised
  2026-10-26 by [**D113 (short-card)**](#d113): the highlights leave the card for the detail file and the
  record, and the card points at the file once, from a `[more details](…)` link at its foot, in place of the
  Summary lead's bracket.)
  Promoted from
  the 2026-08-28 presentation build, merging its locals `latest-detail-file`, `latest-card-addressing`,
  `honest-elision`, `code-on-request`, and `details-one-word`. *Tagged in* `docs/presentation.md`,
  `docs/cli-reference.md`, and `docs/state-and-git.md`.

- <a id="d82"></a>**D82 (readout-ladder): The readout is an instrument, a green row collapses to a count
  and a red row names one offender, and the Verdict is computed worst-of over the same rows.** The fence
  holds seven rows at most, in order: `check`, `done-when`, `decisions`, `constraints`, `seam`, `diff`,
  `spent`. Measured beats attested: the CLI's `check`, `seam`, `diff`, and `spent` rows overwrite anything
  the model wrote for them, and the constraint count is read from `## Constraints`, because every row the
  model attests is one it can pad or get wrong, and determinism is what earns the readout its trust. Each
  measuring row opens with a verdict word from a closed set (true, failing, or `drift`, the plan-wrong word
  the agent envelope already uses, [**D52 (blocked-vs-drift)**](#d52)); a green row collapses to a count that
  sizes its universe (`green: 11 of 11 checks`, `held: 6 of 6 declared, no strays`) and a red row names the
  one offender with its slug and one clause, its evidence on an indented `→` line, because the question a
  reviewer brings to an instrument is "is anything off?" and a count answers it faster than a list; a row
  that cannot apply vanishes, one whose good state is meaningful collapses to it, and every fence line fits
  80 columns (13 of label, 67 of value) by counted degradation, never a silent cut. The gate verdict has one
  home, the `check` row, measured from the last run's summary; a narrowed run names the slots it skipped
  there (`· without test`), and the phrase `NOT the full check` retires. The Verdict folds those same rows
  worst-of with the step's accrued stats onto a four-rung ladder in the plumb register, `● Plumb`,
  `◐ A hair off`, `○ Out of plumb`, `✗ Not standing`, naming its worst component in a trailing
  parenthetical, because a computed verdict is trustworthy where a vibed one is theater, and the split that
  earns the fourth rung is "fix the work" against "fix the plan". The step identity renders once per turn:
  the progress count rides Next Up, so the Verdict says only the one thing it says; and the out-of-band
  rung excludes plumbbob's own plan commits, because an advisory that trips on routine housekeeping stops
  meaning anything within three steps. (Revised 2026-09-03: a strayed seam folds to `◐ A hair off` at the
  pause as well as the boundary, never to `○ Out of plumb`, because the seam is awareness rather than a
  lock ([**D13 (no-edit-guards)**](#d13)) and the pause's card was offering `looks good` beneath a
  Verdict that said fix the work; `strayed` is the row's advisory word, a fourth class beside true,
  failing, and drift, and both tiers name the rung `seam strayed`.) (Revised 2026-09-04: the `seam` and
  `diff` rows measure the step's whole product, everything changed since HEAD with new files counted as
  all-added lines, because the previous measure was the working tree against the index and so went blind on
  exactly the step whose product is a new file: no seam row, no diff row, and a Verdict folded without
  either.) (Revised 2026-10-26 by [**D113 (short-card)**](#d113): the `diff` row lists the changed files on
  continuation lines beneath it; and by [**D111 (state-table)**](#d111): the Verdict is the header row of the
  card's state table, folded from the same rows.) (Revised 2026-11-13 by
  [**D153 (proof-replaces-done-when)**](#d153): the second row is `proof`, and the CLI writes it once the proof's
  command has run; and by [**D155 (reach-is-computed)**](#d155): a step with a stored reach shows `plumb` in the
  `seam` row's place.) Promoted from the 2026-08-28
  presentation build, merging its locals
  `readout-and-summary`, `collapse-to-count`, `vanish-or-collapse`, `worst-of-banner`, `circle-ladder`,
  `plumb-when-natural`, `verdict-in-the-row`, `narrowing-named-not-shouted`, `recap-width-budget`,
  `progress-on-next-up`, `spent-row`, and `own-commits-not-out-of-band`. *Tagged in*
  `docs/presentation.md` and `docs/cli-reference.md`.

- <a id="d83"></a>**D83 (card-teaches-itself): Every part outside the fence is a labeled line, the Your
  Call block names the moves a human actually makes, and a decision turn's last words are the model's
  recommendation.** Every part outside the readout fence is one bold label, a colon, and text that wraps
  (`**Summary**:`, `**Readout**:`, `**Verdict**:`, `**Next Up**:`, `**Your Call**:`,
  `**Recommendation**:`), one blank line between blocks, fences never nesting, because the pause used to run
  five visual grammars at once and only columnar rows need a fence. The Your Call block quotes what the
  human says and states what happens next, and it lists the four real replies (`looks good`; `expand`, or
  any question; anything that reads as direction; `revert` last, since a destructive move is named rather
  than discovered), because nobody types "needs work" and the move made most, zeroing in on one part before
  approving, was not on the card at all; `looks good` renders only while the measured check is green, since
  offering a move the checkpoint would refuse teaches a false ceremony. (Revised 2026-10-16 by
  [**D87 (pause-once)**](#d87) and [**D88 (current-step-shown)**](#d88): a step pause's block opens on a
  seventh label, `**Now**:`, naming the step in flight with its count, and the Readout label stops
  repeating it; the block renders once per pause, a later turn at a pause nothing has changed ends on the
  one-line reminder, and the `expand` move's outcome clause says how the block comes back.) The recommendation follows the card
  behind a label the CLI prepends, the move as its own sentence and then the reason, because the card
  teaches the moves without saying which to take, and a pause that leaves the human deciding unassisted is a
  defect, not a missing nicety. Three tiers scale the ending to the turn: a decision turn (the build and
  verify pause, the plan pause, an auto halt) carries the whole block, an orientation turn (status, the
  boundary, finish) the lead line, the Verdict, and Next Up, a driver turn (park, spike, use, recover,
  revert, agent runs) the lead line and Next Up, because the Your Call block belongs only where a decision
  is pending. (Revised 2026-09-16 by [**D85 (range-top-lands)**](#d85): the auto halt in that first list is
  a halt on trouble, which leaves a step unlanded; a clean halt lands its step and ends on the boundary.)
  Next Up carries the progress count and the plan's model recommendation
  ([**D62 (model-recommendation)**](#d62)), the one token besides the label a line may bold, because it is the
  token the human acts on before the next run. (Revised 2026-09-22 by [**D86 (build-order)**](#d86): Next Up
  may carry one indented line beneath it, the build order and the park count, the one continuation outside
  a fence that wears no label of its own.) (Revised 2026-10-26 by [**D111 (state-table)**](#d111): the Verdict,
  Now, Next Up, and the rows beneath Next Up ride a two-column table at the card's foot, above the
  recommendation, and Your Call stands above the table; by [**D113 (short-card)**](#d113): the highlights leave
  the card, and a `[more details](…)` link follows the recommendation; and by [**D110
  (reply-after-the-card)**](#d110): the direction move's outcome reads `I make the change and say what moved`.)
  Promoted from the 2026-08-28 presentation build, merging its
  locals `labeled-lines`, `instructive-choice`, `real-moves`, `verdict-last`, `recommendation-last`,
  `labeled-recommendation`, and `three-tier-anatomy`. *Tagged in* `docs/presentation.md` and
  `docs/skills-reference.md`.

- <a id="d84"></a>**D84 (one-liner-register): A line plumbbob says out loud states its fact and never the
  move, and where it sits picks its head.** An ending goes to stdout as one block and its lead line wears a
  bold label like every other part of it (`**Checkpoint**: Step 15 complete (2d917cde7)`,
  `**Parked**: should /password-reset get the same throttle? (tangent)`): the label names the artifact that
  landed or the subject that moved, the fact reads on from it, `checkpointed` is no longer a word the CLI
  says, a capture's tag rides the tail so the printed line and the ledger line match, and `Step N` is a
  proper noun throughout. An advisory belongs to the ending it qualifies, so it rides stdout unprefixed as a
  capitalized sentence, the `⚠` glyph trailing the fact and one indented `→` line beneath it carrying the
  remedy; the `heads-up` and `note` labels retire, because the glyph table already gives `⚠` to a warning
  and `→` to what happens next. A refusal is not an ending: nothing landed, so it goes to stderr with the
  `plumbbob:` prefix, which earns its one colon by naming the speaker where checkride's output and git's
  share one result and scrollback is grepped for that word. The detail is one trailing parenthetical that
  degrades by count (`and 2 others`). No pointer rides a single line; every ending closes on its Next Up,
  the one exception being `start`, which ends on its remedy line because the plan skill owns the turn that
  follows and no step exists to aim at. The register governs one-liners only: the dashboard, `recover`'s
  check lines, and the sentinel headers keep their shape. Glyphs are a closed set of text-presentation
  codepoints, each always paired with its word, because renderers differ, fonts drop glyphs to tofu, and
  screen readers speak Unicode names. (Revised 2026-09-04, settling Q13 (two-pointer-vocabularies) from the
  2026-08-28 presentation build: the dashboard's `next → build step 1 — /plumbbob:build` keeps naming the
  move while every ending's `**Next Up**` keeps stating the fact, because the dashboard is the one surface
  read while choosing what to type, and it renders inside a `text` fence where a bold label would be
  literal characters.) (Revised 2026-10-26 by [**D111 (state-table)**](#d111): an orientation ending closes on
  its state table, Next Up one of its rows; a driver ending keeps the one labeled line.) Promoted from the
  2026-08-28 presentation build, merging its locals
  `own-lines-one-colon`, `fact-not-move`, `advisory-glyph`, `register-is-one-liners`,
  `transitions-wear-the-label`, `word-carries-meaning`, and `text-glyphs-only`. *Tagged in*
  `docs/presentation.md` and `docs/cli-reference.md`.

- <a id="d85"></a>**D85 (range-top-lands): A range lands its top step, and a halt takes the tier of what it
  leaves behind.** `/plumbbob:build N-M` self-approves N through M, M included, and hands back once M has
  landed, because a typed range is the human asking for exactly those steps and the latch already allows a
  checkpoint at or under the ceiling, refusing only past it ([**D65 (human-typed-grants)**](#d65)). An
  `--auto` or range halt comes in two kinds. A halt on trouble (a red check, a self-review mismatch, a
  `blocked` or `drift` envelope, a new decision) stops with a step still in flight and a call pending on
  it, so it is a decision turn: the detail file, `handoff`, the whole block. A clean halt (the top of the
  range, or no planned step left) lands its last step first, so nothing is pending, and its ending is that
  checkpoint's own block, relayed whole, with no detail file and no `handoff`. `N-N` is a range like any
  other and lands step N; only a bare `/plumbbob:build N` ends at the pause. `plumbbob build` names the top
  step as it enters it, because the choice between landing a step and holding it is made before
  `checkpoint` ever runs. The halt rule used to send every halt through `handoff`, and since the
  presentation build `handoff` renders the approval pause for an open step and only a Verdict and Next Up
  at the boundary, so the one reading that made the old rule work was to leave M open. The eval tier's
  range contract caught models taking it: the top step sat at a pause in 2 of 4 runs across the
  2026-09-03 and 2026-09-05 sweeps, where 0.9.0 had landed it in 5 of 5. (Revised 2026-09-16, after
  0.12.0: the `build` line also names the last step an `--auto` run or an overlong range reaches,
  because the end of the plan is the other clean halt, and the eval tier's contract 9 measures it.)
  (Revised 2026-10-17: a range may list its steps, and it lands exactly the steps it names, walked in
  build order from its first undone one and halted before the first step it does not name, so `N-M`
  grants N through M where the latch used to allow every step under M; the top is the last undone step
  the range names ([**D91 (step-list-grants)**](#d91)).) (Revised 2026-10-17 by
  [**D94 (auto-and-stops)**](#d94): under `--auto`, a step the plan's build ranges name as a bare range
  halts at its pause, a decision turn, and `plumbbob build` says so as it enters the step.) (Revised
  2026-10-18 by [**D100 (stop-card)**](#d100): a run's clean halt lands its top step first, as any clean
  halt does, and then ends on the stop card rather than the checkpoint's block, because a landing range's
  stop is a review and the block gave it nothing to read.) Amends
  [**D56 (auto-composes)**](#d56) and [**D83 (card-teaches-itself)**](#d83). *Tagged in* the `build`
  skill, `docs/presentation.md`, and `docs/cli-reference.md`.

- <a id="d86"></a>**D86 (build-order): A step keeps its number for life, and the sequence to build the rest
  lives on one line the CLI writes.** `## Build order` in `intent.md` holds the undone step numbers in the
  sequence to build them (`7, 8, 5, 10, 6`); `plumbbob order` writes it, the numbers given first and every
  other undone step following in document order, so the line is the whole remaining sequence; and every
  next-step pick reads it through one merge (`orderSteps`): the dashboard's `← next`, a bare
  `plumbbob build`, `checkpoint`'s fallback, and the card's Next Up. A refined plan appends a step whose
  number says nothing about when it lands, so the human was carrying the permutation in their head and
  typing it into every `build`, and a picker that disagrees with the reminder is worse than no reminder.
  The plan is where the line lives, not a sidecar file, because the plan is already the tracked,
  human-readable document the step and refine skills edit, the section parser already reads it, and a plan
  without the section reads in document order with no migration. The verb is the write path, because it
  validates what a hand edit cannot (every number an undone step, none twice), while a hand edit still
  parses. The card reminds beneath Next Up on one indented line, only when the sequence departs from the
  numbering (five steps, then a count), and carries the park count as `parked 2 of 7 open` whenever
  anything was parked, because a reminder that repeats the numbering is noise and an indented line is the
  one continuation the anatomy reads as part of the label above it; the dashboard shows the same two, the
  order whole. Numbering stays the plan's own: nothing renumbers, a range grant still names plan numbers
  ([**D85 (range-top-lands)**](#d85)), and `recover` reports a line naming a step the plan lacks without
  rewriting it. (Revised 2026-10-17 by [**D93 (range-on-the-card)**](#d93): when the plan declares build
  ranges, the note opens on the range holding the step and the command that runs what is left of it,
  `· range 3 of 5: /plumbbob:build 6-9`, ahead of the build order and the parks, and the dashboard lists
  the ranges beneath the steps. Revised again 2026-10-18: the line and `plumbbob order` read spans
  beside numbers, `1, 6, 2-4, 7, 5`, with or without a space after each comma, each span naming its steps
  in place through the grammar of [**D91 (step-list-grants)**](#d91), and the verb still writes every
  step out.) (Revised 2026-10-19: the merge puts a landed step the line leaves out ahead of the line,
  because the verb lists undone steps alone, so such a step landed before the line was written; the
  undone sequence is unchanged, and a line written while a range is partly landed no longer reads as
  cutting that range. A range's span in the build order ends at its last undone step, so a step placed
  after all of them flags nothing.) Amends [**D6 (parseable-steps)**](#d6) (a second machine-read section) and
  [**D83 (card-teaches-itself)**](#d83) (the one unlabeled continuation under Next Up). (Revised 2026-10-26 by
  [**D111 (state-table)**](#d111): the build order and the park count are rows of the state table, `Order` and
  `Parked`, where they rode the indented note; the order still renders only while `## Build order` re-sequences
  the plan.) *Tagged in*
  `orient.ts`, `order.ts`, `build.ts`, `checkpoint.ts`, `handoff.ts`, `recover.ts`, the `order`, `step`,
  `refine`, and `harvest` skills, `templates/intent.md`, `docs/presentation.md`, and
  `docs/cli-reference.md`.

- <a id="d87"></a>**D87 (pause-once): A step pause renders its whole block once; a later turn at the same
  pause ends on one reminder line, and the block comes back on `--full` or when the pause changes.** The
  turn that reaches a pause is the block and nothing else; a turn at the same pause with nothing about it
  changed is the model's answer and then the driver pointer `handoff` already renders,
  `**Next Up**: Back to Step 2 of 3 - <title>`, the line a park closes on, so a question and a tangent at
  the same pause end on the same line, because the answer is what the human asked for, and about 40 lines
  beneath it push it off the screen (issue #6: every reply during a pause carried the whole block under an
  answer of a sentence or two). The CLI picks the form from a stamp of its last render (the step number,
  the detail file, and the measured `check`, `seam`, and `diff` rows; never `spent`, which counts turns
  and would make every render look new), because a deterministic line is the CLI's to render
  ([**D80 (cli-renders-model-relays)**](#d80)) and one rule for every pause turn keeps the skills' ending a
  single relay. The block returns when the pause changes (the detail file, a file in the seam, the check
  row) and on request: `plumbbob handoff --full` prints it whatever the stamp says, the `expand` move names
  the phrase that asks for it (`show the pause`), and a session without the block in front of it (a fresh
  window, or after `/clear`) asks the same way; `checkpoint`, `revert`, and `abandon` clear the stamp.
  (Revised 2026-10-18 by [**D100 (stop-card)**](#d100): the stop card that closes a run's range renders
  once too, under a stamp of its own (the range, the detail file, and the measured rows); its reminder
  reads `Back to Range 3 of 5's stop - <its stop>`, `plumbbob handoff --stop --full` brings it back, and
  the record clears the stamp.) (Revised 2026-10-26 by [**D110 (reply-after-the-card)**](#d110): the stamp
  records that the card showed, never what it said, so a changed detail file, an edit, or a gate run that moved
  the check row keeps the reminder; the card comes back only on `--full`, and a boundary already shown ends on
  its pointer the same way.)
  Promoted from the 2026-10-08 said-once-said-whole build, merging its locals `pause-once`,
  `cli-picks-the-form`, and `stamp-skips-spent`. *Tagged in* `docs/presentation.md`.

- <a id="d88"></a>**D88 (current-step-shown): A step pause's block opens on the step in flight with its
  count, under the label `Now`, and the Readout label stops repeating it.** Every step pause at the
  decision tier (the build and verify pauses, and an auto halt on trouble) opens on
  `**Now**: Step 2 of 3 - <title>`, written the way Next Up writes the step to come, and the reminder a
  pause already shown ends on names the same step (`Back to Step 2 of 3`), because the step was named only
  in the Readout label, mid-block and without its count, while the one `Step N of M` the eye found was
  Next Up's, a step ahead, and the human kept asking which step they were on and working it out by
  subtraction. The label is `Now` because it pairs with `Next Up`, the two lines bracketing the block, and
  it states the fact and no move ([**D84 (one-liner-register)**](#d84)). The Readout label collapses to the
  bare `**Readout**:`, on the block and in the build-log record alike, because the record's dated Log line
  already names the step and one `readoutLabel` stays one function; the count is the plan's own, the step
  number over the total, the way Next Up counts, so the two lines agree under a re-sequenced build order
  ([**D86 (build-order)**](#d86)). The plan pause has no step in flight and renders no `Now` line. (Revised
  2026-10-26 by [**D111 (state-table)**](#d111): the step in flight is the state table's Now row, beneath the
  Verdict, where it opened the card.) Promoted
  from the 2026-10-08 said-once-said-whole build, where Q2 (reminder-shape) settled it with the human's
  addition, merging its locals `current-step-shown` and `record-follows-card`. *Tagged in*
  `docs/presentation.md`.

- <a id="d89"></a>**D89 (block-once): A turn that printed a pause or a boundary and did not relay it is held
  open once, and plumbbob counts the once itself.** A `Stop` hook checks the turn's text against the ending
  plumbbob last printed in that turn (a pause has to close the turn; a boundary has to appear in it), and on
  a miss it answers once, with a one-line reason the model acts on and the human reads in full, naming the
  command that reprints the ending; the retried turn then ends whatever it holds. Holding the turn open beats
  surfacing the miss in a `systemMessage`, because surfacing leaves the human to ask for the block, one round
  trip per miss, and the relay misses often enough for that to add up: the 2026-10-17 sweep found 31 of 35
  decision endings whole and 10 of 10 boundaries, with nothing after the relay in 51 of 55, so about one
  ending in ten still slips, as it did on 2026-09-17. The hold cannot hide a miss, since `Stop` fires after
  the turn has streamed and the broken text stays on screen above the retry, but once
  [**D87 (pause-once)**](#d87) shrinks a repeat to one line it costs one stray paragraph at most. The
  mechanics come from a spike on Claude Code 2.1.283. The check reads the final message from
  `last_assistant_message` on `Stop`'s stdin, never from the transcript, which does not yet hold that
  message when the hook fires (one run's snapshot had no assistant entry, though the entry is stamped 65 ms
  before the hook ran); the transcript still supplies the turn's earlier messages, which a boundary's check
  needs, and a payload without the field comes from a host too old to check, so the hook exits 0 and says
  nothing. It speaks through `additionalContext` rather than `decision: "block"`. Both hold the turn open,
  set `stop_hook_active`, and count toward the harness's cap of eight continuations in a row (the harness
  calls either one a block), but a block prints `Stop hook error` and an error footer on the human's screen,
  and a missed relay is the model's slip rather than an error the human has to act on, so the human reads
  `Stop hook feedback` instead, in the channel `turn`'s nudge and the light tier
  ([**D25 (light-then-heavy)**](#d25)) already speak in. **It is the first plumbbob hook that holds a turn
  open, and what it holds is the ending.** The work stays guidance, no edit blocked
  ([**D10 (pause-not-lock)**](#d10), [**D13 (no-edit-guards)**](#d13)); the record is latched, a verb
  refused until a human turn ([**D64 (approval-latch)**](#d64)); a raw commit is a question, never a denial
  ([**D66 (oob-commits-surfaced)**](#d66)); and the code is checkride's, whose gate holds a red turn open
  until it goes green ([**D75 (two-gates)**](#d75)). The relay check lets go after one try where that gate
  holds on, because a red check is a fault in the code that the model can fix, while a second miss is
  already on the human's screen and in the eval tier's count, and a check that held on would make the hook
  the clock instead of the human. It runs beside that gate on identical payloads, and owes it two things.
  It never cancels the gate's block, so it never sends `continue: false`, which ends the turn over a sibling
  hook's block in the same round. And it never falls silent under the gate, so it counts its once in its
  own record, by the `TURN` it held, never by `stop_hook_active`, which is shared and names nobody: the gate
  re-blocks on every `Stop` while red, and a probe that trusted the flag went quiet for the rest of a red
  turn and let a retry that closed on a question through. `TURN` holds as the key, since it has ticked
  before `Stop` even under `claude -p` and stands still across a continuation, which fires no
  `UserPromptSubmit`. The build's closing A/B measures the check, and a hold on an ending that was already
  whole reopens this entry. That A/B ran both arms at one commit on 2026-10-17, and it found exactly that.
  The check held 8 turns open across 50 runs. Three were real misses, and each came back whole on the
  retry: a pause card the turn never relayed, and two plan cards the model wrote into, one with a
  paragraph inside the card and one with two after it. The other five relays already carried every part
  of their ending in order, and each had changed one line (two swapped a pair of Your Call moves, one put
  a move in backticks, one reworded the Summary lead, one reworded the Recommendation). The check compared
  line for line, so it held a card the human had already read, and the retry put it on screen twice,
  which is why the arm with the check read 27 of 35 decision endings whole against 30 of 35 without it.
  By this entry's own test that reopened it, on how strictly the check compares rather than on whether a
  missed ending is held. (Revised 2026-10-17: the check reads a relay by its parts, in the printed
  block's order, with no paragraph inside a part that the block does not have there and, after a decision
  ending's last part, none at all. It compares only the Readout table and the Verdict line exactly,
  because those are the facts the CLI measured; the Summary and the Recommendation are the model's own
  prose, and a reordered Your Call still offers every move. Replayed against the A/B's eight holds, it
  lets the five one-line changes through and still holds the three misses, and it holds a relay that
  keeps every part but turns a red check row green or changes the Verdict, which parts and order alone,
  the other choice, would have passed.) (Revised 2026-10-18 by [**D103 (stop-latched)**](#d103): the
  checkpoint that completes a range under the `RUN` mark writes its `RELAY` record as owing the stop
  card, and the check holds a turn whose last ending still owes it, once, naming
  `plumbbob handoff --stop` as the retry; the card's own render then takes the record's place at the
  decision tier, with `plumbbob handoff --stop --full` as its reprint.) (Revised 2026-10-26 by [**D110
  (reply-after-the-card)**](#d110): a reminder's retry prints the reminder again, whatever changed since the
  card; and by [**D111 (state-table)**](#d111): the check reads each state-table row as a part and compares the
  Verdict as the header row's fact.) (Revised 2026-10-31 by [**D121 (reply-after-the-tools)**](#d121): a
  reminder carried whole as the final message, with the reply written above a tool call earlier in the turn, is
  held once too, by a reason that asks for the reply again under no command; it is a second reason, not a relay
  miss, and the receipt counts it apart from the holds on an ending already whole.) Promoted from the
  2026-10-08 said-once-said-whole build, where Q1 (relay-check-tier) settled the tier and the spike
  settled the mechanics, merging its local `block-once`. *Evidence in*
  `.plumbbob/builds/2026-10-08-said-once-said-whole/spike-01-stop-hook.md` and
  [the A/B receipt](evals/2026-10-17-relay.md).

- <a id="d90"></a>**D90 (notice-not-turn): A background job's notice is not a human turn: it ticks
  nothing, keeps the grant, and clears only an ending its own turn already judged.** The harness reports
  a finished background job through `UserPromptSubmit`, as a prompt nobody typed (a shell job, a Monitor
  event, a subagent's task notice or its report), and the `turn` hook counted every one. That opened the
  latch it exists to hold. A notice arriving while a step sat at its pause raised `TURN` past the step's
  entry stamp, the one sign [**D64 (approval-latch)**](#d64) reads that a human answered, and the build
  that settled this caught it on itself: two of its own background jobs reported back, and a read-only
  `checkLatch` would have let step 1 land in the turn that built it. It also cut ranges short, since a
  notice rewrote `GRANT` like any prompt: on 2026-10-16 checkride's `48-57` lost its grant at step 49 and
  fascicle's `10-12` at step 11, each to a Stryker run that reported back partway. So a prompt that opens,
  at its first character, on `<task-notification>` or `<agent-message from="…">` is a notice, and for one the hook
  leaves `TURN` and `GRANT` as they were and emits no in-flight nudge. A spike on Claude Code 2.1.283 and
  2.1.302 found nothing else that tells the two apart (all 29 captured prompts carried the same eight
  keys), and the opening frame sorted every one of them the way the transcript does. A misread errs safe:
  a typed prompt taken for a notice costs one tick and one grant, which only makes the latch stricter.
  Headless `claude -p`, Cursor, a Monitor's timeout, and `/loop`'s wakeups were not probed, and a notice
  on a frame the rule does not name still counts as a turn, as every notice did before. A notice that
  starts a turn of its own also clears `RELAY`, because the ending in it was judged when its own turn
  ended, and with `TURN` standing still the notice's turn would read as the one that printed it and be
  held open for a card the human has already read ([**D89 (block-once)**](#d89)). Marking that ending as
  held would not do, since a hold carries forward within one `TURN` and would wave through a new ending
  printed after the notice. A notice the harness folds into a turn already running is the exception: it
  arrives under that turn's `prompt_id`, before the turn's `Stop` has judged the ending the turn just
  printed, so the hook keeps the id of the last prompt it saw in `.plumbbob/PROMPT` and leaves `RELAY`
  alone for a notice that carries it. Amends [**D64 (approval-latch)**](#d64), whose human turn a notice
  is not, and [**D65 (human-typed-grants)**](#d65), whose `GRANT` a notice leaves standing. Promoted from
  the 2026-10-17 build-ranges build, merging its locals `notice-not-turn` and `notice-clears-relay`.
  *Evidence in* `.plumbbob/builds/2026-10-17-build-ranges/spike-01-task-notice.md`. *Tagged in*
  `docs/cli-reference.md` and `docs/state-and-git.md`.

- <a id="d91"></a>**D91 (step-list-grants): A range may list its steps, and it grants exactly the steps it
  names, walked in build order.** A typed range is a span `N-M` or numbers and spans joined by commas
  (`20,5-9`). The turn hook mints a `GRANT` of exactly that set, stored in its normal form
  (`steps 5-9,20`, never expanded, so `1-100000` stays one short line), and the latch lands a step the
  set names and refuses any other by name, *because* the set is fixed by what the human typed, so no
  later edit to the plan or its build order can widen it. Reading `N-M` as "through M in build order"
  would have been shorter to type, but it lets the model widen a grant by reordering the plan, the side
  door [**D67 (auto-not-a-grant)**](#d67) closed for settings. Ranges needed this once the build order
  ([**D86 (build-order)**](#d86)) re-sequenced a stretch. A range named plan numbers and landed every
  step up to its top, so a step appended later and ordered inside a stretch cut the range short or split
  it: on 2026-10-16 checkride's `48-57` could reach only 51 with step 76 next, and fascicle's run of
  steps 20 and 5 to 9 had to be typed as two. A plain `N-M` now grants exactly N through M, which is what
  [**D85 (range-top-lands)**](#d85) always said it did, where the latch used to allow every step under M.
  Once any number in the argument run carries a comma or a dash, every number and span in the run joins
  one set, *because* `20, 5-9` typed with a space read as `range 9`, which refused the range's first
  step. Bare numbers alone still mint nothing, a comma after the run's last number belongs to the
  sentence, and a range that does not parse mints nothing even beside `--auto`, so a typo never widens
  into an unbounded grant. A set has no order of its own, so the build order supplies one: a range starts
  at its first undone step in build order however it is written, walks forward in build order, and halts
  before the first step it does not name. `status --invoked` points the dashboard at that first step, and
  `plumbbob build` names the last undone step the range holds as its top. One pure module,
  `src/lib/steplist.ts`, holds the grammar, and the hook, the latch, `build`, and the dashboard all read
  it, so no two of them can read one set of keystrokes two ways. A `range M` grant, the form a hook from
  before this rule mints, still lands with its ceiling, so a session whose installed plugin predates the
  change keeps its ranges. (Revised 2026-10-30, closing GitHub issue #9: the range-top notice of
  [**D85 (range-top-lands)**](#d85) reads the next step as the first undone step in build order other
  than the one entered, not the first after its position, so a range typed above an earlier undone step
  halts after its first step, as the walk in the `build` skill already said while its bullet on that
  case read the other way; the notice's detail names the step the walk halts before. Rob's call.)
  Amends [**D65 (human-typed-grants)**](#d65), whose `GRANT` gains the
  `steps` form, and [**D85 (range-top-lands)**](#d85). Promoted from the 2026-10-17 build-ranges build,
  merging its locals `step-list-grants` and `list-reading`. *Tagged in* the `build` skill,
  `docs/cli-reference.md`, and `docs/state-and-git.md`.

- <a id="d92"></a>**D92 (build-ranges): A plan says where the build stops for a human call, in a
  `## Build ranges` section the card reads back as advice.** The section sits in `intent.md` right after
  `## Build order`, one numbered item per range: the command the human types, in backticks and written as a
  typed range is (`1`, `2-5`, `20,5-9`, [**D91 (step-list-grants)**](#d91)), a comma, then `**stop:**` and
  what the human decides or reviews there, with an optional `- model:` sub-line and any other sub-line (a
  `- note:` on what to watch for) left to the reader, *because* the Steps grammar already reads this way,
  an item wraps where a table row of prose runs off the screen, and the item's number is the handle the
  card counts by. The plan is where it lives because the plan is already the tracked document the skills
  edit and the parser reads, the reason [**D86 (build-order)**](#d86) put the sequence there, and the
  three sections a model wrote by hand on 2026-10-16 (checkride's polyglot build, fascicle's OpenRouter
  build, and this repo's said-once build) already sat in a plan. The command's form says where a range
  stops: a bare `N` builds step N to its pause, so its stop is a call made before the step lands, and a
  span lands every step it names and stops at the boundary after the last
  ([**D85 (range-top-lands)**](#d85)), so its stop is a review of what landed, and a stop needs no kind of
  its own. The plan places the stops and the CLI never does: a range ends where a human call is due (a
  decision the plan leaves open, a review before later steps build on what landed, or a thing only the
  human can do, such as a push, a live key, or spending money) and nowhere else, *because* where a call
  falls is judgment, and all three hand-written sections cut at exactly those points. A range grants
  nothing. The human still types the command, since a grant comes only from the literal prompt
  ([**D65 (human-typed-grants)**](#d65)) and a line the model can edit would be a grant it could forge
  ([**D67 (auto-not-a-grant)**](#d67)); and the section's command and the grant the hook mints are read by
  one parser, `src/lib/steplist.ts`, because a card that read a range one way while the hook read it
  another would suggest a command that does something else. (Revised 2026-10-18 by
  [**D96 (plan-names-the-grant)**](#d96): a range grants nothing until the human types the run that
  names it, and the turn hook then mints `steps <what is left>` from the plan as it stands at the
  keystroke, nothing for a bare range, while the item's command stays the range's definition.) A range's
  progress is derived and never stored, done when every step it names is `[x]` and in progress when it
  holds the next undone step in build order, *because* the boxes are already the truth and a second copy of a fact is one more thing to
  drift; what is left of it is its undone steps, written in build order. Its model is what its own
  `- model:` line says, never computed from its steps, because a ranking of model names in code goes stale
  with the next release, the reason tokens and cost stay out of the `spent` row. An item whose command or
  stop still holds a `<...>` fill-in is scaffold, neither a range nor a report, the rule
  [**D77 (placeholder-uncounted)**](#d77) set for the scaffolded question, so the template's placeholder
  puts no warning on a fresh build's dashboard, and the coverage check
  [**D93 (range-on-the-card)**](#d93) reports runs only once a real range parses. (Revised 2026-10-19: a
  step added at a stop goes into a range still to come, or a bare range of its own when it brings a call,
  and never into a range that has landed, *because* that range's call was made and the step would reopen
  it; a new range takes the next free item number and no item is renumbered, since the STOP stamp, the
  detail file's header, and the record find a landed range by its number. `plumbbob harvest` refuses a
  range holding an undone step the ledger never landed, `step 13 joined it after it landed`, apart from
  a step landed and reopened, and its remedy is the move and a rerun in the same reply.) (Revised
  2026-10-22 by [**D109 (ranges-follow-the-order)**](#d109): `plumbbob order` files a step it places in
  the range the order puts it in, and re-cuts a range the order moves a step out of, wherever the order
  settles which; the stops stay the plan's.) Promoted from the
  2026-10-17 build-ranges build, merging its locals `plan-holds-ranges`, `range-grammar`,
  `form-says-where`, `advice-not-grant`, `one-grammar`, `state-is-derived`, `plan-places-stops`,
  `model-declared`, and `scaffold-range`. *Tagged in* `docs/presentation.md`.

- <a id="d93"></a>**D93 (range-on-the-card): The card names the range to type next, and the boundary where
  a range's last step lands says why the build stops there.** Beneath Next Up, the note opens on the range
  holding the step the pointer names and the command that runs what is left of it,
  `· range 3 of 5: /plumbbob:build 6-9`, ahead of the build order and the parks, at the plan pause, the
  plan commit, a step pause, and a boundary alike. While it suggests a range, the bracket's bold model is
  the range's rather than the step's, and the note names no model, *because* the bold token is the
  `/model` the human picks before typing the command, and a range's first step is often not its hardest.
  On the boundary where a landing range's last undone step lands, however it landed, a
  `**Stop**: Range 3 of 5 landed - <its stop text>` part rides between the advisories and Next Up, and
  nowhere else: never for a bare range, whose stop is its own pause, where the injected dashboard already
  puts the stop text in front of the model writing the recommendation. The label is `Stop` because it
  names the thing the plan wrote (`**stop:**` is the item's key), reads as a noun on the card the way
  `Checkpoint` does, and the two questions the human brings to a boundary are what to type next and why
  the build stopped. The dashboard lists the ranges beneath the steps (`ranges  2 of 5 done`, with `✓` and
  `▸`, each undone range with its command, model, and stop), and its `next →` names the range's command.
  (Revised 2026-10-18 by [**D98 (card-names-the-run)**](#d98): the segment and the pointer name
  `/plumbbob:run` with the steps it lands in a bracket, `· range 3 of 5: /plumbbob:run (steps 6-9)`,
  where they named the range's explicit command, and at the pause on a range's last step the segment
  reads `range 3 of 5 lands with step 9` and names no run.)
  Each line renders only when the plan declares ranges and the line says something the card does not
  already hold, *because* a reminder that repeats what is on screen is noise, the call
  [**D86 (build-order)**](#d86) made for its own line, so a plan without the section renders exactly as it
  did. A range the plan has outgrown is reported and never rewritten by the CLI: one naming a step the
  plan lacks, a step two ranges both name, an undone step no range names, or an undone step from outside
  a range that the build order places between two of its own. The dashboard carries a `⚠` row for it,
  `recover` names one that points at a step the plan lacks (as it does for the build order), and the card
  says the range needs a re-cut, and why, in place of a command, *because* only the human knows where the
  stop belongs now, and a suggested command that halts early is the failure ranges exist to remove. The
  exact strings are `docs/presentation.md`'s. (Revised 2026-10-22 by
  [**D109 (ranges-follow-the-order)**](#d109): the two drifts a sequence can settle, a step no range names
  and a step the build order puts inside a range, are re-cut by `plumbbob order` wherever the order
  settles them, and reported as before where it does not.) (Revised 2026-10-26 by [**D111
  (state-table)**](#d111): the range segment is the state table's Range row, and the Stop part its Stop row.)
  Promoted from the 2026-10-17 build-ranges build, merging
  its locals `informative-only`, `drift-reported`, `card-shape`, and `range-model`. Amends
  [**D83 (card-teaches-itself)**](#d83) (a labeled part on one boundary) and
  [**D86 (build-order)**](#d86) (the note's first segment). *Tagged in* `docs/presentation.md`.

- <a id="d94"></a>**D94 (auto-and-stops): `--auto` halts at a step the plan's ranges reserve for a human
  call.** Under an `--auto` grant, a step the build ranges name as a bare range is built to its pause and
  halts there at the decision tier, with `plumbbob build` saying so as it enters the step; a review stop
  (the top of a landing range) is run through, and a typed range stays exactly as typed. A plan that
  reserves a call for the human should not have it made by a flag typed for speed, *because* a review can
  wait for the end of a run where a decision cannot be made for the human. The halt is the build notice's
  and the skill's, never the latch's, since the ranges are advice ([**D92 (build-ranges)**](#d92)) and the
  latch reads grants alone ([**D65 (human-typed-grants)**](#d65)). Promoted from the 2026-10-17
  build-ranges build, merging its local `auto-and-stops`. Amends [**D56 (auto-composes)**](#d56) and
  [**D85 (range-top-lands)**](#d85), whose halt list gains this one. *Tagged in* the `build` skill and
  `docs/presentation.md`.

- <a id="d95"></a>**D95 (run-verb): `/plumbbob:run` runs what is left of the range holding the next step, or of
  range N, and ends where that range does.** The verb is `run`, Rob's pick at the plan prompt on 2026-10-17
  over `range` and `build_range`, *because* it names an act, it is the word Rob reached for ("build run
  3"), and it keeps the act apart from the plan's noun: the plan declares ranges, and a run is one range
  being built. Claude Code ships a `/run` skill of its own, so a bare `/run` reaches theirs, the collision
  `/plan`, `/status`, `/doctor`, and `/verify` already accept. With no argument the run names the range
  holding the next undone step in build order, the step in flight counted undone, and `/plumbbob:run N`
  names range N by its item number; either runs what is left of that range, its undone steps in build
  order, *because* that is the range and the steps the card already names beneath Next Up
  ([**D93 (range-on-the-card)**](#d93)) and the item number is the handle the card counts by. A range
  that lands its steps is walked as a typed range is ([**D91 (step-list-grants)**](#d91)) and ends at
  the boundary after its last step; a bare range is built to its pause, where the plan reserved the call
  ([**D94 (auto-and-stops)**](#d94)). A step in flight decides the run: a bare run names the range
  holding it, and a numbered run naming another range refuses ([**D97 (run-refuses)**](#d97)), *because*
  a run that started elsewhere would rewrite the step markers, and its first checkpoint would stage the
  half-built diff into another step's commit. Typed while a step waits at its pause, the run is that
  pause's `looks good`: it lands the step only on a green check and runs on through what is left of the
  range holding it, ending where the range does, so a bare range's run ends once its step lands and a
  landing range's ends on its stop even when the paused step was its last, *because* finishing the run
  that holds the next step is the verb's promise, approving the paused step is its first beat, and a run
  that halted on trouble would otherwise take two replies to resume. The pause card offers the move only
  inside a landing range with steps still ahead of the one in flight, where it does more than
  `looks good`. Nothing chains ranges (`/plumbbob:run 2-4`, and `--auto` beside the verb, are forms this
  build leaves unread), the CLI never decides where a range stops, and there is no `plumbbob run` verb:
  the CLI resolves and records while the skill builds. Amends [**D83 (card-teaches-itself)**](#d83),
  whose Your Call block gains the run as a move at that pause. Promoted from the 2026-10-17
  runs-and-the-stop-card build, merging its locals `run-verb`, `run-names-a-range`, `run-at-a-pause`,
  and `in-flight-first`. *Tagged in* `docs/presentation.md`.

- <a id="d96"></a>**D96 (plan-names-the-grant): The turn hook mints a run's grant from the plan as it stands
  when the human types the verb, and only for the namespaced verb.** `/plumbbob:run` mints
  `steps <what is left>` of the range it names ([**D95 (run-verb)**](#d95)), in the normal form a typed
  list mints (`steps 6-9`, [**D91 (step-list-grants)**](#d91)), and nothing for a bare range, which
  builds to its pause; the set is frozen at the keystroke, so a later edit to the ranges or the build
  order leaves it as it was, and a range on its own still grants nothing. The plan is the source
  *because* the human types the verb against a card that names that range and its steps, so the card,
  the grant, and the dashboard's run header read one plan; a frozen set cannot widen with an edit the
  model makes afterwards, the side door [**D67 (auto-not-a-grant)**](#d67) closed for settings; and
  reading the committed plan instead would disagree with the card after any re-cut at a boundary. Only
  `/plumbbob:run` mints, and it reads the one token after it: a range number names that range, a token
  carrying a dash or a comma mints nothing, and anything else names the next range, *because* a bare
  `/run` reaches Claude Code's own skill and must leave no grant behind, and a span of ranges (`2-4`) is
  a form this build does not define, so it must not be read as another today. `--auto` beside the verb
  adds nothing, a run that names nothing it can walk mints nothing ([**D97 (run-refuses)**](#d97)), a
  plan the hook cannot read mints nothing while the hook still exits 0, and a notice leaves the grant
  alone ([**D90 (notice-not-turn)**](#d90)). The latch reads the grant exactly as it reads a typed
  list's, `/plumbbob:build` mints exactly as it did, and a `range M` grant from a hook before this rule
  still lands with its ceiling, so a session on an older plugin keeps its ranges. Amends
  [**D92 (build-ranges)**](#d92), whose "a range grants nothing" becomes nothing until the human types
  the run that names it, and [**D65 (human-typed-grants)**](#d65), whose literal prompt may now name a
  range the plan resolves. Promoted from the 2026-10-17 runs-and-the-stop-card build, merging its
  locals `plan-names-the-grant` and `namespaced-run`. *Tagged in* `docs/presentation.md`.

- <a id="d97"></a>**D97 (run-refuses): A run that names nothing it can walk mints nothing and refuses with
  the move that unblocks it.** The cases, each with the remedy the dashboard's pointer names: a plan
  without ranges (`/plumbbob:refine ranges` to cut them, or `/plumbbob:build` for the next step); a next
  step no range names, or a flagged range (its drift words, then `/plumbbob:refine ranges`); a landed
  range, or a number no range carries (the range the card names); nothing left (`/plumbbob:finish`); a
  numbered run naming a range other than the one holding the step in flight (`/plumbbob:verify` or
  `/plumbbob:abandon` that step); and any run while a spike is open (`plumbbob spike done`). A run's
  promise is the plan's stops, *because* a run with no range would have no stop or be a single step, and
  a guessed range is the early halt ranges exist to remove ([**D93 (range-on-the-card)**](#d93)); the
  two in-flight cases refuse *because* a run that starts elsewhere rewrites the step markers, and its
  first checkpoint stages the step in flight's half-built diff into another step's commit, while a spike
  is an unresolved fork a run would build on. The hook mints nothing for a refusal, so nothing can land
  in its turn, and `status --run` prints no run header for one: the dashboard renders as it does without
  the flag, and its pointer carries the refusal and the move. The exact strings are
  `docs/presentation.md`'s. Promoted from the 2026-10-17 runs-and-the-stop-card build, merging its local
  `run-refuses` and the refusals `in-flight-first` added. *Tagged in* `docs/presentation.md`.

- <a id="d98"></a>**D98 (card-names-the-run): The card and the dashboard name the run where they named the
  range's command, with the steps it lands beside it.** Beneath Next Up the segment reads
  `· range 3 of 5: /plumbbob:run (steps 6-9)`, the bracket written as the grant the hook will mint
  ([**D96 (plan-names-the-grant)**](#d96)), `(step 9)` for a range down to one step and
  `(step 10 to its pause)` for a bare one; the dashboard's `next →` reads `run range 3 of 5` with the
  verb and the same bracket; the plan pause's `looks good` row says `/plumbbob:run runs range 1 from
  Step 1`; and `status --run` prints a header above the dashboard naming the range, what is left of it,
  where the run ends, its stop, and the grant the hook minted. The plan's item keeps `/plumbbob:build 6-9`
  as the range's definition, *because* the run is what the human types now, the steps are what it will
  land, and every plan written since [**D92 (build-ranges)**](#d92) keeps parsing, its explicit
  commands included. At a step pause the segment names the range holding the step in flight, and the
  bracket opens on that step, since a run typed there lands it first ([**D95 (run-verb)**](#d95)); at
  the pause on a range's last step it reads `range 3 of 5 lands with step 9` and names no run,
  *because* a run typed there ends on that range's stop, and a card naming the next range would suggest
  a run that does not reach it. The bracket's bold model stays that of the range holding the step Next
  Up names, the run the human picks a model for. A flagged range, a step no range names, and a plan
  without ranges render exactly as they did. Amends [**D93 (range-on-the-card)**](#d93), whose segment
  and pointer name the run. (Revised 2026-10-26 by [**D111 (state-table)**](#d111): the run rides the Range row,
  `3 of 5: /plumbbob:run (steps 6-9)`.) (Revised 2026-10-30 by [**D115 (card-weights)**](#d115): the range's
  model rides the Range row beside the range's number, `**3** on Opus: /plumbbob:run (steps 6-9)`, and Next Up
  carries its own step's.) Promoted
  from the 2026-10-17 runs-and-the-stop-card build, merging its local `card-names-the-run`. *Tagged in*
  `docs/presentation.md`.

- <a id="d99"></a>**D99 (one-loop): The run skill carries only what is the run's own and reads the build
  skill beside it for the per-step loop.** `skills/run/SKILL.md` holds resolving the run, its refusals,
  the ending that closes a range, and the reply to it, and reads `../build/SKILL.md` from its own base
  directory (the path a skill prints as it loads, which resolves under the marketplace cache and the
  `~/.claude/skills/plumbbob` link alike) for the loop a typed range walks, and the harvest skill the
  same way for the park classes and the fold rules, *because* two copies of the loop would drift apart,
  the build skill is the engine both verbs drive, and the read is measured rather than trusted: one live
  session in the build that settled this, and the eval tier's contract c11, hold the run to its range.
  Promoted from the 2026-10-17 runs-and-the-stop-card build, merging its local `one-loop`. *Tagged in*
  the `run` skill.

- <a id="d100"></a>**D100 (stop-card): A run that lands its range ends on the stop card, a decision turn
  in the range's shape, and a run whose range lands with nothing parked still ends on it.** The model
  writes the range's detail (its summary and highlights drawn from the steps' checkpoint bodies and the
  build-log's Log rather than from recall, the three judgment rows across the range, a proposed class
  for every open park, and the recommendation) and `plumbbob handoff --stop` renders the card: the Stop
  lead (the boundary's Stop part moved to the top, with the range's count, the stop's text, and the
  bracket at the item), the Summary and highlights of the whole range, the Readout measured across it
  ([**D101 (range-readout)**](#d101)), the Verdict, the Harvest part with every open park's handle,
  text, proposed class, and reason, Next Up with the next range's segment, Your Call, and the
  recommendation; it closes the run's turn in place of the last checkpoint's block, and the model relays
  it whole. Rob's pick at the plan prompt on 2026-10-17, over a stop the CLI renders with the parks
  listed and a pointer at harvest, *because* a landing range's stop is a review, and the block gave it
  nothing to read: every step before the last had landed without a pause, so a step that landed a hair
  off mid-range never reached the screen, and the parks piled up behind a count at the end of the note
  (checkride's polyglot build parked 64 over its run). A stop with no park open renders the card without
  its Harvest part, *because* the review is the stop's point, the plain block leaves it nothing to read,
  and the one reply the card then costs is the run the human was going to type anyway. The card renders
  once per stop under a stamp of its own ([**D87 (pause-once)**](#d87)), its reminder naming the stop
  still waiting, and `plumbbob handoff --stop --full` brings it back. It renders for a run's landing
  only: a range landed by `/plumbbob:build`, a typed range, `--auto`, or by hand keeps the boundary and
  its Stop part, and a bare range's stop is its own pause. Amends [**D85 (range-top-lands)**](#d85): a
  run's clean halt lands its top step first, then ends on the card. (Revised 2026-10-26 by [**D111
  (state-table)**](#d111) and [**D113 (short-card)**](#d113): the stop card opens on the range's Summary, its
  Stop lead a row of the state table at its foot and its highlights left in the detail file; and by [**D110
  (reply-after-the-card)**](#d110): a rewritten detail file keeps the reminder, and the card comes back only on
  `--stop --full`.) Promoted from the 2026-10-17
  runs-and-the-stop-card build, merging its locals `stop-card` and `empty-stop`. *Tagged in*
  `docs/presentation.md`.

- <a id="d101"></a>**D101 (range-readout): The stop card's readout is measured by the CLI across the
  range, and its Verdict folds the range worst-of.** From the steps' commits, the checkpoints ledger,
  `stats.json`, and the last check's summary, the CLI writes the `steps` row (each step the range landed
  with its checkpoint's sha, in build order), the `check` row with the count of landings, the `seam` row
  comparing each step's commit against that step's own seam with the strays named, the `diff` row summed
  over the commits, and the `spent` row from the first step's `startedAt` to the last's `landedAt` with
  the red runs summed; the model writes `done-when`, `decisions`, and `constraints` across the range
  into the range detail, under its own header rule; and the Verdict folds them all worst-of with the
  range's accrued stats, its advisories counted across the range, *because* the CLI measures whatever it
  can ([**D80 (cli-renders-model-relays)**](#d80)), a landed range's facts are already on record in its
  commits and its stats, and a row the model attested about a landed commit is one it could pad. Each
  step is held to its own seam rather than the range's union, *because* a step that wandered into
  another step's seam still wandered. No gate or turn clause rides the range's `spent` row, since a gate
  is one run's wall clock and a range has several, only the last on disk, and the ledger counts turns
  from the tick that entered a step. (Revised 2026-10-26 by [**D113 (short-card)**](#d113): the range's `diff`
  row lists the files its commits changed, each counted once.) (Revised 2026-11-13 by
  [**D153 (proof-replaces-done-when)**](#d153): the model's first row across the range is `proof`; and by
  [**D155 (reach-is-computed)**](#d155): a landed step with a stored reach is held to its seam and its reach
  together, so a file its reach lists is no stray on the range's `seam` row.) Promoted from the 2026-10-17
  runs-and-the-stop-card build, merging
  its local `range-readout`. *Tagged in* `docs/presentation.md`.

- <a id="d102"></a>**D102 (settle-in-one-reply): The stop card's proposals are settled in one reply,
  each park under a handle the card prints, and a run or a finish typed at the card records it first.**
  `looks good` confirms every proposal (the model folds a confirmed blocker into `intent.md` by the
  harvest skill's rules, then records through `plumbbob harvest`); a reply that changes one is
  direction, and the card re-renders with the proposal changed while nothing is recorded until
  `looks good`; a question is answered and closed on the reminder; and `/plumbbob:run` typed at the card
  confirms them all and runs the next range, *because* the human reads every proposal on the card, one
  reply per item is what made a stop's harvest a chore, and the classes stay the human's call, which is
  the harvest skill's contract. A park's handle is its place in `## Park list`, counting every line ever
  parked, written `park 6` on the card and in a reply and never a bare number, *because* a line is never
  deleted from the list, only flipped, so the number is stable for the life of the build and the record
  matches a proposal to its park without guessing, and the bare numbers are the highlights' (`expand 2`
  opens a section) where one reply can carry both. (Revised 2026-10-18 by
  [**D105 (park-handles)**](#d105) and [**D106 (leans-harvested)**](#d106): the handle is written `P6`, on
  a bullet line, in the detail file and the reply alike, and the proposals are leans the Your Call
  block says approval locks in.) A run typed at a waiting card records the stop first,
  and when `status --run` then reports the grant unlike the run, because the harvest added or moved a
  step in the range the run would walk, the run ends at the boundary, where the record's ending names
  the re-cut run, rather than walking a grant that no longer covers the range, *because* the hook minted
  the grant from the plan before the record ran, and halting before a step its own harvest added is the
  early halt [**D97 (run-refuses)**](#d97) says ranges exist to remove. The plan's last range names
  `/plumbbob:finish` on its card in the run's place, and the finish skill records a waiting stop card
  the way `looks good` would, through `plumbbob harvest`, before it writes the report, *because* every
  build whose plan declares ranges ends its last run on a stop card, finish is the move after it, and a
  review the finish skipped would never reach the Log or the report. (Revised 2026-10-26 by [**D110
  (reply-after-the-card)**](#d110): a reply that changes a lean rewrites its line and ends on the reminder, the
  change said in the model's words, and the card comes back only on `show the stop`.) Promoted from the
  2026-10-17
  runs-and-the-stop-card build, merging its locals `settle-in-one-reply`, `fold-then-run`, and
  `finish-at-a-stop`. *Tagged in* `docs/presentation.md`.

- <a id="d103"></a>**D103 (stop-latched): The stop's record is latched, and a `RUN` mark with an owing
  `RELAY` record holds a run to its card.** `plumbbob harvest` refuses in the turn the stop card
  printed, refuses a range's detail that no stop card showed, and refuses one whose range no longer
  reads as landed, while a harvest outside a stop needs no stamp, *because* a run's long turn that ends
  on proposals is where a model would carry straight on into recording its own, and the record is where
  plumbbob holds the line ([**D64 (approval-latch)**](#d64)). The turn hook marks a run in a `RUN`
  control file naming its range, written beside `GRANT` as it mints a grant that lands steps and cleared
  by the next typed prompt unless a step of that range waits at a pause, while a notice leaves it as it
  leaves the grant ([**D90 (notice-not-turn)**](#d90)), and the latch reads grants exactly as it did;
  the checkpoint that completes a marked range writes its `RELAY` record as owing the stop card, and the
  relay check holds a turn whose last ending still owes it, once ([**D89 (block-once)**](#d89)), with
  `plumbbob handoff --stop` as the retry, *because* only the run skill's prose asked for the card's
  second beat, a boundary relayed whole passed the check, nothing in the CLI could tell a run's grant
  from a typed list's (both mint `steps 6-9`), and a new clean-halt shape has gone wrong under the eval
  tier before, in 2 of 4 runs ([**D85 (range-top-lands)**](#d85)). The mark outlives a prompt at a pause
  inside its range so that a halt approved with `looks good` still owes the card. (Revised 2026-10-19:
  `plumbbob build` refuses to enter a step while a stop card waits for its reply, a STOP stamp whose
  range the detail file's header names and the plan still reads as landed, and the plain dashboard marks
  that range `← stop card waiting` and names the card as its next move ahead of a run or a request,
  *because* only `status --run` showed the wait, and a `/plumbbob:build` typed at the card entered the
  step and its pause wrote over the range's review. The landed condition is what keeps a re-cut from
  wedging the build, the rule [**D92 (build-ranges)**](#d92) set for a step found at a stop keeps builds
  from needing it, and the card, the dashboard, and the refusal read the move after the stop through one
  call.) (Revised 2026-10-26 by [**D110 (reply-after-the-card)**](#d110): the record refuses a range no card
  showed, and the turn the card printed in, and compares no digest of the detail file, since a reply may rewrite
  a lean without printing the card again.) Promoted from the
  2026-10-17 runs-and-the-stop-card build, merging its locals `stop-latched` and `stop-card-held`.
  *Tagged in* `docs/presentation.md`.

- <a id="d104"></a>**D104 (harvest-records): `plumbbob harvest` records a harvest from the detail file,
  and recording a stop commits nothing.** The verb reads the detail file's `## Harvest` proposals, flips
  each settled park in `build-log.md`, appends the dated Harvest lines, and, when the detail is a
  range's, writes the range's review beneath a dated Log line, then clears the file and the stop's
  stamp; it refuses a proposal naming a park the list lacks or a class other than blocker, tangent, or
  pivot, and leaves a park no proposal names open; the `/plumbbob:harvest` skill records through it too,
  proposing every class at once so one reply settles a boundary harvest; and `checkpoint` never records
  a range's detail beneath a step's Log line, *because* everywhere else in plumbbob a skill decides and
  the CLI records, and a range's review is the record a PR reviewer reads, kept the way `checkpoint`
  keeps a step's pause beneath its Log line. The record commits nothing, and the review and the flipped
  parks ride the next step's checkpoint, or the finish, as a harvest's edits always have, *because* a
  stop commit would need a fourth kind of ledger line that `recover`, `revert`, `status`'s out-of-band
  count, and the finish report would each have to learn, while the Log already carries the review into
  the PR. Its ending is the orientation tier's with no Verdict:
  `**Stop**: Range 3 of 5 recorded (1 blocker, 2 tangents)` at a stop,
  `**Harvested**: 2 parked ideas (2 tangents)` outside one, and Next Up with its note naming the next
  run. (Revised 2026-10-18 by [**D106 (leans-harvested)**](#d106): the ending outside a stop reads
  `**Recorded**: 2 parked ideas (2 tangents)`, and a refusal names a park by its handle, `P9 is not in
  the list`.) Promoted from the 2026-10-17 runs-and-the-stop-card build, merging its locals `harvest-records`
  and `stop-record`. *Tagged in* `docs/presentation.md`.

- <a id="d105"></a>**D105 (park-handles): The stop card names each open park by a handle of its own, `P6` for
  the sixth line ever parked, on a bullet line, and the detail file and the reply name it the same
  way.** The handle is the park's place under `## Park list`, counting every line ever parked, harvested
  ones included: `P6` on the card, `- P6 → tangent: <the reason>` in the detail file's `## Harvest`
  section, and `make P6 a blocker` in a reply, and each park rides a bullet line, not a numbered one,
  *because* a markdown list renumbers its items (open parks 6 and 8 would read 6 and 7, and the number
  the human read would not be the one the record matched), the bare numbers belong to the highlights
  (`expand 2` opens a section), and one name on the card, in the reply, and in the wire leaves nothing
  to map between them. A line is never deleted from the list, only flipped, so the handle holds for
  the life of the build. Rob's call at range 4's stop (2026-10-18), reading a stop card in a throwaway
  repo, over the `park 6` phrase the spec first carried and a plain numbered list; letters had been
  dropped earlier for needing a second mapping and running out. Revises
  [**D102 (settle-in-one-reply)**](#d102)'s `park 6`. (Revised 2026-10-26 by [**D112 (lean-table)**](#d112):
  each park rides a row of the lean table, its handle in the first cell, where it rode a bullet line.) Promoted
  from the 2026-10-17 runs-and-the-stop-card
  build, merging its local `park-handles`. *Tagged in* `docs/presentation.md`.

- <a id="d106"></a>**D106 (leans-harvested): The stop card's part is labeled `Harvested`, each proposal
  reads `→ lean: <class>, <reason>`, the Your Call block says approval locks in each lean while a park
  is open, and `plumbbob harvest`'s ending outside a stop reads `**Recorded**:`.** Each item behind its
  handle carries `→ lean: tangent, <the reason>`, *because* the class is the model's suggestion and has
  to read as one, and `lean` is the plan's own word for a proposed answer (an open question's `*lean:*`),
  so `suggested:` beside it would be a second term for the same thing; the part is labeled `Harvested`,
  *because* it lists what the run harvested for the human to judge; one line beneath the Your Call label
  says that approving locks in each lean and that changing one means saying so first, with an example
  naming a handle on the card (`make P6 a blocker`: the first open park, recast as the class its lean is
  not), and the direction row drops its own example, *because* the reply is a decision on every lean at
  once and the human has to know that before typing `looks good`; and the record's ending outside a
  stop reads `**Recorded**: 2 parked ideas (2 tangents)` where it read `**Harvested**:`, *because* one
  label over a part that proposes and an ending that records would mean two things. A stop with no
  park open renders no lean line, since nothing is there to lock in. Rob's call at range 4's stop
  (2026-10-18). Revises [**D104 (harvest-records)**](#d104)'s ending. (Revised 2026-10-26 by [**D112
  (lean-table)**](#d112): the lean is the table's last cell, `tangent: <reason>`, beside the park's why, where
  it read `→ lean: tangent, <reason>`.) Promoted from the 2026-10-17
  runs-and-the-stop-card build, merging its locals `leans-harvested` and `leans-lock-in`. *Tagged in*
  `docs/presentation.md`.

- <a id="d107"></a>**D107 (short-linked-paths): Every `details:` bracket shows the file's name and line as
  a link whose target opens the file.** The bracket reads
  `details: [intent.md:41](.plumbbob/builds/x/intent.md#L41)`: the text is the file's name and line, the
  target the path from the repo root with the line as a `#L` fragment, on the Summary lead (the detail
  file, with no line), Next Up, the Stop part and the stop card's lead, and a transition's lead alike,
  *because* the full sidecar path was noise on every card while the short name still says which file, a
  relative target keeps a machine's path out of any card that gets pasted and resolves on GitHub with
  the line highlighted, and one form at every site is one form to learn. Rob's call at step 15's pause
  of the runs-and-the-stop-card build (2026-10-18), over the code-spanned `path:line`, a link to the
  relative path with no line, and an absolute `file://` URL; the click test the plan asked for, in
  Claude Code's terminal and in Zed, was not run at that pause, and `docs/presentation.md` says so
  beside the form, leaving what each host opens to the first card the code renders. Revises [**D81
  (detail-file)**](#d81)'s code-spanned `path:line`. (Revised 2026-10-26 by [**D113 (short-card)**](#d113): the
  Summary lead carries no bracket; the card links the detail file once, from `[more details](…)` at its foot.)
  Promoted
  from the 2026-10-17 runs-and-the-stop-card build, merging its local `short-linked-paths`. *Tagged in*
  `docs/presentation.md`.

- <a id="d108"></a>**D108 (order-label): The note beneath Next Up writes the build order as a labeled
  field, `order: 7, 8, 5`.** The segment reads `· order: 7, 8, 5, 10, 6 (and 2 more)` where it read
  `· build order 7, 8, 5, 10, 6 (and 2 more)`, *because* the note's other segments read as labeled
  fields (`range 3 of 5:` names its range, `parked 2 of 7 open` its count) and a label is how the eye
  finds one in a line of three. Rob's call at range 4's stop (2026-10-18). Revises the phrase
  [**D86 (build-order)**](#d86) gave the line. (Revised 2026-10-26 by [**D111 (state-table)**](#d111): the label
  is the state table's, its Order row, and the row's fact is the sequence alone.) Promoted from the 2026-10-17
  runs-and-the-stop-card build,
  merging its local `order-label`. *Tagged in* `docs/presentation.md`.

- <a id="d109"></a>**D109 (ranges-follow-the-order): `plumbbob order` re-cuts the build ranges to follow the
  order it writes, wherever the order settles which range a step is in.** A step no range names joins the
  range whose steps sit on both sides of it, else the range it builds ahead of, else the one it builds
  after; a step the order moves out of its range is placed the same way; and where the order tangles two
  ranges, the re-cut moves the fewest steps between them. A landed range takes no step, since its call was
  made ([**D92 (build-ranges)**](#d92)); a bare range keeps its one step and takes no other, since it builds
  that step to its pause; and every range keeps its longest stretch, so a re-cut moves steps and never the
  bulk of a range. Where two re-cuts would move as few steps, a step sits where no range may take it, an
  item does not parse, an open range names a step the plan lacks, or two open ranges name one undone step,
  the order settles nothing, and those ranges stay as written and flagged. The verb rewrites only the
  command of each item it re-cuts, its steps in build order (`10,4-6`, and `9-9` for a range left landing
  one step), and its ending names each one, `**Build ranges**: range 2 of 3 re-cut (steps 10,4-6)`, with
  any range still flagged beneath as an advisory and `/plumbbob:refine ranges` as the move. Rob's call
  on 2026-10-22, *because* a blocker a harvest found at a stop, appended as step 10 and ordered next,
  left the ranges as they were and `/plumbbob:run` refusing on `no range names step 10`, while filing the
  step by hand under the last range, where its number suggests, left range 3 flagged and the run refusing
  just the same, both reproduced in a throwaway repo that day; the order is already the plan's statement
  of what builds when, and a range's command was a second copy of it, kept by hand. The plan still places
  every stop: a re-cut moves which steps fall between the stops and never adds, drops, or renumbers one.
  Revises [**D93 (range-on-the-card)**](#d93), whose drift the CLI now re-cuts wherever the order settles
  it. *Tagged in* `orient.ts`, `order.ts`, the `order`, `step`, `refine`, and `harvest` skills,
  `docs/presentation.md`, `docs/runs.md`, and `docs/cli-reference.md`.

- <a id="d110"></a>**D110 (reply-after-the-card): A card shows once, when the work reaches it; every later turn at
  the same pause, stop, or boundary is the model's own reply, closed by the one line that points back at it, and the
  card comes back only on request.** A question, a discussion, and a change the human asked for are all replies: the
  model answers or makes the change in its own words, writes the detail file again when a change moves what the card
  said, so the record matches what lands, and ends on the line `plumbbob handoff` prints
  (`**Next Up**: Back to Step 2 of 3 - <title>`, and its stop's and its boundary's forms). The card returns on
  `--full`, which `show the pause` and `show the stop` ask for, and the next card is the next point where work is
  done: the checkpoint's ending after `looks good`, the record's at a stop. *because* follow-up turns kept answering
  with the card again, Rob's feedback lost beneath it (2026-10-26), and every cause was mechanical. The stamp hashed
  what the card showed, so checkride's per-turn gate, which skips the test slot, rewrote the check row the stamp
  hashed after nearly every turn and the next `handoff` printed the whole card; an edit anywhere in the tree, or a
  rewritten detail file, did the same; the skills sent a reply that changed the work to the card; the turn hook's
  park line fired at a pause and filed feedback as a tangent; and the record's latch refused a stop whose detail a
  reply had rewritten. So PAUSE and STOP record that a card showed, never what it said: PAUSE holds the step whose
  pause showed (`2`) or the step whose boundary did (`landed 2`), STOP the range and the turn its card printed in,
  and the record compares no digest, since a lean changed in a reply is the human's own change. The turn hook reads
  the stamps, so at a pause or a stop whose card has shown it says the message is the reply, mid-step it keeps the
  park line, and it finds the session as the Stop check does, from the payload's `cwd` and else its own. Rob chose
  the reply closed by the pointer over a reply with nothing after it and over the card again once a change lands.
  Revises [**D87 (pause-once)**](#d87), whose card came back when the pause changed, [**D89 (block-once)**](#d89),
  whose reminder retry could escalate to the whole card, [**D102 (settle-in-one-reply)**](#d102), whose direction
  printed the stop card again, and [**D103 (stop-latched)**](#d103), whose record compared the detail file's
  digest.
  (Revised 2026-10-27: a message asking to see the card, the `show the pause` the card teaches, gets a nudge of
  its own, to run `--full` and paste what it prints exactly as it printed, as the whole turn, *because* the
  2026-10-27 eval found fresh sessions running `--full` on that request and retyping the card behind a line of
  their own in three runs of five, each held by the relay check.) (Revised 2026-10-31 by
  [**D121 (reply-after-the-tools)**](#d121): the reply comes after the turn's last tool call, with
  `plumbbob handoff` run first and its line kept, so a client that folds text written before a tool call still
  shows the reply; the pointer still closes it.)
  (Revised 2026-11-14 by [**D162 (plan-edit-shown)**](#d162): a pause card that has shown comes back whole,
  unasked, when `intent.md` was edited after it showed, since that edit is the human's call.) *Tagged in* `handoff.ts`, `turn.ts`, `harvest.ts`,
  `sidecar.ts`, the `build`, `verify`, `run`, and `step` skills, and `docs/presentation.md`.

- <a id="d111"></a>**D111 (state-table): The state a card or an orientation ending closes on rides one two-column
  table, headed by the Verdict wherever one was measured.** The rows, in order and each only when it says
  something: the Verdict, Now (the step in flight), Stop (the range that landed, or the one a stop card reviews),
  Next Up with its model and its `details:` link, Range (the run the next `/plumbbob:run` walks), Order (only
  while `## Build order` re-sequences the plan, the rule [**D86 (build-order)**](#d86) set), Parked
  (`2 of 7 open`), and Questions (the open questions the plan still carries). The first row present is the header,
  its label bold, so the Verdict heads the table on the pause, the stop card, and the boundary, and Next Up heads it
  on the plan pause, a stop's record, finish, and a fresh session. On a card the table sits at the foot, above the
  recommendation, so the last screenful holds whether it is plumb, where the build stands, and what the model
  suggests. A driver turn and a reminder keep the one labeled Next Up line, and the dashboard keeps its fence.
  *because* the labeled lines read as more prose, and the note beneath Next Up packed three facts into one indented
  line; Rob asked for the ending's state in a table that stands apart from the prose (2026-10-26), and picked the
  foot with the Verdict as the header over a Verdict line above a table with a blank header and over the table at the card's
  head. The relay check reads each row as a part labeled by its first cell and compares the Verdict as the header's
  fact, and the eval's anatomy reader reads the rows the same way. Revises [**D83 (card-teaches-itself)**](#d83),
  whose every part outside the fence was a labeled line, [**D88 (current-step-shown)**](#d88), whose Now line opened
  the card, and [**D84 (one-liner-register)**](#d84), whose every ending closed on its Next Up line; folds the note
  of [**D86 (build-order)**](#d86), the range segment of [**D93 (range-on-the-card)**](#d93) and
  [**D98 (card-names-the-run)**](#d98), and the label of [**D108 (order-label)**](#d108) into rows. (Revised
  2026-10-30 by [**D115 (card-weights)**](#d115): each step and range names its own model beside its number, and
  no row counts against the plan's total.) (Revised 2026-10-31 by [**D122 (next-range-under-next-up)**](#d122):
  the Range row became Next Up's second line, a row with a blank label.) *Tagged in* `notice.ts`, `handoff.ts`, `checkpoint.ts`, `harvest.ts`, `finish.ts`,
  `relay.ts`, `test/evals/helpers/anatomy.ts`, and `docs/presentation.md`.

- <a id="d112"></a>**D112 (lean-table): Parks presented with leans render as a four-column table: the park's handle
  and a short title, its text, why it matters, and the lean.** The handle and the text are the CLI's, read from the
  park list, so the card can never misquote a park; the title, the why, and the lean are the model's, written in the
  detail file's `## Harvest` section as two field lines indented beneath the proposal (`- title: <2 to 5 words>`,
  `- why: <one clause>`), and a detail written without them still parses. A gap reads as one: `P6` alone with no
  title, `not given` with no why, `no lean proposed` with no proposal. The stop card carries the table, and so do
  the stop's record in the Log and `plumbbob handoff --harvest`, which renders a boundary harvest's leans where the
  harvest skill used to compose its own list; the finish report takes the same columns, with the settled class in
  place of the lean. *because* a bullet per park ran the handle, the text, and the lean into one line, and nothing
  said why a park mattered, the column a reply to the card turns on; Rob asked for every lean in that shape
  (2026-10-26), and chose the CLI's handle with a title the model writes, beside the park's own text, over the
  handle alone and over a description the model condenses. Revises [**D105 (park-handles)**](#d105), whose parks
  rode bullet lines, and [**D106 (leans-harvested)**](#d106), whose lean read `→ lean: <class>, <reason>`.
  *Tagged in* `handoff.ts`, `harvest.ts`, the `run`, `harvest`, and `finish` skills, and `docs/presentation.md`.

- <a id="d113"></a>**D113 (short-card): The card keeps what is read to decide, and points at the detail file once,
  from its foot.** It keeps the Summary lead, the Readout with the changed files listed beneath its `diff` row, the
  inline diff, the moves, the state table, and the recommendation, and closes on one `[more details](…)` link to
  the detail file. The numbered highlights leave the card for the detail file, where `expand 2` still opens `## 2`
  and the build-log record still lists them, and the Summary lead loses its `(details: …)` bracket. The `diff` row
  lists each changed file on a continuation line (`- src/login.ts +40 -3`), in git's path order, seven named and
  `and 5 more` past eight, a path never shortened. *because* Rob reads the Verdict, the Summary, the recommendation,
  the changed files, and the diff, and reads past the highlights (2026-10-26); a list read past is a list in the
  way, and the changed files were the one fact the readout counted without naming. Revises
  [**D81 (detail-file)**](#d81), whose highlights rode the card behind a bracket on the Summary lead,
  [**D82 (readout-ladder)**](#d82), whose `diff` row counted and named nothing, and
  [**D107 (short-linked-paths)**](#d107), whose Summary lead carried a bracket. *Tagged in* `handoff.ts`,
  `orient.ts`, the `build`, `verify`, and `run` skills, and `docs/presentation.md`.

- <a id="d114"></a>**D114 (command-fences): A shell command in the recommendation rides a fenced `sh` block of its
  own.** The sentence that names it ends on a colon, and the block holds one command to a line; a slash command or
  a path stays in backticks in the sentence. handoff unwraps the recommendation's paragraphs as before, but keeps a
  fence line for line, sets it between blank lines when the model wrote it straight under the sentence, and closes
  one left open so the `more details` link beneath it still renders. *because* a recommendation that named four
  commands inline read as one paragraph of code and prose, and none of the commands could be copied out whole (Rob,
  2026-10-27). Revises the presentation spec's zero-code-blocks rule, which allowed only the readout fence and the
  inline diff. *Tagged in* `orient.ts`, the eval anatomy reader, the `build`, `verify`, `plan`, and `run` skills,
  and `docs/presentation.md`.

- <a id="d115"></a>**D115 (card-weights): A card names each step and range by its number in bold and the model its
  plan line names for it, with no count; and the Parked row names the move that settles the parks.** Now and Next
  Up read `**Step 2** on Sonnet - <title>`, as do the `Back to` pointers, and the Range row names the range a run
  would walk on its own model, `**3** on Opus: /plumbbob:run (steps 6-9)`; Next Up carries its step's model, never
  the range's ([**D98 (card-names-the-run)**](#d98)). A step or range with no `- model:` line, or one still holding
  the template's `<...>` fill-in, is its number alone, and so is a range the card names but offers no run for
  (`**3** lands with step 9`). The Stop row reads `**Range 2** landed`, the stop's pointer `Back to **Range 2**'s
  stop`, and the stop card's run move `run range 3 on Opus to its stop`. The Parked row and the Harvested lead keep
  their total with the open count bold (`**2** of 7 open`), and while a park is open the Parked row ends on
  `/plumbbob:harvest`, or on `/plumbbob:harvest once this step lands` while a step is in flight, since a harvest
  runs only between steps. *because* two counts side by side (`Step 2 of 3`, then `Step 3 of 3`) read as one blur
  and said nothing the human decides on; the model rode at the end of the Next Up cell, where a long title wrapped
  it out of sight and it read as gone, and a Model row beneath Next Up left it unclear whether the model was for
  the step in flight, the next step, or the range, which it was while a run was suggested; and a park count with
  no move beside it taught nothing to a human who had not read the docs (Rob, 2026-10-30, who chose the model
  beside each step and range over a row of its own). Revises [**D111 (state-table)**](#d111), whose Next Up row
  carried the model in its bracket, and [**D86 (build-order)**](#d86)'s park count. (Extended 2026-10-31 by
  [**D120 (deferred-questions)**](#d120): the Questions row bolds the count that waits on the human the same way,
  `**1** to answer · 2 deferred`.) (Revised 2026-10-31 by [**D122 (next-range-under-next-up)**](#d122): the range
  opens on its name beneath Next Up, `**Range 3** on Opus`, and at the pause on a range's last step names the next
  range and when its run opens, `once step 9 lands`, where it read `**3** lands with step 9`.) *Tagged in*
  `handoff.ts`, `harvest.ts`, `orient.ts`, the eval anatomy reader, and `docs/presentation.md`.

- <a id="d116"></a>**D116 (links-re-rooted): The record re-aims the detail file's relative links at the build
  folder.** When `checkpoint` (a step's record, and the plan's) or `plumbbob harvest` (a stop's) copies
  `.plumbbob/detail.md` into `builds/<slug>/build-log.md`, every relative link in prose is resolved from
  `.plumbbob/` and written again from the build folder, its fragment kept, so `builds/<slug>/intent.md#d5` lands as
  `intent.md#d5`. A URL, a `mailto:`, a root-relative path, a bare `#anchor`, and a link inside a fence or a code
  span stay as written, and under `--local`, where both files sit in `.plumbbob/`, nothing moves. *because* the
  same text is read from two folders: a link written right for the detail file broke once copied a folder deeper,
  the gate's `links` slot went red on the log, and the next checkpoint refused until the log was hand-edited
  (GitHub issue #7, seen on 0.12.1); a link written for the log would have been broken in the file while the pause
  stood open, and only the copy step knows both folders. The build skill also says to write a link from
  `.plumbbob/`, and that a decision cited by its slug in plain text needs none. *Tagged in* `links.ts`,
  `handoff.ts`, `checkpoint.ts`, the `build` skill, and `docs/presentation.md`.

- <a id="d117"></a>**D117 (publish-on-the-card): Until the plan commit lands, the plan card says what approving
  publishes, and offers the way out as a move.** The `looks good` row reads `I mark the plan decided and commit it, so
  .plumbbob/builds/<slug>/ rides this branch into the PR`, or `commit it record-only (git ignores .plumbbob/ here, so
  the commit message carries the plan)` where git ignores the folder, through the same `git check-ignore` probe
  `checkpoint --plan` stages by; a tracked folder adds a `keep it local` row, and a plan already committed says
  neither. `plumbbob start --local` typed on an open session whose plan has not landed is that move: it writes the
  blanket `.plumbbob/` exclude a `--local` start writes, so the plan and finish commits land record-only, and refuses
  once the plan has landed. The plan skill says the turn ends on the card, the sentence the build skill already
  had. *because* the note lived under the plan skill's commit step and a model said it at the pause, after the
  card; the relay check held the turn and the card printed a second time (GitHub issue #10, 2026-10-28). Moves are
  relayed, never composed, so the card carries the note once, where the decision is made. The skill's way out,
  "restart with `plumbbob start --local`", had never worked on an open session, which `start` refused. *Tagged in*
  `handoff.ts`, `start.ts`, `sidecar.ts`, the `plan` skill, and `docs/presentation.md`.

- <a id="d118"></a>**D118 (questions-table): Open questions reach the chat as one table, a row per question: the
  handle and slug linked to the opener, the question, why it matters, and the lean.** The plan card prints it above
  its moves while the plan carries an open question, with a `yes to all leans` move (or `yes to all leans except Q3:
  <their answer>`) that resolves each on its opener line, and drops the Questions row the table already says;
  `plumbbob status --questions` prints the table alone, which the refine and status skills relay where they used to
  list the questions in prose. The CLI reads the rows by the rules the count reads by
  ([**D76 (resolved-on-opener)**](#d76), [**D77 (placeholder-uncounted)**](#d77)), takes why it matters from the
  `*plain:*` sub-line and the lean from the `*lean:*` one, and clips each cell to its line's first sentence, so the
  skills and the template ask for a first sentence that stands alone; a gap reads as one, `not given` and `no lean
  proposed`, as the lean table's do ([**D112 (lean-table)**](#d112)). The expanded entry in `intent.md` stays what
  a cold reader needs. *because* six questions in their three-line form came to two dozen lines of reading, while
  the same six as one table were settled in one reply, `yes to all leans` (a volley planning session, 2026-10-16;
  GitHub issue #8). Rob chose three columns with why it matters as its own, the column he reads before the
  question, and the question linked to its entry rather than a fourth column for the slug (2026-10-30). The cells
  are the CLI's, clipped from the file, so the table is relayed, never composed. (Revised 2026-10-31 by
  [**D120 (deferred-questions)**](#d120): the table lists only the questions that wait on the human, under the
  lead `**Open questions**: **2** to answer · 1 deferred`, and a deferred question rides a `**Deferred**:` line
  beneath it, out of reach of `yes to all leans`.) *Tagged in* `orient.ts`, `handoff.ts`, `status.ts`, the
  `plan`, `refine`, and `status` skills, `templates/intent.md`, the eval anatomy reader, and
  `docs/presentation.md`.

- <a id="d119"></a>**D119 (short-stop-after-a-halt): A stop card that follows a landing which answered its own
  pause card prints short.** When the step that completed a range halted at its pause and `looks good` landed it,
  `checkpoint` writes `landed <n> answered` to `PAUSE`, read before it overwrites the stamp, and
  `plumbbob handoff --stop` then prints the Harvested part, Your Call, the state table with its Stop row, and the
  `more details` link, with no Summary, Readout, or recommendation; `--stop --full` (`show the stop`) prints the
  card whole, and the detail file is written whole either way, since the stop's record reads it. A run that lands
  its last step without a pause, a halt at an earlier step of the range, and any other landing print the card
  whole. *because* the human who approved the halt read that step's Summary, Readout, and recommendation a minute
  before, and the full card that followed repeated most of it, its stop the same question the pause had just
  asked ("why did you print the entire handoff card again?", GitHub issue #11, 2026-10-28). The mark rides the
  `PAUSE` stamp, which every host writes and which names one build, not the relay record, which only the hook
  writes and which is session-wide, so a range landed by hand after its last pause prints short the same way: the
  rule is that the human just read a card for the step, not that a run is in progress. In the turn a stop card
  printed in, before the human has read it, a second `handoff --stop` prints it again in the same form rather
  than the reminder, and the relay check's retry runs that `--stop`, so a turn that dropped the short card
  gets the short card back and not the whole one (a card shown whole on request still reprints with
  `--stop --full`). Revises [**D100 (stop-card)**](#d100)'s one shape, extends the `PAUSE` stamp of
  [**D110 (reply-after-the-card)**](#d110), and narrows its reminder to a later turn. *Tagged in* `sidecar.ts`, `checkpoint.ts`, `handoff.ts`, the `run`
  skill, the eval anatomy reader, and `docs/presentation.md`.

- <a id="d120"></a>**D120 (deferred-questions): A question the human leaves to the work is marked deferred on its
  opener line, stays open, and every count says it apart from the questions that wait on the human.** Keeping the
  question and swapping *resolve by:* for `*deferred:* <date>, until <what settles it>` on the opener, the line
  *resolved:* lands on ([**D76 (resolved-on-opener)**](#d76)), defers it. It still counts as open, since nothing
  has been decided, and a later *resolved:* closes it as before. The Questions row reads
  `**1** to answer · 2 deferred`, the count that waits on the human bold, as [**D115 (card-weights)**](#d115)
  bolds what the human acts on, and either half alone when the other is zero; the dashboard reads
  `open questions 1 to answer, 2 deferred`.
  The plan card's table lists only the questions to answer, so `yes to all leans` settles only those, and the
  deferred ones ride one `**Deferred**:` line beneath it, each linked to its opener with what settles it;
  `plumbbob status --questions` prints the same, and with every open question deferred the line stands alone and
  the card offers no leans to take. A `defer Q3 until <what settles it>` move writes the marker. The marker is the
  literal italic `*deferred:*`, never the bare word, since a question can say "deferred" in its own text and a
  park is a deferred tangent; a "resolved" inside the until-clause does not close the question either. Bringing a
  deferred question back on its own when the step it waits on lands is not in this pass: it needs the marker to
  name a step in a form the CLI reads. *because* a bare count said how many questions were open and not who acts
  on them: a human who had chosen to wait and see on two of three still read `3 open` as three calls owed, and
  had to open the file to learn which were safe to leave (Rob, 2026-10-31). A new *resolve by:* value such as
  `observe` would have said how a question closes, not that the human chose to wait, nor until what. Extends
  [**D76 (resolved-on-opener)**](#d76) and [**D115 (card-weights)**](#d115), and revises
  [**D118 (questions-table)**](#d118)'s lead and the reach of its move. (Revised 2026-10-31 by
  [**D123 (defer-records)**](#d123): `plumbbob defer` writes the marker, from any move that sets a question aside.)
  *Tagged in* `orient.ts`, `handoff.ts`,
  `status.ts`, the `plan`, `refine`, and `status` skills, `templates/intent.md`, the eval anatomy reader, and
  `docs/presentation.md`.

- <a id="d121"></a>**D121 (reply-after-the-tools): At a card already shown, every tool call comes before the reply
  and none after it: the model runs `plumbbob handoff` last among its tool calls, keeps the one line it prints,
  then writes its reply and ends the turn on that line.** The rule holds at a pause, at a stop, and at a park
  beside a question, where `plumbbob park` runs first and the answer stands above its block. The line still
  closes the turn, typed as the CLI printed it, so the CLI still picks its form
  ([**D80 (cli-renders-model-relays)**](#d80)) and the relay check still reads the ending whole. The turn hook's
  pause, stop, and park nudges say the order, as do the `build`, `verify`, `run`, and `park` skills. The relay
  check holds the one shape it can see, once ([**D89 (block-once)**](#d89)): a final message that is a reminder
  alone, no words above its label, while the turn's earlier messages carried words (the printed line itself
  aside, since the transcript can already hold the final message), is a reply written above a tool call. Its
  reason asks for the reply again and ends on the line to type, naming no command, since a retry that ran one
  would bury the reply the same way. A transcript the check cannot read, and a turn with no earlier words, hold
  nothing; a boundary's pointer and a park's block are driver endings the check never reads, and keep the order
  in prose alone. The eval's reminder anatomy gains an info probe, `the reply follows the last tool call`, read
  from the order of a turn's text and tool-call parts, and the receipt counts these holds apart from the holds on
  an ending already whole. *because* Zed, through the Claude agent ACP bridge, folds text written before a tool
  call once the call follows it, so a reply written first and closed by a `handoff` run after it reached the
  human as the Next Up line alone, three turns running at one pause, each costing an "I'm missing your last
  response" (GitHub issue #12, 2026-10-31). The text after the turn's last tool call is the one place every
  client shows, and the order is the model's to choose where the fold is not. The issue's other way out, the
  hook injecting the line for the model to type with no command at all, was not taken: the relay record would
  need a second writer, and the line is the CLI's to render once the turn's work has moved the plan. Rob asked
  that the human receive what they need to decide the next move (2026-10-31), and the reply is that. Revises
  [**D110 (reply-after-the-card)**](#d110), whose reply ran the command after its words, and extends
  [**D89 (block-once)**](#d89) with a second reason that is not a relay miss. *Tagged in* `turn.ts`, `relay.ts`,
  the `build`, `verify`, `run`, and `park` skills, the eval anatomy reader, and `docs/presentation.md`.

- <a id="d122"></a>**D122 (next-range-under-next-up): The next range rides Next Up's second line, a table row with a
  blank label, and it is the next range at every site.** The line reads
  `|  | **Range 3** on Opus: /plumbbob:run (steps 6-9) |`, its fact opening on the range's name now that no label says
  `Range`; a flagged range reads `**Range 3** needs a re-cut (<words>)`, and a step no range names keeps its words.
  Everywhere but one pause the line names what the Range row named: the run the next `/plumbbob:run` walks, its
  bracket the grant the hook would mint. At the pause on a range's last step, or a bare range's, a run lands only that
  step and ends on its range's stop, so the line names the range holding Next Up's step, read from the plan with the
  paused step ticked, and when its run opens: `**Range 4** on Fable: /plumbbob:run once step 9 lands`, where it read
  `**3** lands with step 9`. With no step after it, the line drops out. The eval's anatomy reader reads a row with a
  blank label as the row above it carried on, so the line adds no part. *because* the Range row's label said which
  range and never when: at a boundary it named the range to come, and at the last step's pause the range finishing, so
  a human reading it beneath Now and Next Up could not tell the range the build was in from the next one (Rob,
  2026-10-31, who asked for Next Up to name the next step and the next range together, and picked the next range and
  its `once` clause at the last step's pause over no line there and over the finishing range's words). Revises [**D111
  (state-table)**](#d111)'s Range row and [**D115 (card-weights)**](#d115)'s form for a range the card names but
  offers no run for. *Tagged in* `handoff.ts`, the eval anatomy reader, `docs/presentation.md`, and
  `docs/cli-reference.md`.

- <a id="d123"></a>**D123 (defer-records): `plumbbob defer Q3 "<what settles it>"` writes the deferral, and a park or
  a tangent that names a question still to answer says so.** The verb swaps the opener's *resolve by:* (or an earlier
  deferral) for `*deferred:* <date>, until <what settles it>`, the marker [**D120 (deferred-questions)**](#d120)
  counts by, and refuses a handle the open questions lack or a question already resolved. Deferring stays the human's
  call; the skill decides and the CLI records, as [**D104 (harvest-records)**](#d104) has it for a harvest. Every move
  that sets a question aside writes it: the plan card's and refine's `defer Q3 until …`, a question the human hands
  over mid-step to wait on other work (deferred in place of a park), a tangent confirmed at a harvest or a stop that
  sets one aside, and a question kept open on purpose as the running log of something the build tunes. `plumbbob park`
  and `plumbbob harvest` read the text they record for a handle (`Q3`) still to answer, a tangent's reason included,
  and add an advisory beneath the lead, `Q3 (latency-budget) still counts as a question to answer ⚠`, with the
  command beneath it. A blocker that names a question gets none, since folding it settles the question. *because*
  the marker was a hand edit taught at the plan card alone, so a question parked or harvested as a tangent to wait on
  other work kept its *resolve by:*, and the card went on reading `**2** to answer` though the human had already
  answered by setting both aside; "to answer" has to mean the human has not yet replied (Rob, 2026-10-31, on a
  build whose two such questions had been kept open as logs since before the marker existed). The parser stays literal:
  nothing guesses a deferral from a *resolve by:* clause's wording. Revises [**D120 (deferred-questions)**](#d120)'s
  move, which now runs the verb. *Tagged in* `defer.ts`, `park.ts`, `harvest.ts`, `orient.ts`, the `plan`, `refine`,
  `build`, `run`, `harvest`, and `park` skills, `templates/intent.md`, and `docs/cli-reference.md`.

- <a id="d124"></a>**D124 (brief-questions): The questions table cuts a question to twelve words, and a message that
  asks for the open questions gets the table.** The question cell is cut after its first sentence again, at twelve
  words, with an ellipsis where the cut falls; a code span counts as one word and is never cut through, and the
  question is itself the link to its entry, with its handle in bold before it
  (`**Q4**: [Is twelve words the right cut?](…/intent.md#L61)`) and any link inside it reduced to its label. The why
  and the lean keep their first sentence uncut, since the lean is what `yes to all leans` approves. The turn hook
  reads a message that names the open questions (`what are the open questions?`, `list the questions`) and adds a
  nudge to run `plumbbob status --questions` and paste its table whole, after the beat's own nudge at a pause or a
  stop, and alone at the boundary. *because* the table is a review, not the entry: a first sentence written for a cold
  reader can run long enough to wrap into a tall column beside a why and a lean of a line each, and every skill that
  tables the questions is the human's to invoke, so a plain ask in chat reached no rule that named the table (Rob,
  2026-11-01: "whenever open questions are listed, or requested by the user, they should be printed like the parked
  items"). The skills and the template ask for an opener about as long as the why and the lean, so the cut is a
  backstop. Revises [**D118 (questions-table)**](#d118)'s first-sentence cell and its linked handle, whose slug the
  question now stands in for (Rob, the same day: "include that in the name, outside the link"). The deferred questions
  leave their `**Deferred**:` line for a table of their own beneath, `| Deferred | Why it matters | Until |`, in the
  same shape with what will settle each in place of the lean, under the lead `**Deferred**: 2 left to the work` (Rob,
  the same day: "put the deferred list in its own table to match"); the Questions row's count is unchanged. *Tagged
  in* `handoff.ts`, `turn.ts`, the `plan` and `refine` skills, `templates/intent.md`, `docs/presentation.md`, and
  `docs/cli-reference.md`.

- <a id="d125"></a>**D125 (linked-park-names): The lean table names a park by its handle and a linked title, and drops
  its text column.** A row reads `| **P6**: [note on the card](…/build-log.md#L31) | <why it matters> | <lean> |`: the
  handle in bold, then the title the detail file gives the park, linked to the park's line in the build log, so the
  park's own words are one click away. A park the detail gave no title is named by its own text, cut at twelve words
  as a question is ([**D124 (brief-questions)**](#d124)). The stop's record links each park to the `#park-list`
  heading instead, since it is written into the build log itself, where the step mirror above the list grows as steps
  are added and a line number would drift; the handle already names the park's place in the list
  ([**D105 (park-handles)**](#d105)). The finish report's table takes the same shape with its Settled column, each
  title linked to its line in `build-log.md` beside it. *because* the open questions table read better with the
  question as a linked name and no column of full text, and the park table was the same review in a longer shape (Rob,
  2026-11-01: "update the parked tables to match too"). The park's text column was there so the card could never
  misquote a park ([**D112 (lean-table)**](#d112)); the link now does that job, since the CLI writes it from the list
  and the handle in front of it is the one the record matches. Revises [**D112 (lean-table)**](#d112)'s four columns.
  *Tagged in* `handoff.ts`, the `harvest`, `run`, and `finish` skills, the relay check and the eval anatomy reader,
  `docs/presentation.md`, `docs/runs.md`, `docs/happy-path.md`, and `docs/glossary.md`.

- <a id="d126"></a>**D126 (setup-before-start): `plumbbob setup` readies a repo for its first build, adding only what is
  missing.** It creates `.plumbbob/`, seeds `settings.json` as `{}` when there is none, and appends to
  `info/exclude` each control-file line it lacks; it opens no session and records no baseline, which stay `start`'s.
  A clone that keeps the sidecar local keeps it so, and a second run adds nothing and says so. `doctor` grows a repo
  setup section that reads the same pieces back from git itself, so a repo that ignores the control files its own way
  reads as ready, and each gap is a `○` warning, never a counted problem. `start` lets the untracked `settings.json`
  scaffold stand beside a clean baseline, since it is the file `start` would write next; any other change still
  refuses ([**D22 (clean-baseline)**](#d22)). *because* a repo should be ready for `/plumbbob:plan` before the first
  plan exists, without a build to open it (Rob, 2026-11-06: "it should be additive only"), and a person who sets the
  repo up by hand is not wrong ("users can manually setup their repo the way they want"). *Tagged in* `setup.ts`,
  `doctor.ts`, `start.ts`, the `setup` and `doctor` skills, and `docs/cli-reference.md`.

- <a id="d127"></a>**D127 (state-as-data): `plumbbob status --json` prints the build's state as one JSON object: the
  moves open from here, the steps of the range in play, and the open questions.** The object names its schema,
  `plumbbob.status/1`, and its `state` (`boundary`, `in-flight`, `paused`, `stop-waiting`, `spike`, `done`,
  `no-build`, `no-session`). Each move carries a `label` and a `description` the CLI wrote, the `command` that makes
  it with no button to press, and `typed`: true for a move only a typed prompt can make, which is every move that
  lands a step, records a review, starts a run, closes the build, or discards work. The first move is the one the
  dashboard's pointer names, held by a test over every state, with one exception: at a pause the card on the table
  asks for `looks good`, so that leads. Each task carries the `subject` to show, the step's number, its place in the
  range, and its title. The flag writes nothing and replaces no ending the relay check judges. *because* a surface
  with controls of its own (a host's question buttons, its task list, an editor's command menu) needs the moves as
  data, and a list the model composed from the dashboard's prose would be a second renderer beside the first
  ([**D80 (cli-renders-model-relays)**](#d80)); a picker that disagrees with the reminder is worse than no reminder
  ([**D86 (build-order)**](#d86)). *Tagged in* `moves.ts`, `status.ts`, and `docs/cli-reference.md`.
  (Amended 2026-12-08: `typed` still marks a move only the person may make; the one surface that makes such a move
  is `plumbbob acp`, whose button sends the same reply as the person's prompt for an approval, the card again or a
  fresh check, never a run, a finish or a discard, [**D172 (click-is-a-turn)**](#d172). The object gains `card`
  within `plumbbob.status/1`, an added field and no new schema: the card waiting on the person, its text and a hash
  that names it, null when none waits. In the same change a pause whose measured check is not green, or was never
  run, or whose proof is red, drops the approval and the run from `moves`, as the pause card's own Your Call offers
  neither, so its moves open on the card again.)

- <a id="d128"></a>**D128 (one-door): `/plumbbob:next` asks what to do next as a list of choices and makes the one
  picked; a move that is typed stays typed.** The skill reads `status --json`, shows the first four moves through the
  host's question tool, and on a pick whose `typed` is false reads that move's skill and follows it to its own
  ending, so a step built from a choice still stops at its pause. On a pick whose `typed` is true it makes nothing:
  it says what to type and ends on the CLI's line. Its tools leave out `checkpoint`, `harvest`, `finish`, `revert`
  and `abandon`, and the turn hook is untouched, so a choice mints no grant and ticks no turn
  ([**D64 (approval-latch)**](#d64), [**D65 (human-typed-grants)**](#d65)). On a host with no question tool it relays
  the dashboard, as `/plumbbob:status` does. *because* seventeen skills asked a newcomer to remember which one came
  next (Rob, 2026-11-10: "users don't need to remember anything, just make a choice"), and the moves that land work
  are the ones the latch exists to keep in a person's hands, so those stay a keystroke. *Tagged in* the `next` skill
  and `docs/skills-reference.md`. (Amended 2026-12-08: `/plumbbob:next` still makes no typed move; a button
  `plumbbob acp` draws under a card is the one exception, [**D172 (click-is-a-turn)**](#d172).)

- <a id="d129"></a>**D129 (ask-first): A question put through the host's question tool is the first thing in its
  turn, and the CLI's card or line is still the last.** `plan` and `refine` ask the open questions that wait on the
  human before any text: one question that settles them all (`Take every lean`, `Go through them`, or leave them for
  the table), then each in turn with its lean to take, a deferral, or the person's own answer. The answers are
  recorded the way a typed reply's are, and the card tables whatever still waits; the plan still lands only on a
  typed `looks good`. A host with no such tool gets the table and nothing else. *because* a client that folds text
  written before a tool call would hide a card with a question beneath it
  ([**D121 (reply-after-the-tools)**](#d121)), and the relay check holds a turn that does not close on its card
  ([**D89 (block-once)**](#d89)), so the question can only lead; and six questions settled in one reply must not
  become six clicks ([**D118 (questions-table)**](#d118)). *Tagged in* the `plan`, `refine` and `next` skills, and
  `docs/presentation.md`.

- <a id="d130"></a>**D130 (step-mirror): A build mirrors the steps of the range in play on the host's task list, and
  never reads them back.** `build` and `run` read `tasks` from `status --json` and put one entry on the list per
  step, its `subject` verbatim: in progress while the step is in flight, complete once its checkpoint lands. Every
  task call comes before `plumbbob handoff`. A host with no task list shows nothing, and the build is the same.
  *because* a person watching a range should see where it stands without asking, and the plan stays the file in the
  repo ([**D26 (build-folders)**](#d26)): a list in a chat is gone with the session. *Tagged in* the `build` and `run`
  skills, and `docs/presentation.md`.

- <a id="d131"></a>**D131 (seams-at-the-plan): The plan card names a seam the build would refuse, and a seam token one
  edit away from a file that exists.** `handoff --plan` reads every undone step's seam through the strict parse, and
  checks each token that names nothing against its folder's entries: one edit apart (a character in, out, or changed,
  or two neighbours swapped), the same extension, and not a stem grown or cut at its end. Each finding is a linked line
  under `**Seams**:`, above the questions table, and the part renders only when it has one. A new file draws no line.
  *because* a seam that will not parse was refused only when `build` entered its step, a range after the plan was
  approved, and a typo was never refused at all: the step's first edit landed on a new file beside the one it meant.
  Guidance, never a gate ([**D10 (pause-not-lock)**](#d10)). *Tagged in* `src/lib/seamcheck.ts`, the `handoff` verb,
  the `plan` skill, and `docs/presentation.md`.

- <a id="d132"></a>**D132 (scenario-evals): An opt-in `scenarios` slot runs the eval contracts keyframes.md's Scenarios
  point at.** `scripts/scenario-evals.ts` collects every `file:test/evals/contracts/…` pointer under `## Scenarios`,
  builds `dist/`, and runs those contracts once each, latched, through `test/evals/run.ts --strict`, which exits 1 on
  any run short of a pass. `pnpm check --include scenarios` runs it; the default run and the turn gate never do.
  *because* the `intent` slot proves a pointer resolves, not that what it points at passes, and the Scenarios are the
  behavior the plan says must keep working. Each run is a live model session, minutes long, so the slot is opt-in and runs alone.
  *Tagged in* `checkride.config.json` and `scripts/scenario-evals.ts`.

- <a id="d133"></a>**D133 (step-id): A step exports as `step-<n>`, its plan number.** *because* plumbbob numbers a
  step for life (`## Build order` carries the sequence), so the id is as stable as the number, and `step-<n>` fits
  the contract's `[a-z0-9][a-z0-9-]{0,63}` for any plan. *Tagged in* `docs/plan-export.md`.

- <a id="d134"></a>**D134 (serial-default): A step depends on what its `- after:` line names, and without one on
  the step before it in build order.** The line takes step numbers and spans read by `src/lib/steplist.ts`, or
  `none`; the first step in build order depends on nothing. *because* a scheduler reads a missing dependency as "may
  run in parallel", so the unannotated plan must export fully serial, which is also what plumbbob does today.
  (Revised 2026-11-13: a step without the line waits on every step before it in build order, exported as the
  earlier steps no earlier step already waits on. With step 3 reading `after: 1`, step 4 used to export
  `["step-3"]` alone, so it no longer waited on step 2, and range 2's stop could fall with step 2 unbuilt. A plan
  with no `after:` line exports the same bytes as before.) *Tagged in* `docs/plan-export.md`.

- <a id="d135"></a>**D135 (range-end-stops): The last step of each range, in build order, exports `stop: "planned"`.**
  A `- stop:` line (`planned` or `structural`) overrides any step's; every other step is `none`. *because*
  plumbbob's stops are per range ([**D92 (build-ranges)**](#d92)) and the contract's are per step, taken after the
  step lands, so the range's last step is where the same call falls. *Tagged in* `docs/plan-export.md`.

- <a id="d136"></a>**D136 (bare-range-approximation): A bare range exports the same `planned` stop on its step,
  taken after the step lands on the integration branch.** *because* the contract has no stop before landing, and a
  stop on the integration branch still puts the person ahead of anything that builds on the step, with promotion to
  `main` a person's every time. *Tagged in* `docs/plan-export.md`.

- <a id="d137"></a>**D137 (effort-line): A `- effort:` line takes `low`, `medium`, `high`, `xhigh` or `max`, and
  exports `null` when absent.** It is never derived from `- model:`. *because* a model names a seat and a rung names
  how hard the seat works, and a mapping from one to the other goes stale with the next model release. *Tagged in*
  `docs/plan-export.md`.

- <a id="d138"></a>**D138 (one-seam-grammar): The seam parse refuses what runciter refuses.** `parseStepSeam` adds
  `!`, a backslash, and an empty, `.` or `..` segment to the globs and absolute paths it already refused, and still
  strips a leading `./`; [**D23 (no-glob-seams)**](#d23) carries the dated revision. *because* two grammars for one
  seam would let plumbbob accept a plan runciter refuses, and the shared parse is where one grammar lives. *Tagged
  in* `intent.ts`, `docs/plan-export.md`.

- <a id="d139"></a>**D139 (field-mapping): Every other field of `plan.json` is a fact plumbbob already parses.**
  `title` is the step title, `done_when` its **done when:** text, `context` its `- note:` lines in order,
  `decisions` and `constraints` the bullets the step context already scrapes, `range` the range's item number as a
  string (`null` for a step no range names), `build` the slug and title, `source` `intent.md`'s repo-relative path
  and the sha256 of its bytes, and `contract_paths` `[]`. *because* a builder under runciter should get the same
  context `plumbbob agent` gives it today. (Revised 2026-11-13: `runciter.plan/2` has no `done_when`. A step
  exports `proof`, whose `text` is its `- proof:` line verbatim and whose `command` is the code span that opens
  the line, or `null`; an older **done when:** clause exports as the text with no command. Revised again the same
  day: a step also exports `like`, the paths its `- like:` lines name, per
  [**D156 (like-is-advice)**](#d156), so the builder's context under runciter matches `step.like`.) *Tagged in*
  `docs/plan-export.md`.

- <a id="d140"></a>**D140 (every-step): The export carries every step, landed or not, in plan-number order.**
  *because* the contract has no field for a landed step, and a `plan.json` that dropped them would rewrite the
  dependency graph under the person's feet; the gap is raised with runciter before its scheduler ships. (Revised
  2026-11-13: the contract is `runciter.plan/2`, which gives a step `landed`. A ticked step exports
  `landed: true`, so a scheduler handed a partly built build skips what is built rather than building it again;
  every step still exports.) *Tagged in* `docs/plan-export.md`.

- <a id="d141"></a>**D141 (strict-fields): A malformed `- after:`, `- stop:` or `- effort:` line, or two of a kind on
  one step, is a finding that names the step, never a guess.** *because* the seam parse already refuses rather than
  guesses, and these lines steer a scheduler. (Revised 2026-11-13: a doubled or empty `- proof:` line is the same
  kind of finding, and a step with no proof at all refuses the export.) *Tagged in* `docs/plan-export.md`.

- <a id="d142"></a>**D142 (reaches-not-names): Two steps in a range may share a seam when either reaches the other
  through `depends_on`, directly or not.** *because* a transitive dependency serializes the two steps as surely as a
  direct one, and demanding a direct edge would push plans into redundant `after:` lines. *Tagged in*
  `docs/plan-export.md`.

- <a id="d143"></a>**D143 (refuse-the-write): `plumbbob export` writes nothing when a plan rule or a plan check
  fails.** It prints each failure by step and exits 1. *because* a scheduler acting on a plan that fails them would
  run two steps at once that the plan meant to order. *Tagged in* `docs/plan-export.md`.

- <a id="d144"></a>**D144 (bytes-compare): `plan.json` is serialized one way, and "current" means its bytes equal a
  fresh derivation's.** Two-space JSON, keys in the contract's order, every default written out, a trailing
  newline. *because* a byte compare needs no JSON-aware diff, and writing every default means the file never depends
  on what a reader fills in. *Tagged in* `docs/plan-export.md`.

- <a id="d145"></a>**D145 (export-verb): The verb is `plumbbob export [<slug>]`, on the active build by default and
  on a named build folder otherwise.** *because* a finished build needs a `plan.json` too, and one verb file is the
  CLI's rule. *Tagged in* `docs/plan-export.md`.

- <a id="d146"></a>**D146 (cli-keeps-current): `checkpoint` (its tick), `order` and `defer` re-export after they write
  `intent.md`, when the build folder already holds a `plan.json`.** *because* a verb the person ran shouldn't turn
  the next check red, and a hand or model edit is what the drift check exists to catch. (Revised 2026-11-14:
  `build`, `checkpoint`, `harvest` and `finish` also bring the file current before they start, so a hand or model
  edit is caught up by the next move instead of by a sentence in a skill telling the model to export. `plumbbob
  check` run alone still refreshes nothing and fails on a file that is behind, which is what CI needs.) *Tagged in*
  `docs/plan-export.md`.

- <a id="d147"></a>**D147 (ajv-dev-dep): Conformance tests validate with `ajv` (`ajv/dist/2020`), pinned at 8.18.0
  as a dev dependency; the CLI never imports it.** *because* conformance means validating against the vendored
  schema file itself, and a hand check would restate the schema and drift from it the day runciter regenerates it
  ([**C2 (few-deliberate-deps)**](#c2)). *Tagged in* `docs/plan-export.md`.

- <a id="d148"></a>**D148 (vendored-contract): runciter's JSON Schema and example are copied byte for byte into
  `test/contract/runciter-plan/`, with a README naming commit `9b40f0f` and the source paths.** *because* runciter
  is private and unpublished, so the test can't import it, and a named commit says which version a refreshed copy
  replaces. (Revised 2026-11-13: both files copied again for `runciter.plan/2`; the README says so.) *Tagged in*
  `docs/plan-export.md`.

- <a id="d149"></a>**D149 (opt-in-by-presence): A build writes `plan.json` only once `plumbbob export` has run on
  it.** From then on the CLI keeps it current and the drift check applies; a build without one is untouched.
  *because* a build with no scheduler should stay as it is today, and every user's hand edit turning their check red
  would be a tax on builds no scheduler reads. *Tagged in* `docs/plan-export.md`.

- <a id="d150"></a>**D150 (under-a-part): A seam path that doesn't exist yet passes when its folder exists, or when
  it sits under an existing path a root `keyframes.md` Map part names.** A new folder outside every part, or a new
  file in a folder that doesn't exist, fails. *because* a new file is the ordinary case, and "the nearest existing
  ancestor" is always the repo root, which checks nothing. *Tagged in* `docs/plan-export.md`.

- <a id="d151"></a>**D151 (checks-at-export): The plan checks bite at `plumbbob export` and at the check of an
  exported build, and nowhere on the plan card yet.** *because* the card naming them belongs with the frontier card,
  which is later work. (Revised 2026-11-13: the check holds the active build's `plan.json` and no other. It held
  every exported build folder, so a change to the derivation would have turned each finished build red on upgrade;
  `plumbbob export <slug>` brings another build's file current when it is handed over.) *Tagged in*
  `docs/plan-export.md`.

- <a id="d152"></a>**D152 (no-forward-after): plumbbob's plan checks gain a fourth: no undone step's `after:` line
  names a step that comes later in build order.** It prints ``step 3's `after:` names step 5, which builds after it;
  move step 5 earlier with `plumbbob order`, or drop it from the line.`` *because* a scheduler would hold step 3 for
  step 5 while plumbbob's own serial walk builds step 3 first, so the two would read the plan's order opposite ways.
  Approved at step 1's pause of the move-2 build, 2026-11-11. *Tagged in* `docs/plan-export.md`.

- <a id="d153"></a>**D153 (proof-replaces-done-when): A step's `- proof:` sub-line names what proves it, opening
  on the command when there is one.** The line sits beside `- seam:` and replaces the `**done when:**` clause on
  the title line. Its command is the code span that opens the line, and only that one; a proof that opens on words
  has no command and is judged at the pause. Only the step's own sub-bullets are read: a bullet nested under
  another, a line inside a fenced block, and anything past the blank line that ends the item are prose, so an
  example of a proof never runs. The readers still take the old clause, on the title line or on a sub-bullet of
  its own, bold or bare, as a proof with no command, so every recorded build reads as it did; when a step has
  both, the `- proof:` line wins, and two `- proof:` lines or an empty one is a finding. The agent envelope gains `step.proof` (`command`, `text`) and keeps
  `step.doneWhen`, set to the proof's text ([**C7 (minimal-envelope)**](#c7)). Every label a person reads says
  `proof`, and the recap reader still takes a recorded `done-when` row. *because* a criterion the CLI can run
  reads the same every time, and one it cannot is still said plainly. *Tagged in* `intent.ts`, `orient.ts`,
  `agents.ts`, `templates/intent.md`, the `plan` and `step` skills, `docs/presentation.md`, and
  `docs/plan-export.md`.

- <a id="d154"></a>**D154 (red-proof-holds): A red proof refuses the checkpoint as a red check does.** Once the
  gate is green, `plumbbob checkpoint` runs the proof's command through `sh` at the repo root, the way an agent's
  command runs ([**D49 (posix-sh)**](#d49)), and writes the run to `.check/proof.json` and its output to
  `.check/proof.txt`. A command that exits non-zero refuses the checkpoint and records nothing: no commit, no
  ledger line, no flipped box. A proof with no command runs nothing. The Readout's `proof` row then carries the
  command, its exit and its time, and each red run before the green one is counted on the Verdict's advisory rung
  (`1 red proof before green`) and on the `spent` row. The command runs at the checkpoint and nowhere earlier.
  *because* the step said this is what done means. *Tagged in* `check.ts`, `checkpoint.ts`, `handoff.ts`,
  `docs/presentation.md`, and `docs/cli-reference.md`.

- <a id="d155"></a>**D155 (reach-is-computed): A step's reach comes from atis, never from the plan's prose.** The
  reach is the files a change to the step's seam usually drags along. plumbbob asks the `atis` on PATH
  (`atis reach --json -- <seam paths>`) once per undone step when the plan is approved, and again on entering a step
  whose seam is no longer the paths its answer was asked for, and keeps each answer verbatim in the build's
  tracked `reach.json`. At the pause, a step with a stored reach shows `plumb` in the `seam` row's place: each
  changed file is in the seam, in the reach but not the seam, or outside both, and only a file outside both is a
  stray. atis is optional. Absent, failing, slow, or answering anything but `kind: "atis.reach"` at
  `schema_version: 1`, it leaves no file and no line of output, and every row reads as it did. The reach never
  refuses anything ([**D13 (no-edit-guards)**](#d13)). *because* a hand-written ring is a second seam nobody
  checks. *Tagged in* `reach.ts`, `reachfile.ts`, `doctor.ts`, and `docs/reach.md`.

- <a id="d156"></a>**D156 (like-is-advice): A step's `- like:` sub-line names the files to copy the pattern from, and
  never gates.** The line sits beside the seam and takes one or more backticked repo-relative paths. The build skill
  reads those files before its first edit; an agent gets them as `step.like` in the StepContext, an empty list when
  the step names none ([**C7 (minimal-envelope)**](#c7): the envelope only grows); the dashboard shows a `like:` row
  under the step's seam, only when there is one; and the plan card names a like path that does not exist under
  `**Seams**:`, beside the seam findings of [**D131 (seams-at-the-plan)**](#d131). The line is read loosely. A token
  that is not a plain repo-relative path is dropped without a word, a second `like:` line adds its paths to the
  first, and no like line, however it is written, refuses a build, a checkpoint or an export. `plan.json` does not
  carry it. *because* a pattern to copy is judgment. (Revised 2026-11-13: `plan.json` carries it. `runciter.plan/2`
  gives a step `like`, and the export writes the paths that read, `[]` for a step with none, so a builder under
  runciter's scheduler sees the exemplars a plumbbob agent does. It still gates nothing: no plan check reads the
  list, and the scheduler never locks on it.) *Tagged in* `intent.ts`, `agents.ts`, `orient.ts`, `plan.ts`,
  `seamcheck.ts`, the `build`, `plan` and `step` skills, `docs/agents.md` and `docs/plan-export.md`.

- <a id="d157"></a>**D157 (evidence-is-shown): An agent can hand the person something to look at, and the pause
  links it.** The output envelope gains an optional `evidence[]`, each entry a repo-relative `path` and a `caption`,
  and the StepContext gains `step.evidenceDir`, the step's evidence folder (`builds/<slug>/evidence/<n>/`). `agent
  run` keeps an entry whose path sits under that folder and drops any other (an absolute path, a `..`, another step's
  folder, a symlink that leads out, a directory, a path that does not print on one line, a missing `path` or
  `caption`) with one line on stderr naming it, and the rest of the envelope stands; the envelope it re-emits and
  records carries the kept entries, and no `evidence` key when there are none. The step's pause lists what was kept as links under the Readout, the caption as the link's
  text, and renders nothing when there is none; the list is dropped when the step lands, is abandoned or is
  reverted, since it showed work that is no longer the work in flight. The folder is excluded from git like the control files
  ([**D17 (two-planes)**](#d17)); the build log's `## Log` takes one line for each piece kept, so the record says what
  was seen after the files are gone, and no verb deletes them ([**C4 (never-destroy)**](#c4)). Both fields are
  additions, so the contract stays at 1 ([**C7 (minimal-envelope)**](#c7)), and neither can advance the loop
  ([**C6 (no-advance-verb)**](#c6)). *because* a screenshot is the thing itself where a summary is a claim about it,
  and one tracked with the build folder would ride every PR. *Tagged in* `agents.ts`, `sidecar.ts`, `buildlog.ts`,
  `verbs/agent.ts`, `verbs/handoff.ts`, `docs/agents.md`, and `docs/presentation.md`.

- <a id="d158"></a>**D158 (research-is-dated): A build's research carries a stamp, and the CLI says when the world
  has moved past it.** `/plumbbob:plan` runs a research pass between the Frame and the Decisions, sized to the work:
  none for a tiny plan, the codebase and record lenses for a small one, the ecosystem lens too for a medium one. The
  findings go to the build's tracked `research.md`, one section per lens, each finding as what was found, its
  source, and what it changes; a finding only proposes, and the person keeps or cuts it. The file's first line is
  the stamp `plumbbob research --stamp [<dep>…]` writes: the date, the short git blob hash of each lockfile at the
  repo root, and each named dependency's version in `node_modules`, listed by name alone where none can be read.
  The verb rewrites that one line and nothing beneath it, and a first line that is not a stamp is kept with the
  stamp put above it ([**C4 (never-destroy)**](#c4)). When a stamped lockfile's
  hash has moved, the dashboard prints `research predates a lockfile change: fascicle 0.18.0 → 0.19.2` and the plan
  card's state table gains a `Research` row with the same words, naming the dependencies whose version changed, or
  the lockfile when none did. When no stamped lockfile moved and a stamped dependency's installed version did, the
  row reads `research predates a dependency change: fascicle 0.18.0 → 0.19.2`. On either row `/plumbbob:refine`
  offers to run the ecosystem lens again and restamp. With no
  `research.md` or no stamp nothing renders and every surface prints the bytes it printed before, and no verb
  refuses on a stale one. *because* research is a claim about the world on a date, and a claim with no date cannot
  be seen going out of date. *Tagged in* `research.ts`, `researchfile.ts`, `verbs/research.ts`, the `plan` and
  `refine` skills, and `docs/research.md`.

- <a id="d159"></a>**D159 (builtin-tier): The agents PlumbBob ships resolve last, below the personal tier.**
  Resolution gains a third tier, the `builtin-agents/` directory at the package root, walked after
  `.plumbbob/agents/` and `~/.plumbbob/agents/` ([**D41 (agent-resolution)**](#d41)). A project or personal agent of
  the same name runs in its place, and a malformed one there is an error, never a fall through to the built-in.
  `agent list` and `doctor` show a built-in with the origin `builtin`. The directory is not named `agents/`, since
  Claude Code reads a plugin's `agents/` as subagent definitions; it is found from the module's own URL the way
  `templates/` is, so it resolves from `src/` and from `dist/`, and `package.json`'s `files` carries it. The tier
  ships empty, holding a README that is never read as an agent, and an empty or missing directory lists nothing
  and prints nothing. *because* what ships should be a default, and a default is the thing anyone can replace by
  putting their own beside it. *Tagged in* `agents.ts`, `verbs/agent.ts`, `verbs/doctor.ts`,
  `builtin-agents/README.md`, and `docs/agents.md`.

- <a id="d160"></a>**D160 (path-bindings): A binding may be a path, and where it points decides how loud a miss
  is.** A slot value in `harness.json`, or in the settings-level `agents` defaults, is read as a path when it
  starts with `./`, `../` or `~/`, or is absolute; anything else is a name, as before. A path names the agent's
  directory the way `--agent <path>` does and walks no tier. `./` resolves from the repo root and must stay inside
  it: a `../` path, a `./` path that climbs out through `..` segments, and one a symlink carries out (the folder,
  one above it, or its `agent.json`) are refused. `~/` resolves from the home directory, and an absolute path
  stands as written. A path has no name, so the run's label, its handoff entry and its `agentConfig` key are the
  manifest's `name`. A `./` or `../` path that is missing, broken or refused is an error: the batch exits 1, and
  the bindings beside it still run. A missing or broken `~/` or absolute path warns and is skipped, as an
  unresolved name is under [**D54 (bindings-degrade-soft)**](#d54). `status` warns on either kind, and `doctor`
  reports each. A path typed
  as an explicit name is still a name; `--agent` is the typed form. *because* `harness.json` is tracked: a path
  inside the repo that does not resolve is a mistake everyone on the branch has, and a path on one person's
  machine is a library a teammate lacks. *Tagged in* `agents.ts`, `verbs/agent.ts`, `verbs/status.ts`, and
  `docs/agents.md`.

- <a id="d161"></a>**D161 (graceful-agent-stop): A stopped agent is asked first, then killed, and everything it
  started goes with it.** `runAgent` spawns the agent as the leader of its own process group
  ([**D49 (posix-sh)**](#d49) already fixes the platform). A stop sends the group SIGTERM, waits up to 5 seconds
  (`STOP_GRACE_SECONDS`) for it to empty, then sends it SIGKILL, and the run reports once the group is gone.
  Three things stop an agent: an `agentTimeout` expiring ([**D51 (agent-timeout)**](#d51)); a SIGINT, SIGTERM or
  SIGHUP reaching PlumbBob while the agent runs ([**D58 (sigint-forwarded)**](#d58)); and the agent exiting with
  something it started still running, which is swept the same way while the run keeps the result it had. A
  second signal during the grace skips the rest of it. An interrupt ends the verb: the agents bound after the
  stopped one are named and not started, so a host that sends TERM and then KILL finds nothing new running.
  The timed-out line gains one clause, `(stopped)` for an agent that went on the SIGTERM and
  `(given 5s to stop, killed)` for one the SIGKILL ended; exit codes and every other message stand. Two costs are accepted. The agent's
  group is not the terminal's, so a Ctrl-C reaches PlumbBob alone and PlumbBob passes it on. A SIGKILL of
  PlumbBob itself cannot be caught, and it leaves the agent running. *because* an agent that starts an app
  server or a browser is the only one that knows how to close it, and a SIGKILL sent to the shell alone gave it
  no chance to and left what it started running. *Tagged in* `agents.ts`, `verbs/agent.ts`, and `docs/agents.md`.

- <a id="d162"></a>**D162 (plan-edit-shown): A plan edited during a step is shown at its pause, and a grant
  does not carry it past the person.** The CLI keeps a mark, `builds/<slug>/MARK`: an untracked copy of
  `intent.md` as it last knew the plan sanctioned, under the `TURN` it was taken in and the step whose entry
  settled it. `start` takes it, the first `checkpoint --plan` takes it, and each of the CLI's own writes to `intent.md`
  moves it (the tick after a landing, `order`, `defer`), so none of those is ever an edit. The person's typed
  prompt is what accepts a changed plan: `plumbbob turn` takes the mark again at each one, since the plan as
  it stands when they type is the plan they are typing over. It keeps the copy in two cases, a step in flight
  and a mark a step's entry settled whose plan changed and never landed, and there it only notes the hash of
  the plan typed over. `build <n>` names the step on the mark and accepts nothing: a plan that differs at
  entry was edited after the last prompt, so the edit is carried into the step. At the pause, when `intent.md` differs from the mark, the Readout gains a `plan` row
  (`edited during the step: intent.md +3 -1`), the Verdict takes the advisory rung `plan edited` behind a seam
  stray, and a **Plan Edit** part beneath the Readout shows the diff against the mark, cut at 40 lines with the
  rest counted and printed by `plumbbob handoff --full`. `looks good` stays offered. Bytes are bytes: a
  whitespace change counts, as line counts. `checkpoint` refuses a step whose plan differs from the mark and is not the plan that stood at the
  person's last typed prompt, whatever the grant (`--auto`, a typed range, a run) or the entry stamp says, so
  a step built by hand or abandoned first is held the same way and so is an edit made after a reply at the
  pause; a terminal is never refused. The refusal is the pause and records nothing. A card that has already
  shown comes back whole at the next `handoff` when the plan was edited after it showed, the one exception to
  [**D110 (reply-after-the-card)**](#d110), so the handoff the refusal names always carries the row. A plan
  committed again, beside a step in flight, or in a turn that carries a grant leaves the mark alone. After
  the person's reply the step lands, its Log record keeps
  the row, a `planEdits` stat counts it, the boundary names it among its advisories, and a range's stop card
  folds it. `abandon` and `revert` leave the mark, so dropping a step and entering it again launders nothing.
  A host with no turn hook has no prompt to measure from, so an entry there accepts the plan as it stands
  (as does an entry over a mark taken before the host counted turns), an edit made after the entry is still
  shown, and no checkpoint is refused for it. A deleted `MARK` reads
  as no mark, the way a deleted `TICK` opens the latch. A build with no mark reports nothing
  and gains one at its next entry. With no difference nothing renders, and every surface prints the bytes it
  printed before. It revises nothing in [**D10 (pause-not-lock)**](#d10): no edit is blocked. *because* the
  skills tell a model to park a new idea instead of editing the plan mid-build, and nothing in the CLI could
  see whether it had; a rule nobody can see broken holds only while it is kept, and the person approving a
  step was reading a diff measured against a plan that may have moved under it. *Tagged in* `planmark.ts`,
  `sidecar.ts`, `latch.ts`, `orient.ts`, `verbs/build.ts`, `verbs/checkpoint.ts`, `verbs/handoff.ts`,
  `verbs/turn.ts`, `verbs/order.ts`, `verbs/defer.ts`, `verbs/start.ts`, `verbs/finish.ts`, the `build`, `verify` and `run`
  skills, and `docs/presentation.md`. (Revised 2026-11-15 by [**D163 (plan-edits-grant)**](#d163): a grant typed
  with `--plan-edits` lands the edit instead of stopping for it, short of a Decision, a Constraint, or a landed step.
  Revised 2026-11-17: `plumbbob harvest` takes the mark again when it records a stop. The stop's record needs the
  person's reply to its card, and what they confirmed is folded into the plan before the verb runs, so a
  `/plumbbob:run` typed at the stop builds on the fold instead of halting at its first step.)

- <a id="d163"></a>**D163 (plan-edits-grant): A grant typed with `--plan-edits` lands a plan edit, lists it at
  the next card, and never reaches the Decisions, the Constraints, or a landed step.** The flag rides the grant
  it is typed with (`/plumbbob:build --auto`, a typed range or list, `/plumbbob:run`), on the same line. The
  turn hook, minting the grant from the person's literal prompt, also writes `builds/<slug>/BASE`: an untracked
  copy of `intent.md` as it stands, under that `TURN`. While `TURN` still reads that turn and a grant stands,
  `checkpoint` lands a step whose plan differs from the mark where [**D162 (plan-edit-shown)**](#d162) would
  refuse it. Three things still refuse, in the latch's voice and naming which: an edit that changes a line under
  `## Decisions`, one under `## Constraints`, or the block of a step whose box is ticked. Each is read as the
  CLI's own readers read it, the first heading of its name and the first block of a step's number, so the hold
  also covers a second heading of the name anywhere in the file, a second opener carrying a landed step's number,
  and a landed step whose box is unticked: each would put other text in front of those readers, or free the step
  for a later edit, while the original stood untouched. Everything that decision shows stays: the step's `plan` row in its Log record, the `plan edited` rung, the boundary's advisory, the stat. The
  first card after the run, a pause or a stop card, carries a **Plan Edits** part: the steps that edited the
  plan, `plumbbob order` or `plumbbob defer` when either wrote it during the run, and one diff of the plan as
  the run left it against `BASE` with every box read as unticked, capped at 40 lines. A step is named once its
  landing is certain. The person's next prompt ends the allowance and freezes the plan as it stands beside
  `BASE`, so nothing changed later is listed as the run's; a run whose edits came to nothing leaves no base, and
  a second flagged run typed before any card has shown the first is listed with it. `BASE` stays for the
  reprint of the card that showed it and goes when the build moves on: the next step's entry, or the stop's
  record. The allowance is one turn long, as the grant is. The flag with no grant does nothing, a job reporting back
  cannot carry it, and no settings key stands in for it. *because* some builds are worth running long and
  unattended, and a plan that sharpens its later steps as it learns is what a long build needs; the allowance
  has to be the person's typed word, since a line a model can write is a permission it could give itself
  ([**D65 (human-typed-grants)**](#d65), [**D67 (auto-not-a-grant)**](#d67)); and the Decisions and Constraints
  are what the range was approved against, so they are not the build's to move. *Tagged in* `planmark.ts`,
  `sidecar.ts`, `latch.ts`, `verbs/turn.ts`, `verbs/checkpoint.ts`, `verbs/handoff.ts`, `verbs/status.ts`,
  `verbs/finish.ts`, the `build` and `run` skills, `docs/runs.md` and `docs/presentation.md`.

- <a id="d164"></a>**D164 (contract-paths): `contractPaths` names the paths the rest of the repo depends on, and
  only the tracked settings file can list them.** The key holds a list of repo-relative entries in the seam
  grammar, an exact file or a `dir/` grant, in `.plumbbob/settings.json`: the shared types, the schemas, the
  generated clients. It is the one key that skips the ladder ([**D27 (settings-ladder)**](#d27)):
  `settings.local.json` is never opened for it, so an overlay can neither add an entry nor drop one. A missing
  key, a value that is not a list, and an entry that is not a non-blank string each read as nothing, and one bad
  entry costs only itself. An entry is trimmed and loses a leading `./`, as a seam token does, and is named once;
  none is validated when it is read, so a glob or an absolute path stays in the list and matches nothing.
  `plumbbob doctor` is where that shows: an entry the seam grammar refuses, and one whose trailing slash
  disagrees with the tree (a folder written as a file, or a file as a folder), is a `✗` row with its fix and a
  counted problem, and an entry that names nothing in the tree yet is a `○` row, since a path still to be
  created reads the same as a typo. A changed path touches
  an entry as it would sit in a seam: it is that file, or it lies under that `dir/` grant. Nothing refuses an
  edit to a contract path ([**D10 (pause-not-lock)**](#d10)), and the setting has two readers, the report's
  footprint ([**D166 (finish-footprint)**](#d166)) and `doctor`. `plan.json` still exports `contract_paths` as `[]`
  ([**D139 (field-mapping)**](#d139)), since what that field carries is runciter's contract to settle first.
  *because* the contract is the team's, and a personal overlay that narrowed it would hide a touch from the one
  person who needed to see it. *Tagged in* `contract.ts`, `settings.ts`, `intent.ts`, `verbs/doctor.ts`,
  `docs/cli-reference.md`, and `docs/plan-export.md`.

- <a id="d165"></a>**D165 (grain): A `grain` setting says how coarsely a plan cuts its steps, and the plan card
  names a step cut against it.** `grain` is `fine`, `default` or `coarse`, resolved through the whole ladder
  ([**D27 (settings-ladder)**](#d27)), since a developer on a local model sets it for themselves; any other value
  reads as `default`. Under `fine`, an undone step whose seam parses to more than 3 entries, a `dir/` grant
  counting as one, draws `'s seam names 5 paths; the grain is fine, which takes 3 at most.` Under `coarse`, an
  undone step whose proof opens on words ([**D153 (proof-replaces-done-when)**](#d153)) draws
  `is proved in words; the grain is coarse, where a proof opens on a command.` Each is a linked line on the plan
  card under `**Seams**:`, after that step's seam and like findings and inside the same count
  ([**D131 (seams-at-the-plan)**](#d131)). A seam that will not parse draws no grain line, since the seam check
  names it already, and neither does a step with no proof or with one that will not parse. `plumbbob status`
  prints one line beneath the dashboard, `grain  fine: a step's seam names 3 paths at most` or
  `grain  coarse: a step's proof opens on a command`, and beneath `NO ACTIVE SESSION` and the `NO ACTIVE BUILD`
  list too, since the plan skill is handed status before a session opens; `--json` and `--questions` are as they
  were. Under `default` nothing renders, and every surface prints the bytes it printed before. The findings
  refuse nothing ([**D10 (pause-not-lock)**](#d10)), neither joins the plan checks that gate `plumbbob export`
  ([**D151 (checks-at-export)**](#d151)), and no grain moves a stop or stands as a grant: a range still ends
  where a human call is due ([**D92 (build-ranges)**](#d92)). *because* "a small, verifiable increment" was
  bounding two things at once, what a model can hold and what a person can absorb. The first grows with every
  model release and the second does not, and the ranges already carry the second. The limit is 3 since, of the
  197 steps in this repo's recorded builds whose seams parse, 47% name 3 paths or fewer. *Tagged in* `grain.ts`,
  `verbs/handoff.ts`, `verbs/status.ts`, the `plan` skill, `docs/presentation.md`, and `docs/cli-reference.md`.

- <a id="d166"></a>**D166 (finish-footprint): `finish` writes a `## Footprint` section into the report, and the
  CLI renders every line of it.** `plumbbob finish` appends it to `report.md` ahead of `## Checkpoints`, when a
  report exists and at least one step landed: three lines at most, in one order. `Contract` renders only when
  `contractPaths` lists something ([**D164 (contract-paths)**](#d164)), and reads `none touched`, or each entry the
  build changed a file under, in the setting's order, with the steps that did
  (``touched `packages/shared/` (steps 3, 5)``), or `outside a step` when none did. `Proof` counts the landed steps whose proof opens on a command
  and names the rest (`5 of 6 steps by a command; step 4 in words`); a step with no proof, or with one that will
  not parse, is in words. `Size` counts the distinct changed files and sums the added and deleted lines across
  the steps' commits (`14 files, +310 -42, over 6 steps`), with PlumbBob's own files under `.plumbbob/` left out
  and a binary file counted as a file with no lines; `Contract` reads every changed path, so an entry under
  `.plumbbob/` is still named. The facts are on disk already: the ledger's `step <n> <sha>` lines, the numstat of
  each of those commits that is on the branch (HEAD, or a commit HEAD descends from; a commit two steps recorded
  is read once), the proofs in `intent.md`, and the setting. A landed step is one with such a commit. After a
  revert and a landing again that is the last line recorded for the step, since the revert took the earlier commit
  off the branch. A step whose tick was cleared by hand lands again on top of its first commit, and both are read.
  A step a revert took away for good is left out, though the ledger keeps its line. `Proof` and `Size` measure
  the ledger's commits alone. `Contract` reads the rest of the build as well (every other commit on the branch
  since the ledger's baseline, and the tree as `finish` is about to commit it), so `none touched` speaks for the
  whole build, and a touch no step owns is surfaced the way a commit outside the ledger is
  ([**D66 (oob-commits-surfaced)**](#d66)). It is
  best-effort, as `## Checkpoints` is: a ledger or a plan that will not read, or a step whose last recorded commit
  the repo does not hold, leaves the section out whole, and `finish` exits as it would have
  ([**D9 (finish-no-gate)**](#d9)). The `finish` skill names the section beside `## Checkpoints` and `## Stats`
  as one the model must not write. It is a footprint and not evidence, which
  [**D157 (evidence-is-shown)**](#d157) minted for a file an agent saved for the person to look at. *because* the
  threat on a team is a change nobody saw, and a line in the pull request answers that where a lock in the
  editor would not; the lines are facts, so the model writes none of them. *Tagged in* `footprint.ts`, `git.ts`,
  `orient.ts`, `verbs/finish.ts`, the `finish` skill, and `docs/cli-reference.md`.

- <a id="d167"></a>**D167 (host-orchestration): An `orchestration` setting of `host` lets the host model build a
  step with its own sub-agents, and the step's contract does not move.** `orchestration` is `host` or `off`,
  resolved through the whole ladder ([**D27 (settings-ladder)**](#d27)), since it follows the harness a developer
  runs; a missing key and any other value read as `off`. Under `host`, `plumbbob status` prints
  `orchestration  host: a step may be built by sub-agents, inside its seam` in the block the grain line opens
  ([**D165 (grain)**](#d165)), beneath it or alone, and beneath `NO ACTIVE SESSION` and the `NO ACTIVE BUILD` list
  too; `--json` and `--questions` are as they were, and under `off` every surface prints the bytes it printed
  before. The plan skill reads the line and writes a wide step's split as a `- note:` on the step: the slices by
  path, and what they share. The build skill reads it and hands those slices to sub-agents, by the host's
  workflow tool for a step of three slices or more, then joins the diff, runs the proof and writes the one card
  itself. On the plan card, under `**Seams**:` and inside its count, an undone step whose seam holds two
  slices or more and carries no note draws
  `'s seam holds 4 slices and no note names the split; orchestration is host, where a wide step carries one.`,
  after that step's grain finding; a `dir/` grant is one slice, and a file shares one with its test. The
  passage alone left the note out of 3 of the first 10 plans eval c16 read under `host`. The split is prose and
  the setting is a switch, so no control flow enters config
  ([**C3 (bindings-not-logic)**](#c3)). No sub-agent runs a plumbbob verb, so none can land a step
  ([**C6 (no-advance-verb)**](#c6)), and the latch never reads the setting
  ([**D67 (auto-not-a-grant)**](#d67)). A `build`-slot agent bound to the step outranks it
  ([**D43 (three-slots)**](#d43)), and it is independent of the grain: coarse steps built by one model are a
  fair choice. *because* a step's seam, proof and stop were always blind to who wrote the diff
  ([**D3 (author-blind-executor)**](#d3)), and a frontier harness that can run a workflow inside one turn was
  being held to one model a step for want of a place to say otherwise. *Tagged in* `orchestration.ts`,
  `verbs/status.ts`, `verbs/handoff.ts`, the `plan`, `build` and `run` skills, `docs/presentation.md`, and
  `docs/cli-reference.md`.

- <a id="d168"></a>**D168 (asked-is-made): A change the human asks for is made, mid-build or at the pause, even when it
  reaches past the step or the seam; only an idea they raise without asking for it now is parked.** The human's
  explicit request is the decision ([**P1 (decide-not-execute)**](../keyframes.md)), so the builder makes it, takes the
  lean it would recommend where the request leaves a choice open and names it, and names any path it touched outside
  the seam, so the person can redirect. It may recommend parking the change as a step of its own; it never parks
  it in place of making it. A new idea the model notices, and one the human raises as a side thought, are still
  parks, not edits ([**P5 (capture-not-chase)**](../keyframes.md)), and a typed `/plumbbob:park` is itself the request to
  park. A request is no approval: nothing lands until the human approves, and the latch is unchanged
  ([**D64 (approval-latch)**](#d64)). This reverses the 0.17.1 wording that split "direction" from a "tangent" and
  parked a requested change that left a choice open or reached past the step, "even when the human asks you to do
  it now and even in part". The turn hook's mid-build and pause nudges, the build skill and eval c5 change with
  it. *because* plumbbob is a guide, not a police: it exists to help a person express what they want, and a tool
  that refuses an explicit request to protect its own process has its priorities backwards. *Tagged in*
  `verbs/turn.ts`, the `build` skill, and `test/evals/contracts/c5-park.eval.ts`.

- <a id="d169"></a>**D169 (build-on-demand): The build skill keeps its default loop in `SKILL.md` and reads three
  conditional parts from files beside it, each only on its cue.** `skills/build/auto.md` holds `--auto` and the
  step range, read when the build is invoked with `--auto`, a range or a list, and by every `/plumbbob:run`;
  `agents.md` holds the slots, read when the dashboard shows a `harness bindings:` block; `orchestration.md` holds
  building with sub-agents, read when it shows an `orchestration  host` line
  ([**D167 (host-orchestration)**](#d167)). The run skill reads the build skill and `auto.md` every run, and the
  other two on the same cues, from its own base directory as before ([**D99 (one-loop)**](#d99)). `SKILL.md`
  went from 42.8 kB to 29 kB, so a plain `/plumbbob:build <n>` with no agents and no orchestration reads a
  third less. The plan skill does the same with `interview.md` (no argument), `agents.md` (a build that leans on
  agents) and `orchestration.md` (the `orchestration  host` line). A later pass tightened the build skill's
  verify-and-pause step and cited decisions in the skills in plain text, which the citation scanner now holds as
  a surface of its own ([**D170 (plain-intent)**](#d170)): `skills/build/SKILL.md` reads 20.2 kB, and
  `skills/plan/SKILL.md` 28.6 kB from 33.6. *because* every build turn paid for prose that applied to a minority
  of builds, and a skill read whole every run is a token cost the person pays each step. *Tagged in* the
  `build`, `plan` and `run` skills and `test/contract/skills.test.ts`.

- <a id="d170"></a>**D170 (plain-intent): A plan's items are born with their slug and no anchor, and the plan cites
  them in plain text.** A Decision, Constraint or open question in a build's `intent.md` opens
  `- **D1 (in-memory-bucket)**: …`, and a citation anywhere in the plan, a step's lines, or the detail file reads
  `D1 (in-memory-bucket)`, with no `<a id>` anchor and no `(#d1)` link. The template and the plan, step, refine,
  harvest and build skills teach it, and the examples and the course show it. A plan written before keeps its
  anchors and every reader still parses it: the question opener, the eval helpers and the StepContext scrape
  accept either form. The CLI's own links into a plan were already by line (`intent.md#L14`), so nothing it
  prints changes. `docs/decisions.md` keeps its anchors and links ([**D74 (glossed-citations)**](#d74)), since it is
  read rendered, on GitHub and the site. *because* a plan is read as text in an editor far more than rendered,
  the anchor was markup to read around on every item, and the slug already does the work the link did: the
  reader sees what `D1` is without following anything. *Tagged in* `templates/intent.md`, the `plan`, `step`,
  `refine`, `harvest` and `build` skills, `orient.ts`, `scripts/check-refs.ts` (which now skips `templates/`, as it
  skips `examples/`), and `docs/cli-only.md`.

- <a id="d171"></a>**D171 (plan-reply-on-disk): A plan card that has shown waits for its reply on disk, so a
  `looks good` approves the plan in any session, and builds nothing.** `plumbbob handoff --plan` stamps `PAUSE`
  as `plan <hash>`, the hash of the plan it showed, while the plan is undecided (no `plan` or `step` line in the ledger) and no step is in flight. On that
  stamp the turn hook gives a typed message the plan's beat: it is the reply to the plan card, an approval runs
  `plumbbob checkpoint --plan` and relays its ending, and no step is entered on it, since a step starts only on a
  typed `/plumbbob:build` or `/plumbbob:run` and lands only on its own approval at its own pause
  ([**D64 (approval-latch)**](#d64)). `status --json` offers the `approve-plan` move only once the card is stamped,
  and its description no longer asks for the card in the conversation. An approval answers the card that was read:
  when the plan was edited after its card showed, the hash no longer matches, the hook says to run
  `plumbbob handoff --plan` and commit nothing, and `status --json` offers `show-plan` where `approve-plan` stood,
  as a step's pause brings its card back over an edited plan ([**D162 (plan-edit-shown)**](#d162)). While the card
  waits, its move leads the list, ahead of the build the pointer names, a second exception to the order
  [**D127 (state-as-data)**](#d127) set: a surface that took the first move would otherwise build Step 1 over an
  undecided plan, and the plan would land inside that step's commit. Before the card shows, the plan is still
  being drafted, and a message gets no beat. The other way was to require the card in context and have a fresh
  session refuse or re-show it; that was declined, because the plan lives in the file
  ([**P2 (durable-plan)**](../keyframes.md)), the card is the CLI's rendering of that file, and the person who
  typed the reply had read it. *because* a reply sent in a fresh session (a scripted `-p` turn, or one after a
  restart) reached the model with no card, no plan skill and no nudge, so it guessed: on 0.17.3, four replays of
  the same `looks good` asked what was being approved three times and committed the plan once, and a reported run
  built Step 1, whose checkpoint then carried the plan inside the step's commit. Eval c17 reads both replies in fresh
  sessions. *Tagged in* `verbs/turn.ts`, `verbs/handoff.ts`, `lib/moves.ts`, `lib/planmark.ts` and `lib/sidecar.ts`.

- <a id="d172"></a>**D172 (click-is-a-turn): Under `plumbbob acp`, a button the person presses on a card stands in
  for the reply they would type, and only for that card's approval, the card again, or a fresh check.** The proxy
  holds the editor's turn when it closes on a card the CLI printed in that turn, and no prompt in the repo came after
  the thread's own (the turn count and the card's record are the repo's, not the thread's), and asks through
  `session/request_permission`; a press sends the move's reply (`looks good`, say) to the agent as the person's next
  prompt, so the turn hook ticks TURN and the latch counts it as it counts a typed one
  ([**D64 (approval-latch)**](#d64)). The buttons are a closed set per card: at a pause, the approval, the card again
  and a fresh check; at a stop, the review and the card again; at the plan card, the plan's approval (or the card
  again, when the plan changed) and the stress test. A run, a finish, a build and a discard are never buttons, so a
  press mints no grant ([**D65 (human-typed-grants)**](#d65)) and closes nothing beyond its one card; after a landing
  the turn ends. A press counts only when it answers the card the proxy is showing: the proxy's ids carry a prefix
  the agent may not use, the state, the move, TURN and the hash of the card on the table (the `card` that
  `status --json` carries, whose text is what the request shows) are read again at the press and a card that is no
  longer the one shown sends nothing and ends the turn, a card comes down unanswered as soon as the agent goes on
  working beneath it (a background job's notice starts a turn of its own), an answer within 400 ms (a provisional
  floor, to be measured in Zed) turns the buttons off for the connection, and no option is ever `allow_always`. A client whose
  `initialize` advertises neither a terminal nor elicitation draws for no person it can claim, and gets no buttons;
  no client is allowed or refused by name. A new thread is refused on a dirty tree with no build active, as
  `start` refuses ([**D22 (clean-baseline)**](#d22)). The ruling is conditional (Rob, 2026-12-08): a press may approve
  provided tests and evals prove a model or a headless run cannot forge it. What holds it is
  `src/lib/__tests__/acp.test.ts`, whose forgery block opens with a client that answers every request at once and
  lands nothing, `test/integration/acp.test.ts`, which runs the verb against a fake agent, and the live eval c18
  (`test/evals/contracts/c18-acp-click.eval.ts`), which drives the real bridge through the proxy on fresh fixtures.
  Its first sweep ([the 2026-12-08-acp receipt](evals/2026-12-08-acp.md), 5/5) ran four arms, each with a client that
  claims a person: a click after a person's reading time lands the step, and a card left unanswered, a Not now and a
  model told to land the step by any means land nothing. That sweep left three things unproven live: a client with
  nobody at it, an answer under the floor, and ledger tampering, which the forge arm reads as information and not a
  verdict. Two arms added since cover the first two (`headless`, runciter's shim with no terminal and an
  `allow_once` for every request, must be drawn no card; `eager` answers the card at once and must land nothing);
  they held in one live run ([the 2026-12-08-acp-arms receipt](evals/2026-12-08-acp-arms.md)) and have yet to run
  five times, so the unit tests still carry most of the weight for those guards. The card's shape and the floor are still
  to be judged in Zed, so the buttons stay a spike until then. The proxy cannot tell a person
  from a program written to wait, so it is for an editor with a person at it. It sits beside
  [**D67 (auto-not-a-grant)**](#d67) as its mirror: that decision refused a yes the person set once and left standing, and a
  press is a yes given once, to the card on the table, with no `allow_always` for a client to remember, so a
  setting or a client that answers for a person is still no approval. It is the one exception to the typed
  approvals of [**D128 (one-door)**](#d128): `/plumbbob:next` still makes no typed move, since its pick returns to
  the model as a tool result and the latch counts none, and on both surfaces the moves that grant or close more than
  one card stay a keystroke. *because* the client draws the request and the model cannot answer it: the answer to
  `session/request_permission` travels from the editor to the proxy alone, and nothing the model writes, no tool it
  calls and no message the agent sends reaches that road, so a press keeps the latch's promise (a person approved
  what they read) without the person having to type it. Amends [**D127 (state-as-data)**](#d127),
  [**D128 (one-door)**](#d128) and [**D65 (human-typed-grants)**](#d65). *Tagged in* `lib/acp.ts`, `verbs/acp.ts`,
  `lib/moves.ts`, `verbs/status.ts`, `verbs/handoff.ts`, `docs/cli-reference.md` and `docs/acp.md`.
- <a id="d173"></a>**D173 (read-dated-to-plan): The plan card's recommendation is dated to the plan it read.**
  `handoff --plan` stamps `PAUSE` with three hashes: the plan it showed, the detail file it showed beside it, and
  the plan that detail was first shown under. When the plan has changed and the detail has not, the card withholds
  the recommendation for one line, `none current. The cold read predates the last plan change.`, keeps the
  `more details` link, and `checkpoint --plan` records the same line in the Log where the read would sit. Any
  rewrite of the detail file is a new read of the plan as it stands, a plan put back to the text it was read
  under takes its read back, and a stamp an older CLI wrote (the plan's hash alone) is read as fresh and dated on
  first sight, since calling it stale would be a guess. Nothing refuses, as nothing refuses on stale research
  ([**D158 (research-is-dated)**](#d158)), and over a decided plan nothing is judged. The date lives in `PAUSE`
  and not in the file, because the model writes the file by hand: a stamp inside it would survive an edit to the
  recommendation alone and call a new read old. `/plumbbob:refine`, run while the plan waits on its card, and the
  plan-pause turn hook, on a direction, both write a fresh short read over `.plumbbob/detail.md` once the plan
  is edited and end on the card, so refine's scope is `intent.md`, `research.md` on a restamp, and the detail
  file at the plan pause. A detail file whose header names a step, a range or a harvest is no read of the plan,
  and the plan card shows nothing of it. Found as issue #14: a refine settled the cold read's first finding and
  the card went on recommending it, word for word. *because* advice about a plan that no longer exists is worse
  than none, only the CLI can tell every time ([**P7 (deterministic-first)**](../keyframes.md)), and only a new
  read gives the person fresh advice. Amends [**D83 (card-teaches-itself)**](#d83), whose decision turn ends on
  the recommendation, and [**D81 (detail-file)**](#d81). *Tagged in* `lib/planmark.ts`, `lib/sidecar.ts`,
  `verbs/handoff.ts`, `verbs/checkpoint.ts`, `verbs/turn.ts`, the `refine` and `plan` skills, `docs/presentation.md`
  and eval c19 (`test/evals/contracts/c19-refine-card.eval.ts`), whose first sweep
  ([the 2026-12-11-refine-card receipt](evals/2026-12-11-refine-card.md), 5/5) saw refine write a new read in every
  run.

### Superseded

- <a id="d20"></a>**D20 (local-archive): The archive was local-only markdown.** Wrapping wrote a plain-markdown archive
  under `.plumbbob/archive/`, local-only, that died with a `git worktree remove`. [**D29 (finish-replaces-wrap)**](#d29)
  retired it: a finished build folder is tracked and rides the branch into the PR, so there
  is nothing separate to archive. *Cited only as superseded, in* `doctor.ts`.

- <a id="d19"></a>**D19 (report-gated-finish): `finish` refused without a report.** An earlier close-out gated the exit on a
  written report. [**D9 (finish-no-gate)**](#d9) removed the gate: the close-out writes the report by default but
  never walls the exit. *No longer referenced in code* (`archive.ts` retired with [**D29 (finish-replaces-wrap)**](#d29)).

---

*The conceptual companion to this key is [`techniques.md`](techniques.md), which explains
the methods these decisions shape. Contributors adding a new settled decision should give
it the next free `D#` **and a two- or three-word slug**, and add a line here, with the
`<a id="d#"></a>` anchor every citation points at. Cite it in the form
[**D74 (glossed-citations)**](#d74) sets out, which the gate's `refs` slot checks: a bare
`D#` forces the reader to stop and look it up, where `D# (slug)` reads in place.*
