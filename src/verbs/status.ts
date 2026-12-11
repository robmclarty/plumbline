// `plumbbob status`: the orientation dashboard, or NO ACTIVE SESSION. It
// parses the live session (intent.md, the build-log, the checkpoints ledger,
// the in-flight STEP marker) into a where-am-I view that suggests one primary
// next move while printing the full picture, so you can always override.
// Read-only, always exits 0. Skills pre-inject this output to gate their own
// behavior, so the `NO ACTIVE SESSION` sentinel is kept exact. A stop card
// still waiting for its reply marks its range and takes the next move. With
// `--run`, it prints the run a `/plumbbob:run` invocation names above the
// dashboard, and names the waiting card again beneath the run's grant. A
// `grain` setting other than the default adds one line beneath the dashboard,
// and an `orchestration` setting of `host` another, both beneath either
// sentinel too, since the plan skill reads this output before it opens a
// session.

import { readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gateReading } from '../lib/check.ts'
import { PLAN_COMMIT_MARKER, commitsSince, findRepoRoot } from '../lib/git.ts'
import {
  SLOTS,
  type HarnessBindings,
  type SlotBindings,
  parseSlotBindings,
  readHarnessFile,
  resolveBinding,
} from '../lib/agents.ts'
import { FINE_SEAM_LIMIT, resolveGrain } from '../lib/grain.ts'
import { HOST_ORCHESTRATION_LINE, resolveOrchestration } from '../lib/orchestration.ts'
import { resolveRecord } from '../lib/settings.ts'
import {
  buildFolder,
  buildLogPath,
  checkpointsPath,
  hasSession,
  inSpike,
  intentPath,
  listBuilds,
  readInvoked,
  readPause,
  resolveBuild,
  stepPath,
  type TypedSkill,
} from '../lib/sidecar.ts'
import { readGrant, type Grant } from '../lib/latch.ts'
import { planCard, planEditsAllowed } from '../lib/planmark.ts'
import { researchStale } from '../lib/researchfile.ts'
import {
  formatOrientation,
  formatRunDashboard,
  lastLedgerSha,
  orient,
  parseOpenQuestionRows,
  parseRequestedStep,
  resolveRunArgs,
  type OpenQuestion,
  type OrientInput,
} from '../lib/orient.ts'
import { buildState, movesFor, tasksFor, type BuildState, type Move, type Task } from '../lib/moves.ts'
import { normalizeStepList } from '../lib/steplist.ts'
import { blocks, notice } from '../lib/notice.ts'
import { questionsPart, tableCard, waitingCard, type TableCard, type WaitingCard } from './handoff.ts'

/**
 * Read a file as utf8, or '' when it is missing or unreadable.
 */
function readOr(path: string): string {
  try {
    return readFileSync(path, 'utf8')
  } catch {
    return ''
  }
}

/**
 * Split a flag carrying a skill invocation's raw text (`--invoked` or `--run`)
 * out of the argument list, ahead of any other flag parsing.
 *
 * The value is the verbatim text of a skill invocation (the `$ARGUMENTS` the
 * skill passes through), so it can contain anything, including tokens that
 * look like this CLI's own flags; extracting it first keeps such a value from
 * confusing `resolveBuild`. An absent flag reads as null; a flag with no value
 * reads as `missing`, which `--invoked` takes as no explicit ask and `--run`
 * as a run with nothing after the verb.
 */
function takeRaw(
  args: ReadonlyArray<string>,
  flag: string,
  missing: string | null,
): { readonly raw: string | null; readonly rest: ReadonlyArray<string> } {
  const i = args.indexOf(flag)
  if (i === -1) return { raw: null, rest: args }
  return { raw: args[i + 1] ?? missing, rest: [...args.slice(0, i), ...args.slice(i + 2)] }
}

/**
 * A grant as the GRANT file holds it in its normal form, or null for none:
 * the text the run header holds against the grant a run would mint.
 */
