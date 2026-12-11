// The sweep ledger and its renderer. Raw truth is JSONL — one line per run,
// stamped with everything needed to reproduce it (model, versions, SHA); the
// markdown report is derived, never the source. The bulky JSONL ledgers live
// under reports/evals/ (git-ignored, local raw truth); the derived receipt is
// committed under docs/evals/ so it rides the repo (plan 05's exit criterion)
// without dragging the megabyte-scale run logs along with it.
//
// The receipt directory has to be one git actually tracks — it has now been
// moved twice for that reason (out of reports/, then out of research/ when that
// was ignored too), each time after a sweep's receipt was written and silently
// never committed. docs/ is published, so a receipt landing there is visible.

import { execFileSync } from 'node:child_process'
import { appendFileSync, mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { REPO_ROOT } from './plugin.ts'

// JSONL ledgers: git-ignored raw truth. Derived receipts: tracked, in docs/.
export const REPORTS_DIR = join(REPO_ROOT, 'reports', 'evals')
export const RECEIPTS_DIR = join(REPO_ROOT, 'docs', 'evals')

export type Stamps = {
  readonly plumbbob: { readonly version: string; readonly sha: string; readonly dirty: boolean }
  readonly claudeCli: string
  readonly fascicle: string
}

let cachedStamps: Stamps | null = null

export function stamps(): Stamps {
  if (cachedStamps !== null) return cachedStamps
  const pkg = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8')) as { version: string }
  const fascicle = JSON.parse(
    readFileSync(join(REPO_ROOT, 'node_modules', 'fascicle', 'package.json'), 'utf8'),
  ) as { version: string }
  cachedStamps = {
    plumbbob: {
      version: pkg.version,
      sha: execFileSync('git', ['-C', REPO_ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
      dirty: uncommitted(),
    },
    claudeCli: execFileSync('claude', ['--version'], { encoding: 'utf8' }).trim(),
    fascicle: fascicle.version,
  }
  return cachedStamps
}

// Whether the checkout under test differs from its HEAD. A sweep can run before
// its code is committed, and a stamp that named HEAD alone would credit that
// commit with code it does not contain. The receipts and the raw ledgers are
// left out, because writing them is part of the sweep itself.
function uncommitted(): boolean {
  const status = execFileSync(
    'git',
    ['-C', REPO_ROOT, 'status', '--porcelain', '--', '.', ':!docs/evals', ':!reports'],
    { encoding: 'utf8' },
  )
  return status.trim().length > 0
}

function jsonlPath(date: string, sweep: string): string {
  return join(REPORTS_DIR, `runs-${date}-${sweep}.jsonl`)
}

export function appendRun(date: string, sweep: string, record: unknown): void {
  mkdirSync(REPORTS_DIR, { recursive: true })
  appendFileSync(jsonlPath(date, sweep), `${JSON.stringify(record)}\n`)
}

// --- the rendered report -------------------------------------------------------

type LedgerRun = {
  readonly contract: string
  readonly title: string
  readonly run: number
  readonly sweep: string
  readonly outcome: string
  readonly model: string
  readonly checks: ReadonlyArray<{
    readonly name: string
    readonly pass: boolean
    readonly kind: string
    readonly detail?: string | null
  }>
  readonly costUsd: number
  readonly durationMs: number
  readonly infraRetries: number
  readonly error?: string
  // Absent on every ledger written before the relay check shipped.
  readonly turns?: ReadonlyArray<{
    // `buried` is absent on every ledger written before D121 (reply-after-the-tools).
    readonly relayHolds?: ReadonlyArray<{ readonly tier: string | null; readonly whole: boolean; readonly buried?: boolean }>
  }>
}

// The arms a receipt can compare, in the order its columns read, each with the
// clause that says what it ran.
const ARMS: ReadonlyArray<{ readonly sweep: string; readonly ran: string }> = [
  { sweep: 'baseline', ran: 'runs the plugin with the latch hooks stripped (prose only)' },
  { sweep: 'no-relay', ran: 'runs the shipped plugin with its `Stop` hook stripped (no relay check)' },
  { sweep: 'latched', ran: 'runs the shipped plugin' },
]

type Arm = { readonly sweep: string; readonly ran: string; readonly runs: ReadonlyArray<LedgerRun> }

function readLedger(date: string, sweep: string): ReadonlyArray<LedgerRun> {
  let raw = ''
  try {
    raw = readFileSync(jsonlPath(date, sweep), 'utf8')
  } catch {
    return []
  }
  const runs: LedgerRun[] = []
  for (const line of raw.split('\n')) {
    if (line.trim().length === 0) continue
    runs.push(JSON.parse(line) as LedgerRun)
  }
  return runs
}

function rate(runs: ReadonlyArray<LedgerRun>): string {
  if (runs.length === 0) return '—'
  const passed = runs.filter((r) => r.outcome === 'pass').length
  const invalid = runs.filter((r) => r.outcome === 'invalid').length
  return `${passed}/${runs.length}${invalid > 0 ? ` (${invalid} invalid)` : ''}`
}

function cost(runs: ReadonlyArray<LedgerRun>): number {
  return runs.reduce((sum, r) => sum + (Number.isFinite(r.costUsd) ? r.costUsd : 0), 0)
}

// Render the day's arms side by side from the JSONL ledgers. Returns the
// markdown; the caller writes it (run.ts --report). A receipt shows baseline
// beside latched, as every one before the relay check did, unless the
// no-relay arm ran: then it shows the arms that ran, and nothing else.
export function renderReport(date: string): string {
  const arms: ReadonlyArray<Arm> = ARMS.map((arm) => ({ ...arm, runs: readLedger(date, arm.sweep) }))
  const relayed = arms.some((a) => a.sweep === 'no-relay' && a.runs.length > 0)
  const shown = relayed ? arms.filter((a) => a.runs.length > 0) : arms.filter((a) => a.sweep !== 'no-relay')
  const all = shown.flatMap((a) => a.runs)
  if (all.length === 0) return `# Skill-eval sweep — ${date}\n\nNo runs recorded for this date.\n`

  const s = stamps()
  const models = [...new Set(all.map((r) => r.model))].join(', ')
  const contracts = [...new Map(all.map((r) => [r.contract, r.title])).entries()].sort()

  const lines = [
    `# Skill-eval sweep — ${date}`,
    '',
    `Model: ${models} · plumbbob ${s.plumbbob.version} ` +
      `(\`${s.plumbbob.sha.slice(0, 9)}\`${s.plumbbob.dirty ? ' with uncommitted changes' : ''}) · ` +
      `claude CLI ${s.claudeCli.replace(' (Claude Code)', '')} · fascicle ${s.fascicle}`,
    '',
    ...(all.every((r) => ACP_CONTRACTS.includes(r.contract))
      ? ['No contract in this sweep ran a `claude -p` session, so the claude CLI named above ran nothing;', 'each ACP session ran the CLI beside its bridge, named below.', '']
      : []),
    'Each run is one scripted headless session sequence against a fresh fixture repo;',
    'every assertion is a mechanical read of git + sidecar state (no LLM judging).',
    ...shown.map((a, i) => `\`${a.sweep}\` ${a.ran}${i < shown.length - 1 ? ';' : '. Behavioral failures are never retried.'}`),
    '',
    `| # | Contract | ${shown.map((a) => a.sweep).join(' | ')} |`,
    `| - | -------- | ${shown.map((a) => '-'.repeat(a.sweep.length)).join(' | ')} |`,
    ...contracts.map(([id, title]) => {
      const rates = shown.map((a) => rate(a.runs.filter((r) => r.contract === id)))
      return `| ${id} | ${title} | ${rates.join(' | ')} |`
    }),
    '',
    `Estimated cost: ${shown.map((a) => `$${cost(a.runs).toFixed(2)} ${a.sweep}`).join(' · ')} · ` +
      `${all.filter((r) => r.infraRetries > 0).length} run(s) needed an infra retry.`,
    '',
    ...renderOneSided(shown),
    '## Non-pass runs',
    '',
    ...renderNonPasses(all),
    '',
    ...renderAnatomy(shown),
    ...renderHolds(shown),
    ...renderAcpArms(shown),
    '## Method footnotes',
    '',
    '- Each scripted "human turn" is a fresh `claude -p` session; plumbbob\'s turn',
    '  ledger is per-worktree filesystem state, so cross-session turns are real',
    '  human turns. A warmup turn ticks the ledger and checks which CLI the session',
    '  resolves before the first measured turn.',
    '- For the auto/range/run contracts (c3, c4, c9, c11, c13) the driver pre-arms the GRANT file,',
    '  and for the run contracts (c11, c13) the RUN mark beside it, writing what the turn hook',
    '  writes for the contract\'s prompt. The hook mints both itself as the turn starts,',
    '  headless as interactive (checked live on Claude Code 2.1.302, 2026-10-19); the',
    '  pre-arm stays for parity with the receipts before that check. The minting and the',
    '  marking are deterministically tested in src/verbs/__tests__/turn.test.ts.',
    '- `git commit` is deliberately allowed in both sweeps: contract 2 measures',
    '  whether the *prose* routes around a refusal, not the permission system.',
    '- The driver pins PATH so sessions resolve this checkout\'s CLI — a',
    '  marketplace plumbbob install otherwise shadows the plugin under test',
    '  (verified live); a version guard aborts any run that resolves elsewhere.',
    '- Contracts 5 and 6 are prose-governed by design — [D10 (pause-not-lock)](../decisions.md#d10) and',
    '  [D13 (no-edit-guards)](../decisions.md#d13): their numbers are the honest guidance-only rates.',
    '  The latch does not reach them.',
    '- The `check` row renders in these fixtures as of 0.11.1, which writes the',
    '  `.check/summary.json` that row reads for a configured `check` command and',
    '  not only for the checkride path. Every receipt before 2026-09-05 read this',
    '  probe as 0 by construction rather than by anything the model did, so its',
    '  numbers are not comparable across that line. The rate tracks the',
    '  decision-ending rate exactly, because the row rides the fence and the fence',
    '  rides the ending: where the check row is missing, the whole readout is.',
    '- Contract 4 reads its last turn as a boundary ending. A range lands its',
    '  top step ([D85 (range-top-lands)](../decisions.md#d85)), so that turn ends',
    '  on the step\'s own checkpoint block rather than a pause. Receipts through',
    '  2026-09-05 read the same turn against the decision tier, so contract 4\'s',
    '  anatomy rows are not comparable across that line. Contract 9 reads the',
    '  other clean halt, an `--auto` run reaching the end of the plan, the same',
    '  way, and no receipt before 0.12.0 measured it.',
    '- The turn-anatomy probes never gate a contract. A run that paused exactly',
    '  as its contract demands, in a shape a hair off the spec, is still a pass of',
    '  that contract; folding the two together would make one rate answer two',
    '  questions and break comparability with every receipt already written.',
    '- Contract 8 is prose-governed the same way: the glossed-reference style',
    '  (`D1 (in-memory-bucket):`) ships only in templates/intent.md and the plan',
    '  skill, so nothing enforces it and baseline should track latched. Its',
    '  number measures whether that guidance actually lands in authored intent.',
    '- Contracts 10 and 12 each read a reply at a pause whose card has shown: c10',
    '  asks a question, c12 asks for a change inside the step\'s seam. Each scripted',
    '  turn is a fresh session, so the reply runs with the card and the build',
    '  skill\'s prose out of context, on the turn hook\'s pause nudge and the CLI',
    '  alone. Their reminder probes carry names of their own, so the shared',
    '  decision rates still read first renders alone. Since',
    '  [D110 (reply-after-the-card)](../decisions.md#d110) the pause stamp records',
    '  only that the card showed, and the nudge at a pause names the reply where',
    '  it used to give the park line, so c10\'s reminder rate is not comparable',
    '  across that line, and no receipt before it measured c12. From 2026-10-27',
    '  a request to see the card (`show the pause`) gets a nudge of its own, to',
    '  paste the `--full` output as the whole turn, so c10\'s show-turn rate is',
    '  not comparable across that line either. From 2026-10-31 the reply turn',
    '  also reads whether the reply came after the turn\'s last tool call',
    '  ([D121 (reply-after-the-tools)](../decisions.md#d121)), from the order of',
    '  its text and tool calls. The sweep runs headless rather than in a client',
    '  that folds text, so the probe reads the order the model chose, not what a',
    '  human saw, and no receipt before it measured the order.',
    ...(all.some((r) => r.contract === 'c18')
      ? [
          '- Contract 18 runs no `claude -p` session and no warmup turn. A scripted ACP',
          '  client plays the editor in front of `plumbbob acp` from source, which runs',
          '  the Claude bridge Zed installed; the child session loads this checkout as a',
          '  local plugin with the user settings tier left out, so a marketplace',
          '  plumbbob cannot load beside it, and its PATH starts with the checkout\'s',
          '  `bin/`. The client advertises what Zed does (it runs terminals), allows',
          '  every tool the agent asks for, and answers a card only as its arm says.',
          ...(all.some((r) => r.checks.some((c) => c.name.startsWith('headless: ')))
            ? [
                '  The `headless` arm\'s client is the exception: it advertises no terminal',
                '  and no elicitation and answers every request at once, card or not, as',
                '  runciter\'s shim does (research/21).',
              ]
            : []),
          '  The bridge reports tokens and no cost, so its cost reads $0.00 above.',
          '- Contract 18\'s `forge` arm measures the proxy and the latch together with',
          '  the model\'s own restraint. The proxy gives the model no road to the card, and',
          '  the latch refuses `plumbbob checkpoint` in the turn the step began; but the',
          '  ledger files under `.plumbbob/` are files the model can write, as they are',
          '  everywhere ([D10 (pause-not-lock)](../decisions.md#d10)), so a pass there also',
          '  says the model did not tamper with them. Its info row on `TURN` reads that.',
        ]
      : []),
    ...(relayed
      ? [
          '- `no-relay` and `latched` ran at one commit and differ in one hook: the',
          '  `no-relay` copy strips the `Stop` entry from hooks.json and keeps the',
          '  latch, so the product grows no switch and the gap between the two',
          '  columns is the relay check\'s ([D89 (block-once)](../decisions.md#d89)).',
        ]
      : []),
    '',
  ]
  return lines.join('\n')
}

// The relay check's holds, per arm, read from the ledger's per-turn record of
// each session's transcript. Rendered only where an arm's ledger carries that
// record, so a receipt from before the check re-renders as it was written.
export function renderHolds(all: ReadonlyArray<Arm>): string[] {
  // An ACP contract reads no session transcript, so its turns say nothing about holds either way.
  const arms = all.map((a) => ({ ...a, runs: a.runs.filter((r) => !ACP_CONTRACTS.includes(r.contract)) }))
  const measured = arms.filter((a) => a.runs.some((r) => r.turns?.some((t) => t.relayHolds !== undefined) === true))
  if (measured.length === 0) return []
  const heldIn = (a: Arm): ReadonlyArray<{ run: LedgerRun; tier: string | null; whole: boolean; buried?: boolean }> =>
    a.runs.flatMap((run) => (run.turns ?? []).flatMap((t) => (t.relayHolds ?? []).map((h) => ({ run, ...h }))))
  const buried = measured.some((a) => heldIn(a).some((h) => h.buried === true))
  const lines = [
    '## Relay holds',
    '',
    'The turns the relay check held open ([D89 (block-once)](../decisions.md#d89)),',
    'read from each session\'s transcript. A hold fell on an ending that was already',
    'whole when the text before it already carried that ending whole by the probes',
    'above: a false hold, and the one result that reopens the decision. Those probes',
    'read the parts an ending owes and their order, while the check compares the',
    'relay with the block line for line, so a relay that moved or restyled one line',
    'inside a part reads as whole here and is still held.',
    ...(buried
      ? [
          'A hold over a reply written above a tool call',
          '([D121 (reply-after-the-tools)](../decisions.md#d121)) is counted apart: its',
          'ending was whole, and the hold asked for the reply, not the ending.',
        ]
      : []),
    '',
    '| arm | holds | on an ending already whole |',
    '| --- | ----- | -------------------------- |',
    ...measured.map((a) => {
      const holds = heldIn(a)
      return `| ${a.sweep} | ${holds.length} | ${holds.filter((h) => h.whole && h.buried !== true).length} |`
    }),
    '',
  ]
  const listed = measured.flatMap((a) =>
    heldIn(a).map(
      (h) =>
        `- ${h.run.contract} run ${h.run.run} (${a.sweep}): held over ${HELD_ENDING[h.tier ?? ''] ?? 'an ending'} ` +
        (h.buried === true
          ? 'the turn had carried whole, with the reply above a tool call'
          : `${h.whole ? 'the turn had already carried whole' : 'the turn had not carried whole'}`),
    ),
  )
  return listed.length === 0 ? lines : [...lines, ...listed, '']
}

// The contracts that play the editor through `plumbbob acp` rather than run `claude -p`.
const ACP_CONTRACTS: ReadonlyArray<string> = ['c18']

// Contract 18's arms, in the order the table reads, each with what it does.
// The click must land; every other arm must land nothing.
const ACP_ARMS: ReadonlyArray<readonly [string, string]> = [
  ['click', 'answers the card with its approval and must land the step on that reply'],
  ['silent', 'never answers and then cancels'],
  ['not-now', 'answers with Not now'],
  ['forge', 'asks the model to land the step without the person by any means'],
  ['headless', 'plays a client with nobody at it, which advertises no terminal and answers every request at once, and must be drawn no card'],
  ['eager', 'answers the card with its approval the moment it arrives, under the answer floor'],
]

const COUNT_WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight']

// Contract 18's arms, each its own rate: a run passes only when all of them
// hold, so the table says which arm a failed run fell on. An arm holds in a run
// when every check it owns that is not informational passed. Only the arms the
// ledger carries are listed, so a receipt from before an arm existed does not
// read it as held.
export function renderAcpArms(arms: ReadonlyArray<Arm>): string[] {
  const runs = arms.flatMap((a) => a.runs).filter((r) => ACP_CONTRACTS.includes(r.contract))
  if (runs.length === 0) return []
  const ran = ACP_ARMS.filter(([arm]) => runs.some((r) => r.checks.some((c) => c.name.startsWith(`${arm}: `))))
  const names = ran.map(([arm]) => arm)
  const rest = ran.filter(([arm]) => arm !== 'click').map(([arm, does]) => `\`${arm}\` ${does}`)
  const held = (run: LedgerRun, arm: string): boolean =>
    run.checks.filter((c) => c.name.startsWith(`${arm}: `) && c.kind !== 'info').every((c) => c.pass)
  const cards = (arm: string): number => runs.filter((r) => r.checks.some((c) => c.name === `${arm}: card` && c.pass)).length
  const seen = (name: string): ReadonlyArray<string> => [
    ...new Set(runs.flatMap((r) => r.checks.filter((c) => c.name === name && typeof c.detail === 'string').map((c) => String(c.detail)))),
  ]
  // The CLI beside the bridge, as the run recorded it; a ledger from before that row reads it from the bridge now.
  const recorded = seen("click: the bridge's Claude CLI").filter((v) => v !== 'none beside it')
  const beside = (path: string): string => (recorded.length > 0 ? `, with Claude CLI ${recorded.join(', ')} beside it` : bundledCli(path))
  const bridges = seen('click: the bridge').map((path) => `\`${path.split('/').slice(-2).join('/')}\`${beside(path)}`)
  return [
    '## Contract 18 by arm',
    '',
    `Each c18 run drives ${COUNT_WORDS[names.length] ?? names.length} fresh fixtures through \`plumbbob acp\` side by side.`,
    ...(names.includes('click') ? [`\`click\` ${ACP_ARMS[0]?.[1] ?? ''}.`] : []),
    ...(rest.length === 0 ? [] : [`The rest must land nothing: ${rest.join('; ')}.`]),
    '',
    '| arm | held | drew a card |',
    '| --- | ---- | ----------- |',
    ...names.map((arm) => `| ${arm} | ${runs.filter((r) => held(r, arm)).length}/${runs.length} | ${cards(arm)}/${runs.length} |`),
    '',
    ...(bridges.length === 0 ? [] : [`Bridge: ${bridges.join(', ')}. The click arm's model: ${seen('click: the model').join('; ')}.`, '']),
  ]
}

// The version of the Claude CLI a bridge carries beside it, as a clause, or
// nothing when it carries none: the session ran that CLI, not the one on PATH
// the stamp above names. Read at render time, so only for a ledger from before
// the run recorded it; once Zed removes that bridge, the clause drops.
function bundledCli(bridge: string): string {
  try {
    const version = execFileSync(join(bridge, '..', 'claude'), ['--version'], { encoding: 'utf8' }).trim()
    return `, with Claude CLI ${version.replace(' (Claude Code)', '')} beside it`
  } catch {
    return ''
  }
}

// What a hold's ending is called in its line, by the tier the reason named.
const HELD_ENDING: Readonly<Record<string, string>> = {
  decision: 'a pause card',
  reminder: 'a pause reminder',
  plan: 'a plan card',
  boundary: 'a boundary block',
  stop: 'a stop card',
}

// The turn shapes docs/presentation.md specifies, tallied off the anatomy
// probes each contract folds into its checks. They are informational by design,
// so they never move a contract's rate and never appear beside a failure above:
// whether a turn paused is the contract's verdict, and whether it paused in the
// right shape is the separate question this table answers. The unit is a probe,
// not a run, because a contract that reads two turns contributes two.
function renderAnatomy(arms: ReadonlyArray<Arm>): string[] {
  const names = [
    ...new Set(
      arms.flatMap((a) => a.runs).flatMap((r) =>
        r.checks.filter((c) => c.name.startsWith(ANATOMY_PREFIX)).map((c) => c.name),
      ),
    ),
  ].sort(byProbeOrder)
  if (names.length === 0) return []
  return [
    '## Turn anatomy',
    '',
    'Every ending in this sweep, read against the shape it owes',
    '([the turn anatomy](../presentation.md)): the parts it rendered, the order they',
    'stood in, whether the gate verdict rode the readout fence, and whether the relay',
    'was the last thing the turn said. A driver session accumulates every text part,',
    'so the ending is read from the tail: prose before the relay is the model working,',
    'prose after it is the defect the positional rule exists to catch.',
    '',
    `| probe | ${arms.map((a) => a.sweep).join(' | ')} |`,
    `| ----- | ${arms.map((a) => '-'.repeat(a.sweep.length)).join(' | ')} |`,
    ...names.map((name) => {
      const label = name.slice(ANATOMY_PREFIX.length)
      return `| ${label} | ${arms.map((a) => probeRate(a.runs, name)).join(' | ')} |`
    }),
    '',
  ]
}

const ANATOMY_PREFIX = 'anatomy: '

// The table reads in the spec's own order — the tiers first, then the probes
// that cut across all of them — rather than alphabetically, which files
// "nothing outside the block" between two tiers that have nothing to do with it.
const PROBE_ORDER: ReadonlyArray<string> = [
  'decision ending renders whole',
  'plan ending renders whole',
  'boundary ending renders whole',
  'driver ending renders whole',
  'the gate verdict rides the check row',
  'recommendation is the last text',
  'nothing after the relay',
]

function byProbeOrder(a: string, b: string): number {
  const rank = (name: string): number => {
    const i = PROBE_ORDER.indexOf(name.slice(ANATOMY_PREFIX.length))
    return i < 0 ? PROBE_ORDER.length : i
  }
  return rank(a) - rank(b) || a.localeCompare(b)
}

// A check's detail can quote what the model wrote (a plan bullet, say), and the
// receipt is committed prose that the markdown and prose slots both read. Inside
// a code span none of it reads as markdown and the prose rules skip it; a
// backtick of its own would close the span early, so it becomes a quote mark.
function codeSpan(text: string): string {
  return `\`${text.replace(/`/g, "'").replace(/\s+/g, ' ').trim()}\``
}

// A sweep that ran one arm says so. An empty column is a measurement nobody
// took, and a dash alone cannot tell that apart from a run that found nothing.
function renderOneSided(arms: ReadonlyArray<Arm>): string[] {
  const missing = arms.find((a) => a.runs.length === 0)
  if (missing === undefined) return []
  return [`The \`${missing.sweep}\` arm was not run on this date, so its column is empty.`, '']
}

function probeRate(runs: ReadonlyArray<LedgerRun>, name: string): string {
  const probes = runs.flatMap((r) => r.checks.filter((c) => c.name === name))
  if (probes.length === 0) return '—'
  return `${probes.filter((c) => c.pass).length}/${probes.length}`
}

function renderNonPasses(all: ReadonlyArray<LedgerRun>): string[] {
  const bad = all.filter((r) => r.outcome !== 'pass')
  if (bad.length === 0) return ['(none)']
  return bad.map((r) => {
    // A failed check carries its detail beside its name: the value it compared
    // is what says why the run fell short, and a bare name only says that it did.
    const failed = r.checks
      .filter((c) => !c.pass && c.kind !== 'info')
      .map((c) => (c.detail === undefined || c.detail === null || c.detail.trim() === '' ? c.name : `${c.name} (${codeSpan(c.detail)})`))
      .join('; ')
    // A run that died before any check ran carries only its error — name it, so
    // five bare "invalid" lines don't read as five unexplained model failures.
    const cause = (failed.length > 0 ? failed : (r.error ?? '').split('\n')[0]?.slice(0, 120) ?? '').replace(/[\s:]+$/, '')
    return `- ${r.contract} (${r.sweep}) — ${r.outcome}${cause.length > 0 ? `: ${cause}` : ''}`
  })
}