function grantText(grant: Grant | null): string | null {
  if (grant === null) return null
  if (grant.kind === 'auto') return 'auto'
  return grant.kind === 'steps' ? `steps ${normalizeStepList(grant.steps)}` : `range ${grant.ceiling}`
}

/**
 * Print the orientation dashboard for the active build, plus its harness bindings.
 *
 * No session prints the exact `NO ACTIVE SESSION` sentinel; a session with
 * builds but no active one lists them and points at `use`. Always exits 0:
 * status is a report, never a gate. With `--invoked "<raw args>"` (how the
 * `/plumbbob:build` skill passes its own invocation through), an explicit step
 * number in the raw text repoints the dashboard's marker, detail, and next
 * move at that step, so the injected state never contradicts the human's ask.
 * With `--run "<raw args>"` (how the `/plumbbob:run` skill passes its own),
 * the dashboard prints beneath a header naming the run the text resolves to
 * and the grant the turn hook minted, or carries the refusal in its pointer
 * when the run names nothing it can walk. With `--questions` it prints the
 * plan's open questions as the plan card tables them, and nothing else: the
 * ones that wait on the human in the table, and the ones deferred to the work
 * in a table of their own beneath it. With `--json` it prints the state as
 * data and nothing else: the moves a person can make from here, the steps of
 * the range in play, the open questions, and the card waiting on the person
 * with a hash that names it, for a surface with controls of its own (`--run`
 * names the range the steps are read from).
 *
 * A `grain` setting other than the default adds one line beneath the
 * dashboard, ahead of the harness bindings, and beneath either sentinel, so
 * the plan skill reads what to cut its steps to whether or not a session is
 * open. An `orchestration` setting of `host` adds a second line to that block,
 * beneath the grain's or alone, for the plan and build skills to read.
 * `--questions` and `--json` print what they printed without either, a
 * sentinel included.
 */
export function status(cwd: string, args: ReadonlyArray<string> = []): number {
  process.stdout.write(statusOutput(cwd, args))
  return 0
}

/**
 * What `status` prints, as a string, so a caller that owns stdout for
 * something else (`plumbbob acp`, whose stdout is the protocol) can read the
 * state without a subprocess.
 */
export function statusOutput(cwd: string, args: ReadonlyArray<string> = []): string {
  const root = findRepoRoot(cwd)
  const { raw: typed, rest: afterTyped } = takeRaw(args, '--typed', null)
  const { raw: runArg, rest: afterRun } = takeRaw(afterTyped, '--run', '')
  const { raw: invokedArg, rest } = takeRaw(afterRun, '--invoked', null)
  // `--typed` reads the invocation from the turn hook's record, so the person's
  // text never rides a shell line; a flag given outright still wins.
  const record = (skill: TypedSkill): string | null => (typed === skill && root !== null ? readInvoked(root, skill) : null)
  const run = runArg ?? (typed === 'run' ? (record('run') ?? '') : null)
  const invoked = invokedArg ?? record('build')
  const json = rest.includes('--json')
  const questions = rest.includes('--questions')
  if (root === null || !hasSession(root)) {
    // The sentinel stays the first line, exact; the grain and the orchestration
    // ride beneath it, read from the settings a repo keeps between sessions. `--questions`
    // asked for the questions alone, so its sentinel stays bare.
    const grain = json || questions || root === null ? [] : planSection(root)
    return json ? stateJson('no-session', [PLAN_MOVE], [], []) : `${['NO ACTIVE SESSION', ...grain].join('\n')}\n`
  }
  // A session with builds but no resolvable cursor (finish cleared it, or the repo
  // holds several builds and none is active) has no single dashboard to show, so
  // list the builds and point at `use` instead of rendering a broken, empty one.
  const { build: slug } = resolveBuild(root, rest)
  if (slug === null) {
    const builds = listBuilds(root)
    if (builds.length > 0 && json) {
      return stateJson('no-build', [...builds.map(useMove), { ...PLAN_MOVE, primary: false }], [], [])
    }
    if (builds.length > 0) {
      const listed = ['NO ACTIVE BUILD — pick one with `plumbbob use <slug>`:', ...builds.map((b) => `  ${b}`), ...(questions ? [] : planSection(root))]
      return `${listed.join('\n')}\n`
    }
  }
  if (questions) {
    // The open questions alone, as the plan card tables them: the view a skill
    // relays when the human asks what is still open (D118 (questions-table)),
    // with the deferred ones in their own table (D120 (deferred-questions)).
    const part = questionsPart(parseOpenQuestionRows(readOr(intentPath(root, slug))), relative(root, intentPath(root, slug)))
    return part === null ? notice({ fact: 'no open questions in this plan' }) : blocks([part])
  }
  const inFlightRaw = readOr(stepPath(root, slug)).trim()
  // Out-of-band commits (ones that landed outside the checkpoints ledger) are
  // surfaced here, never blocked. Counting them needs git (orient is pure), so
  // status measures it: commits on HEAD since the last ledger line's SHA:
  // baseline, plan, or step, so a commit landing before the first step
  // checkpoint still surfaces. No ledger yet ⇒ nothing to reconcile against ⇒ 0.
  const checkpoints = readOr(checkpointsPath(root, slug))
  const anchor = lastLedgerSha(checkpoints)
  const intent = readOr(intentPath(root, slug))
  // The stop card still waiting, read once: the dashboard marks its range and
  // names it as the move, and the run header's waiting line names it too.
  const card = waitingCard(root, slug, intent)
  const input: OrientInput = {
    intent,
    buildLog: readOr(buildLogPath(root, slug)),
    checkpoints,
    inFlight: /^\d+$/.test(inFlightRaw) ? Number(inFlightRaw) : null,
    spiking: inSpike(root, slug),
    requested: parseRequestedStep(invoked),
    outOfBand: anchor === null ? 0 : commitsSince(root, anchor, PLAN_COMMIT_MARKER),
    waiting: card?.range ?? null,
    research: researchStale(root, slug),
  }
  if (json) {
    const paused = readPause(root, slug)
    // The gate as the pause card read it, so the approval is offered here
    // exactly where the card offers it. Read from the files the last runs
    // left, at status time: a check that went green after the card showed
    // brings the approval back, and the checkpoint would then take it.
    const gate = input.inFlight === null ? null : gateReading(root, intent, input.inFlight)
    const cards = {
      orient: input,
      paused: paused?.kind === 'pause' ? paused.step : null,
      waiting: card,
      planCard: planCard(root, slug),
      landable: gate === null || (gate.checkGreen && !gate.proofRed),
    }
    const tasks = tasksFor(input, run === null ? null : resolveRunArgs(run, input))
    const state = buildState(cards)
    const moves = movesFor(cards)
    return stateJson(state, moves, tasks, parseOpenQuestionRows(intent), cardOnTable(root, slug, state, moves, input.inFlight, card))
  }
  const dashboard =
    run === null
      ? formatOrientation(orient(input))
      : withPlanEdits(withWaiting(formatRunDashboard(input, resolveRunArgs(run, input), grantText(readGrant(root))), card), root, slug)
  const lines = [dashboard, ...planSection(root), ...harnessSection(root, slug)]
  return `${lines.join('\n')}\n`
}

/** The schema `status --json` prints, named in the object so a reader can tell a later shape apart. */
const STATE_SCHEMA = 'plumbbob.status/1'

/** The one move with no session open: plan a build. */
const PLAN_MOVE: Move = {
  id: 'plan',
  label: 'Plan a build',
  description: 'Frames the goal, the decisions and the steps as a plan you approve before anything is built.',
  command: '/plumbbob:plan',
  typed: false,
  primary: true,
}

/**
 * The move that makes one of a session's builds the active one. Typed, since
 * it is a terminal command and no skill's to run; the first leads the list.
 */
function useMove(slug: string, i: number): Move {
  return {
    id: `use-${slug}`,
    label: `Work on ${slug}`,
    description: `Run \`plumbbob use ${slug}\` in a terminal: it makes ${slug} the active build.`,
    command: `plumbbob use ${slug}`,
    typed: true,
    primary: i === 0,
  }
}

/**
 * The state as one JSON object on one line: its schema, the state's name, the
 * moves, the steps of the range in play, the open questions, and the card on
 * the table, null when none waits on the person.
 */
function stateJson(
  state: string,
  moves: ReadonlyArray<Move>,
  tasks: ReadonlyArray<Task>,
  questions: ReadonlyArray<OpenQuestion>,
  card: TableCard | null = null,
): string {
  const rows = questions.map(({ id, question, why, lean, deferred }) => ({ id, question, why, lean, deferred }))
  return `${JSON.stringify({ schema: STATE_SCHEMA, state, moves, tasks, questions: rows, card })}\n`
}

/**
 * The card waiting on the person, as `tableCard` reads it: a step at its
 * pause, a stop card waiting for its reply, or a plan card whose reply leads
 * the moves (its approval, or the card again over a changed plan). Null
 * anywhere else, so a surface offers a card's buttons only where its moves do.
 */
function cardOnTable(
  root: string,
  slug: string | null,
  state: BuildState,
  moves: ReadonlyArray<Move>,
  inFlight: number | null,
  waiting: WaitingCard | null,
): TableCard | null {
  if (state === 'paused' && inFlight !== null) {
    return tableCard(root, slug, { kind: 'pause', step: inFlight })
  }
  if (state === 'stop-waiting' && waiting !== null) {
    return tableCard(root, slug, { kind: 'stop', range: waiting.range, count: waiting.count })
  }
  const first = moves[0]?.id
  return first === 'approve-plan' || first === 'show-plan' ? tableCard(root, slug, { kind: 'plan' }) : null
}

/**
 * The run dashboard with the waiting line beneath the run header's grant line,
 * the header's fourth line, naming the stop card still waiting for its reply
 * (`range 3 of 5's stop card, recorded before the run`). With no card waiting,
 * or no header (a run that refuses has no grant line to ride), the dashboard
 * is returned as it is.
 */
function withWaiting(dashboard: string, card: WaitingCard | null): string {
  const lines = dashboard.split('\n')
  const grant = lines.findIndex((l) => l.startsWith('     grant: '))
  if (card === null || grant === -1) {
    return dashboard
  }
  lines.splice(grant + 1, 0, `     waiting: range ${card.range} of ${card.count}'s stop card, recorded before the run`)
  return lines.join('\n')
}

/**
 * The run dashboard with its grant line saying when the grant standing this
 * turn was typed with `--plan-edits`, so the person can see the flag took.
 * With no such grant, or no grant line, the dashboard is returned as it is.
 */
function withPlanEdits(dashboard: string, root: string, slug: string | null): string {
  if (readGrant(root) === null || !planEditsAllowed(root, slug)) {
    return dashboard
  }
  return dashboard
    .split('\n')
    .map((l) => (l.startsWith('     grant: ') ? `${l} · plan edits allowed` : l))
    .join('\n')
}

/**
 * What the settings say about how the plan is cut and built, as its own block
 * beneath whatever status printed above it: a blank line, then a `grain` line
 * saying what a step takes under that grain, and an `orchestration` line when
 * the host may build a step with its sub-agents.
 *
 * Nothing under the `default` grain with orchestration `off`, so a repo that
 * sets neither prints the bytes it printed before. The lines state a measure
 * and a permission and refuse nothing: the plan skill reads them where it cuts
 * the steps, the build skill where it builds one, and the plan card names any
 * step cut against the grain.
 */
function planSection(root: string): string[] {
  const grain = resolveGrain(root)
  const takes = grain === 'fine' ? `a step's seam names ${FINE_SEAM_LIMIT} paths at most` : "a step's proof opens on a command"
  const lines = [...(grain === 'default' ? [] : [`grain  ${grain}: ${takes}`]), ...(resolveOrchestration(root) === 'host' ? [HOST_ORCHESTRATION_LINE] : [])]
  return lines.length === 0 ? [] : ['', ...lines]
}

/**
 * The agents bound to each slot: the settings-level `agents` defaults, then
 * the active build's `harness.json`, its `defaults` and each step.
 *
 * Status is the surface that reports bindings: no separate `agent check`
 * verb. A `settings` row is what `agent run --mode` falls back to for a slot
 * the harness leaves unnamed, so a repo that binds agents in settings alone
 * still shows the block the skills look for. Any bound agent that does not
 * resolve gets a warning, not an error: a teammate can lack a personal agent
 * and the loop still works. Returns [] when nothing is bound anywhere, so the
 * dashboard stays uncluttered for builds that use no agents. A broken
 * harness.json surfaces its parse error rather than hiding.
 */
function harnessSection(root: string, slug: string | null): string[] {
  const parsed = readHarnessFile(join(buildFolder(root, slug), 'harness.json'))
  if (parsed !== null && !parsed.ok) return ['', `harness bindings: ✗ ${parsed.error}`]

  const settings = parseSlotBindings(resolveRecord(root, 'agents'))
  const harness = parsed?.harness ?? null
  const rows: string[] = []
  // A slot the harness defaults name, an explicit `[]` included, replaces the
  // settings default for it, so that row would name an agent no run reaches.
  const reached = Object.fromEntries(
    SLOTS.filter((slot) => harness?.defaults[slot] === undefined).flatMap((slot) => {
      const names = settings[slot]
      return names === undefined ? [] : [[slot, names]]
    }),
  ) as SlotBindings
  for (const frag of slotFragments(reached)) rows.push(`  settings · ${frag}`)
  if (harness !== null) {
    for (const frag of slotFragments(harness.defaults)) rows.push(`  defaults · ${frag}`)
    for (const [n, binding] of [...harness.steps.entries()].sort((a, b) => a[0] - b[0])) {
      for (const frag of slotFragments(binding.bindings)) rows.push(`  step ${n} · ${frag}`)
      if (binding.note.length > 0) rows.push(`  step ${n} · note: ${binding.note}`)
    }
  }
  if (rows.length === 0) return []

  return ['', 'harness bindings:', ...rows, ...bindingWarnings(root, reached, harness)]
}

/**
 * Render a SlotBindings as `slot: name1, name2` fragments, in slot order.
 *
 * A slot bound to no agents (an explicit "override to none") is omitted:
 * there is nothing to run and nothing to name.
 */
function slotFragments(bindings: SlotBindings): string[] {
  const out: string[] = []
  for (const slot of SLOTS) {
    const names = bindings[slot]
    if (names !== undefined && names.length > 0) out.push(`${slot}: ${names.join(', ')}`)
  }
  return out
}

/**
 * A warning line for every distinct agent bound anywhere, in settings or in
 * the harness, that does not resolve.
 *
 * Deduped and sorted so the report is stable; a name bound in several slots
 * warns once.
 */
function bindingWarnings(root: string, settings: SlotBindings, harness: HarnessBindings | null): string[] {
  const names = new Set<string>()
  for (const slot of SLOTS) for (const name of settings[slot] ?? []) names.add(name)
  for (const slot of SLOTS) for (const name of harness?.defaults[slot] ?? []) names.add(name)
  for (const binding of harness?.steps.values() ?? []) {
    for (const slot of SLOTS) for (const name of binding.bindings[slot] ?? []) names.add(name)
  }
  const warnings: string[] = []
  for (const name of [...names].sort()) {
    const res = resolveBinding(root, name)
    if (!res.ok) warnings.push(`  ⚠ bound agent "${name}" does not resolve — ${res.error}`)
  }
  return warnings
}
