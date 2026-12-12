// The .plumbbob/ sidecar: plumbbob's control directory beside the code. Control
// state lives in flat files (bare numbers, plain path lists, one-line markers) so
// shell hooks can read it with a grep and no markdown parsing. Functional and
// procedural, node builtins only.
//
// Two planes share the directory: the tracked ARTIFACT plane (settings.json and
// each build's `builds/<slug>/` folder: intent, build-log, checkpoints, report,
// and the `reach.json` atis answered into when it is on PATH),
// which rides its branch into the PR, and the git-excluded CONTROL plane (STATE,
// the personal settings overlay, the turn ledger, and each build's in-flight
// markers), which stays per-worktree and never commits.
//
// STATE is the session sentinel AND the active-build cursor: its EXISTENCE means
// "a session is active", and its CONTENT names the build that session is on: the
// two reinforce each other (a session is always on some build; the cursor is
// meaningless without a session). Content is empty under --local / no build.
// hasSession stays existence-only; activeBuild reads the content. Homing the
// cursor here (not in settings.local.json) keeps that overlay purely
// human-owned (check/auto): the tool only ever reads it, never rewrites it. The
// phase the dashboard shows (DESIGN/BUILD/SPIKE) is derived, not stored: BUILD ⇔
// a STEP is in flight, SPIKE ⇔ the SPIKE marker is present, otherwise DESIGN.

import { existsSync, readdirSync, readFileSync, writeFileSync, appendFileSync, rmSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { gitPath, ignoredPaths, isIgnored } from './git.ts'

const DIRNAME = '.plumbbob' // the sidecar folder name at the repo root

/**
 * The sidecar root: `<root>/.plumbbob`.
 */
export function sidecarDir(root: string): string {
  return join(root, DIRNAME)
}

/**
 * The tracked artifact plane's root: `.plumbbob/builds/`, one folder per build.
 *
 * Each build owns a self-contained `builds/<slug>/` folder that rides its branch
 * into the PR; intent.md, build-log.md, checkpoints, and report.md live inside it
 * (the in-flight STEP/SEAM/SPIKE markers do too, but stay git-excluded).
 */
function buildsDir(root: string): string {
  return join(root, DIRNAME, 'builds')
}

/**
 * One build's folder: `.plumbbob/builds/<slug>`.
 */
export function buildDir(root: string, slug: string): string {
  return join(buildsDir(root), slug)
}

/**
 * Derive a filesystem-safe slug from a build title.
 *
 * Lowercased, every run of non-alphanumerics collapsed to a single hyphen,
 * trimmed of leading/trailing hyphens. The CLI stays dumb and explicit:
 * collision handling belongs to the caller (`start` refuses an existing slug
 * rather than silently suffixing `-2`, and prepends the `YYYY-MM-DD-` date that
 * keeps `listBuilds`' lexical sort chronological). A title with no alphanumerics
 * yields `''`, which the caller must reject or override.
 */
export function slugify(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/**
 * The Conventional-Commit scope for a build: its slug with the `YYYY-MM-DD-`
 * date prefix `start` prepends stripped off.
 *
 * `2026-07-18-escape-hatch` yields the human-meaningful `escape-hatch`. Null
 * when no build resolves (`--local`, or a slug that is nothing but a date); the
 * caller then omits the `(scope)` segment, which Conventional Commits permit.
 */
export function buildScope(slug: string | null): string | null {
  if (slug === null) {
    return null
  }
  const stripped = slug.replace(/^\d{4}-\d{2}-\d{2}-/, '')
  return stripped.length > 0 ? stripped : null
}

/**
 * Existing build slugs: the directory names under `builds/`, sorted.
 *
 * Empty when `builds/` is absent (a `--local` repo, or before the first tracked
 * `start`).
 */
export function listBuilds(root: string): ReadonlyArray<string> {
  try {
    return readdirSync(buildsDir(root), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
  } catch {
    return []
  }
}

/**
 * Resolve which build a verb acts on: an explicit `--build <slug>` flag → the
 * cursor in STATE → the sole build in `builds/` → null (the caller then refuses
 * with a hint).
 *
 * One-active-per-worktree holds by construction: the cursor is STATE's
 * single-line content, so it can never point at two builds.
 */
export function activeBuild(root: string, flag?: string): string | null {
  if (flag !== undefined && flag.length > 0) return flag
  const cursor = readCursor(root)
  if (cursor !== null) return cursor
  const builds = listBuilds(root)
  return builds.length === 1 ? (builds[0] ?? null) : null
}

/**
 * STATE's content (the active-build cursor) or null when it names no build.
 *
 * Empty means "no build" (--local, or a session whose cursor is unset), so
 * activeBuild falls through to the sole-build rule. The literal value `active`
 * is reserved and reads as unset: a legacy STATE layout wrote it as a bare
 * sentinel (the cursor lived elsewhere then), and treating it as a cursor would
 * send the tool chasing a build named "active". No derived slug collides with it
 * (they carry a YYYY-MM-DD- prefix).
 */
function readCursor(root: string): string | null {
  let content: string
  try {
    content = readFileSync(statePath(root), 'utf8').trim()
  } catch {
    return null
  }
  return content.length > 0 && content !== 'active' ? content : null
}

/**
 * The build a verb should act on, plus its argv with the `--build <slug>` pair
 * stripped.
 *
 * Every verb resolves through this: an explicit `--build <slug>` wins, else the
 * cursor / sole-build fallback of `activeBuild`. `rest` matters because the slug
 * is a bare token: scanning positionals on the raw argv would let it masquerade
 * as a step number or a spike slug, so callers scan `rest` instead.
 */
export function resolveBuild(
  root: string,
  args: ReadonlyArray<string>,
): { readonly build: string | null; readonly rest: ReadonlyArray<string> } {
  const i = args.indexOf('--build')
  if (i === -1) return { build: activeBuild(root), rest: args }
  return { build: activeBuild(root, args[i + 1]), rest: [...args.slice(0, i), ...args.slice(i + 2)] }
}

/**
 * The STATE file: session sentinel and active-build cursor in one.
 */
function statePath(root: string): string {
  return join(root, DIRNAME, 'STATE')
}

/**
 * Where a build's artifacts and in-flight markers live: the `builds/<slug>/`
 * folder for the resolved build, else the flat sidecar root.
 *
 * `slug` is the value the verb already resolved via `resolveBuild`/`activeBuild`;
 * omit it and the dir resolves from the cursor (the default the
 * executor-agnostic path reads lean on). Either way a `null` slug falls back to
 * the flat sidecar root, which covers the `--local` layout and any
 * no-cursor/no-build repo: the path reads stay stable even before a tracked
 * build exists or when a "no active session" guard is about to fire.
 */
function artifactDir(root: string, slug?: string | null): string {
  const resolved = slug === undefined ? activeBuild(root) : slug
  return resolved === null ? sidecarDir(root) : buildDir(root, resolved)
}

/**
 * The resolved build's artifact folder: the `builds/<slug>/` dir for the active
 * build (or the flat sidecar root under `--local`/no-cursor).
 *
 * Public so the plan-approval commit can stage exactly this build's scaffold and
 * nothing else; `slug` follows the same resolution as the path helpers above.
 */
export function buildFolder(root: string, slug?: string | null): string {
  return artifactDir(root, slug)
}

/**
 * Whether git ignores the build folder here, by the repo's own `.gitignore` or
 * by a `.plumbbob/` line in info/exclude (`--local`): the probe `checkpoint
 * --plan` acts on, since an ignored folder lands its plan commit record-only.
 *
 * Best-effort: a probe that throws (a fatal `git check-ignore`) reads as not
 * ignored, so a caller only warning about it stays quiet rather than crashing.
 */
export function buildFolderIgnored(root: string, slug?: string | null): boolean {
  try {
    return isIgnored(root, buildFolder(root, slug))
  } catch {
    return false
  }
}

/**
 * Whether the build's plan has landed: a `plan <sha>` line in its checkpoints
 * ledger, which only `checkpoint --plan` writes. A missing ledger reads as not
 * landed.
 */
export function planCommitted(root: string, slug?: string | null): boolean {
  try {
    return readFileSync(checkpointsPath(root, slug), 'utf8')
      .split('\n')
      .some((line) => line.startsWith('plan '))
  } catch {
    return false
  }
}

/**
 * The SPIKE marker: a single-purpose presence flag, like SEAM/STEP.
 *
 * Written by `spike` on open, removed on `spike done`. Its existence is the one
 * signal the dashboard and the spike gates read to know "a spike is active".
 */
export function spikePath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'SPIKE')
}

/**
 * SEAM: the in-flight step's edit grant: a plain list of the paths the step may
 * touch, one per line, so the hooks read it with a grep and no markdown parsing.
 */
export function seamPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'SEAM')
}

/**
 * Remove the SEAM marker: `abandon` drops the in-flight step's edit grant, the
 * same clear `checkpoint` and `revert` do inline. Homed here so a verb not
 * sanctioned to delete on its own can still return to the boundary; absent is a
 * no-op.
 */
export function clearSeam(root: string, slug?: string | null): void {
  rmSync(seamPath(root, slug), { force: true })
}

/**
 * STEP: the number of the step in flight, a bare number in a flat file.
 */
export function stepPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'STEP')
}

/**
 * Remove the STEP marker alongside SEAM, dropping the build back to the DESIGN
 * boundary; absent is a no-op.
 */
export function clearStep(root: string, slug?: string | null): void {
  rmSync(stepPath(root, slug), { force: true })
}

/**
 * PAUSE: which card the human has already read, so a later `handoff` prints
 * the one line that points back at it instead of the card. It holds a step
 * number once that step's pause card has shown (`2`), or `landed 2` once the
 * boundary step 2 landed on has shown, `landed 2 answered` when that landing
 * answered step 2's pause card.
 *
 * It records that a card showed, never what the card said: a later turn that
 * changes the work is the model's reply, and the card comes back only on
 * request (D110 (reply-after-the-card)). The one thing it keeps of the card
 * is the plan it showed as edited, `2 plan:<hash>`, so a plan edited after
 * the card showed brings the card back with its `plan` row.
 *
 * Before the plan is decided it may hold `plan <hash>`: the plan card has
 * shown and waits for its reply, which a fresh session can only learn from
 * here, and the hash is the plan it showed, so a plan edited since is not
 * approved unread (D171 (plan-reply-on-disk)). `readPause` reads that as no
 * pause.
 */
export function pausePath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'PAUSE')
}

/**
 * A PAUSE stamp: a step whose pause card has shown, or the step whose landing's
 * boundary has. A landing that answered its own pause card, already shown, is
 * `answered`, so a stop card that follows it prints short
 * (D119 (short-stop-after-a-halt)).
 */
export type PauseStamp = {
  readonly kind: 'pause' | 'landed'
  readonly step: number
  readonly answered?: true
  // On a pause whose card showed a plan edit: the hash of the plan it showed.
  readonly plan?: string
}

/**
 * The card PAUSE says has shown, or null when the file is absent or does not
 * parse. A stamp written before D110 (reply-after-the-card) holds a step
 * number and a hash, and reads as that step's pause.
 */
export function readPause(root: string, slug?: string | null): PauseStamp | null {
  try {
    const m = /^(landed )?(\d+)(?:\s+(\S+))?/.exec(readFileSync(pausePath(root, slug), 'utf8').trim())
    if (m === null) {
      return null
    }
    const stamp = { kind: m[1] === undefined ? ('pause' as const) : ('landed' as const), step: Number(m[2]) }
    if (stamp.kind === 'pause') {
      const plan = /^plan:([0-9a-f]+)$/.exec(m[3] ?? '')?.[1]
      return plan === undefined ? stamp : { ...stamp, plan }
    }
    return m[3] === 'answered' ? { ...stamp, answered: true } : stamp
  } catch {
    return null
  }
}

/**
 * Record that a card has shown. Best-effort: a failed write costs one more
 * full card on a later turn, never this turn's output or its exit code.
 */
export function writePause(root: string, slug: string | null | undefined, stamp: PauseStamp): void {
  try {
    const answered = stamp.kind === 'landed' && stamp.answered === true ? ' answered' : ''
    const plan = stamp.kind === 'pause' && stamp.plan !== undefined ? ` plan:${stamp.plan}` : ''
    writeFileSync(pausePath(root, slug), `${stamp.kind === 'landed' ? 'landed ' : ''}${stamp.step}${answered}${plan}\n`)
  } catch {
    // A read-only tree or a vanished build folder: the card still renders.
  }
}

/**
 * What PAUSE keeps of a plan card: the hash of the plan it showed, the hash of
 * the detail file it showed beside it, and the hash of the plan that detail
 * was first shown under. The last two are null on a stamp an older CLI wrote,
 * which kept the plan's hash alone.
 */
export type PlanCardStamp = {
  readonly plan: string
  readonly detail: string | null
  readonly read: string | null
}

/**
 * Record that the plan card has shown while the plan waits for its approval,
 * with the hash of the plan it showed and what dates the cold read beside it.
 * Best-effort, like `writePause`: a failed write leaves the turn hook with no
 * plan beat, never this turn's output or its exit code.
 */
export function writePlanCard(root: string, slug: string | null | undefined, stamp: PlanCardStamp): void {
  try {
    const read = stamp.detail === null || stamp.read === null ? '' : ` ${stamp.detail} ${stamp.read}`
    writeFileSync(pausePath(root, slug), `plan ${stamp.plan}${read}\n`)
  } catch {
    // A read-only tree or a vanished build folder: the card still renders.
  }
}

/**
 * The plan card's stamp, or null when PAUSE does not say the plan card has
 * shown: absent, unreadable, or naming a step's card.
 */
export function readPlanCard(root: string, slug?: string | null): PlanCardStamp | null {
  try {
    const found = /^plan ([0-9a-f]+)(?: ([0-9a-f]+) ([0-9a-f]+))?$/.exec(readFileSync(pausePath(root, slug), 'utf8').trim())
    return found === null ? null : { plan: found[1] ?? '', detail: found[2] ?? null, read: found[3] ?? null }
  } catch {
    return null
  }
}

/**
 * Remove the PAUSE stamp: a revert or an abandon ends the pause it recorded,
 * so the next pause renders whole. Absent is a no-op.
 */
export function clearPause(root: string, slug?: string | null): void {
  rmSync(pausePath(root, slug), { force: true })
}

/**
 * STOP: the stamp of the stop card `handoff --stop` last rendered whole, the
 * range it reviews and the TURN it printed in. While a later render names the
 * same range, handoff prints the one-line reminder, whatever changed since;
 * `plumbbob harvest` records the stop only once a card for the range has shown
 * and a human turn has read it.
 */
export function stopPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'STOP')
}

/**
 * A stop card's stamp: the range it reviews, and the turn it printed in (null
 * with no turn hook).
 */
export type StopStamp = {
  readonly range: number
  readonly turn: number | null
}

/**
 * The stamp of the stop card last rendered, or null when STOP is absent or
 * does not parse. A stamp written before D110 (reply-after-the-card) carries
 * a hash and a digest after the turn, and both are ignored.
 */
export function readStop(root: string, slug?: string | null): StopStamp | null {
  try {
    const m = /^(\d+) (\d+|-)(?:\s|$)/.exec(readFileSync(stopPath(root, slug), 'utf8').trim())
    if (m === null) return null
    return { range: Number(m[1]), turn: m[2] === '-' ? null : Number(m[2]) }
  } catch {
    return null
  }
}

/**
 * Record the stamp of the stop card just printed. Best-effort: a failed write
 * costs one more full card on a later turn, never this turn's output or its
 * exit code.
 */
export function writeStop(root: string, slug: string | null | undefined, stamp: StopStamp): void {
  try {
    writeFileSync(stopPath(root, slug), `${stamp.range} ${stamp.turn ?? '-'}\n`)
  } catch {
    // A read-only tree or a vanished build folder: the card still renders.
  }
}

/**
 * Remove the STOP stamp: the stop's record ends the card it recorded. Absent
 * is a no-op.
 */
export function clearStop(root: string, slug?: string | null): void {
  rmSync(stopPath(root, slug), { force: true })
}

/**
 * The build's `checkpoints` ledger: the recorded SHAs of landed plan and step
 * commits, one line each.
 */
export function checkpointsPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'checkpoints')
}

/**
 * intent.md: the build's plan: steps, seams, decisions, proofs.
 */
export function intentPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'intent.md')
}

/**
 * build-log.md: the human-facing build ledger (the Steps mirror and the Log).
 */
export function buildLogPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'build-log.md')
}

/**
 * report.md: the close-out report, beside intent.md / build-log.md.
 *
 * The finish skill writes it and `finish` commits it with the folder; the
 * tracked build folder is the archive, so the report rides the branch into the
 * PR rather than living in some local-only copy.
 */
export function reportPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'report.md')
}

// --- Spike reports: `spike-NN-<slug>.md` files in the build folder, beside
// report.md. One per spike (an explicit `/plumbbob:spike` or a planned `spike:` step)
// so a build with several forks tells its decision history through the folder
// listing. NN is CLI-allocated (the human never numbers them), zero-padded for a
// stable sort. ---

/**
 * The existing spike-report filenames in the build folder, sorted.
 *
 * Empty when the folder is absent or holds none.
 */
export function listSpikeReports(root: string, slug?: string | null): ReadonlyArray<string> {
  try {
    return readdirSync(artifactDir(root, slug))
      .filter((name) => /^spike-\d\d-.+\.md$/.test(name))
      .sort()
  } catch {
    return []
  }
}

/**
 * The path for a NEW spike report: the next free zero-padded index and the
 * sanitized spike slug.
 *
 * One past the highest existing NN, so a gap never reallocates a number. Pure
 * allocation: the caller writes the stamped template there.
 */
export function nextSpikeReportPath(root: string, slug: string | null, spikeSlug: string): string {
  const used = listSpikeReports(root, slug).map((name) => Number(name.slice('spike-'.length, 'spike-'.length + 2)))
  const next = (used.length > 0 ? Math.max(...used) : 0) + 1
  const nn = String(next).padStart(2, '0')
  return join(artifactDir(root, slug), `spike-${nn}-${spikeSlug}.md`)
}

/**
 * handoff.json: the agent-run ledger.
 *
 * Each `agent run` appends its validated envelope here so a later invocation can
 * thread earlier results into the next call's `context[]`: the CLI itself is
 * memoryless between runs, and the file survives context-window compaction where
 * inline stdout does not. It is in-flight control state like STEP/SEAM:
 * untracked (excludeControl), scoped to the current step, cleared when the step
 * checkpoints (`clearHandoff`).
 */
export function handoffPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'handoff.json')
}

/**
 * One handoff entry: the agent's name, the slot it ran in, the step number, and
 * its validated envelope: enough for a reading skill to know which earlier run
 * produced which result. `envelope` is the same object `agent run` re-emits on
 * stdout; the shape is intentionally loose here (the sidecar is a single writer
 * and never re-validates its own ledger).
 */
export type HandoffEntry = {
  readonly agent: string
  readonly mode: string
  readonly step: number
  readonly envelope: unknown
}

/**
 * Append one entry to the build's handoff.json.
 *
 * Creates the file (as a JSON array) when absent and tolerates a malformed
 * existing file by starting fresh: a corrupt ledger must never wedge a run.
 * Pretty-printed so it stays readable.
 */
export function appendHandoff(root: string, slug: string | null | undefined, entry: HandoffEntry): void {
  const path = handoffPath(root, slug)
  let entries: unknown[] = []
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    if (Array.isArray(parsed)) entries = parsed
  } catch {
    entries = []
  }
  entries.push(entry)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(entries, null, 2)}\n`)
}

/**
 * Remove the build's handoff.json: the step-scoped ledger clears when the step
 * checkpoints, the same beat that clears STEP/SEAM.
 *
 * An absent file is a no-op (`force`).
 */
export function clearHandoff(root: string, slug?: string | null): void {
  rmSync(handoffPath(root, slug), { force: true })
}

/**
 * One step's evidence folder: `builds/<slug>/evidence/<n>/`, where an agent
 * saves what it wants the person to look at (a screenshot, a trace) and names
 * it in its envelope's `evidence[]`.
 *
 * It is the one place under `.plumbbob/` an agent writes, and git never sees
 * it (excludeControl): the files stay in this worktree for as long as the
 * person keeps them, and the build log keeps each path and caption. Nothing in
 * plumbbob makes the folder or removes it; the agent makes it when it has
 * something to show.
 */
export function evidenceDir(root: string, slug: string | null | undefined, step: number): string {
  return join(artifactDir(root, slug), 'evidence', String(step))
}

/** One piece of evidence as the handoff ledger holds it: the file's repo-relative path and its caption. */
export type ShownEvidence = { readonly path: string; readonly caption: string }

/**
 * The evidence the agents run against `step` have shown so far, read from the
 * handoff ledger in the order it arrived.
 *
 * `agent run` writes only the entries it kept, so nothing is judged again
 * here. A path shown twice (an agent run again) is listed once, with the
 * caption it carried last. A ledger that is absent, malformed, or holds no
 * evidence for the step reads as none.
 */
export function readEvidence(root: string, slug: string | null | undefined, step: number): ReadonlyArray<ShownEvidence> {
  let entries: unknown
  try {
    entries = JSON.parse(readFileSync(handoffPath(root, slug), 'utf8')) as unknown
  } catch {
    return []
  }
  if (!Array.isArray(entries)) return []
  const shown = new Map<string, ShownEvidence>()
  for (const entry of entries as ReadonlyArray<{ step?: unknown; envelope?: { evidence?: unknown } } | null>) {
    const evidence = entry?.step === step ? entry.envelope?.evidence : undefined
    if (!Array.isArray(evidence)) continue
    for (const item of evidence as ReadonlyArray<{ path?: unknown; caption?: unknown } | null>) {
      if (typeof item?.path === 'string' && typeof item.caption === 'string') {
        shown.set(item.path, { path: item.path, caption: item.caption })
      }
    }
  }
  return [...shown.values()]
}

// --- The detail plane: `.plumbbob/detail.md`, one flat per-session file holding
// the in-flight step's full detail. The model overwrites it before every pause
// (the recap first, then numbered sections matching the highlights); checkpoint
// records it beneath the step's dated line in the build-log's Log and then
// clears it, so the durable archive is the tracked ledger and no stale detail
// piles up. Flat like STATE/TURN, not per-build: a session drives one build at
// a time, and a past step's expansion reads the ledger, never this file. ---

/**
 * detail.md: the in-flight step's full detail, at the flat sidecar root.
 */
export function detailPath(root: string): string {
  return join(root, DIRNAME, 'detail.md')
}

/**
 * Clear detail.md once checkpoint has recorded it in the Log; absent is a
 * no-op.
 *
 * The rmSync lives here with the sidecar's other deletions, the same home
 * clearHandoff and clearTick keep.
 */
export function clearDetail(root: string): void {
  rmSync(detailPath(root), { force: true })
}

// --- Per-build stats: the build's own receipt. One tracked stats.json beside
// checkpoints: it rides the branch, because the numbers are the record's
// evidence. Keyed by step number; accrued at the beats the CLI already owns
// (build stamps startedAt, checkpoint bumps/lands, revert bumps). Single-writer
// and malformed-tolerant like handoff.json: a corrupt file starts fresh, and no
// helper here may ever wedge the verb that called it. ---

export type StepStats = {
  readonly redChecks?: number
  readonly redProofs?: number
  readonly driftWarnings?: number
  readonly planEdits?: number
  readonly reverts?: number
  readonly abandons?: number
  readonly startedAt?: string
  readonly landedAt?: string
}

export type BuildStats = Readonly<Record<string, StepStats>>

/**
 * stats.json: the per-build stats receipt, beside checkpoints.
 */
export function statsPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'stats.json')
}

/**
 * The whole stats file, or {} when absent or corrupt: malformed contributes
 * nothing.
 */
export function readStats(root: string, slug?: string | null): BuildStats {
  try {
    const parsed = JSON.parse(readFileSync(statsPath(root, slug), 'utf8')) as unknown
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed) ? (parsed as BuildStats) : {}
  } catch {
    return {}
  }
}

/**
 * Increment one counter on one step.
 *
 * Best-effort by contract: a failed write is swallowed; the stats are a
 * receipt, never a gate on the verb that accrues them.
 */
export function bumpStepStat(
  root: string,
  slug: string | null | undefined,
  step: number,
  key: 'redChecks' | 'redProofs' | 'driftWarnings' | 'planEdits' | 'reverts' | 'abandons',
): void {
  patchStepStat(root, slug, step, (current) => ({ [key]: (current[key] ?? 0) + 1 }))
}

/**
 * Stamp one timestamp on one step: startedAt at `build <n>`, landedAt at
 * checkpoint.
 *
 * Same best-effort contract as bumpStepStat.
 */
export function stampStepStat(
  root: string,
  slug: string | null | undefined,
  step: number,
  key: 'startedAt' | 'landedAt',
  value: string,
): void {
  patchStepStat(root, slug, step, () => ({ [key]: value }))
}

/**
 * Read-modify-write one step's stats entry, swallowing any failure.
 *
 * The catch is deliberate: the stats are a receipt, and a failed write must
 * never wedge the build/checkpoint/revert verb that accrued it.
 */
function patchStepStat(
  root: string,
  slug: string | null | undefined,
  step: number,
  patch: (current: StepStats) => Partial<StepStats>,
): void {
  try {
    const stats = readStats(root, slug)
    const current = stats[String(step)] ?? {}
    const next = { ...stats, [String(step)]: { ...current, ...patch(current) } }
    const path = statsPath(root, slug)
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, `${JSON.stringify(next, null, 2)}\n`)
  } catch {
    // Best-effort receipt: never wedge build/checkpoint/revert over it.
  }
}

/**
 * A session exists iff STATE exists.
 *
 * Deleting STATE (at finish) is what flips the repo back to "no session": the
 * file is the single source of truth for "is there a session". `start` calls
 * beginSession; `finish` removes the file. Existence is the whole session
 * signal; STATE's content is a separate axis (the cursor).
 */
export function hasSession(root: string): boolean {
  return existsSync(statePath(root))
}

/**
 * Open the session and point its cursor at `slug`.
 *
 * Null under --local / no build, which leaves STATE present but empty so
 * activeBuild falls through to the sole-build rule. `finish` removes the file,
 * closing the session and clearing the cursor in one delete.
 */
export function beginSession(root: string, slug: string | null = null): void {
  writeCursor(root, slug)
}

/**
 * Re-point the cursor at an existing build (`use`): a plain content rewrite
 * that leaves the session sentinel (STATE's existence) intact.
 *
 * Callers guard hasSession first, so this never resurrects a finished session.
 */
export function setActiveBuild(root: string, slug: string): void {
  writeCursor(root, slug)
}

/**
 * Write STATE's content: empty for no build, else the slug plus newline.
 */
function writeCursor(root: string, slug: string | null): void {
  writeFileSync(statePath(root), slug === null ? '' : `${slug}\n`)
}

/**
 * True while a spike is open: the SPIKE marker exists (content is irrelevant).
 */
export function inSpike(root: string, slug?: string | null): boolean {
  return existsSync(spikePath(root, slug))
}

/**
 * Drop the SPIKE marker: existence is the whole signal.
 */
export function markSpike(root: string, slug?: string | null): void {
  writeFileSync(spikePath(root, slug), 'active\n')
}

/**
 * Remove the SPIKE marker (`spike done`); absent is a no-op.
 */
export function clearSpike(root: string, slug?: string | null): void {
  rmSync(spikePath(root, slug), { force: true })
}

// --- The turn ledger: the checkpoint latch's inputs. `.plumbbob/TURN` is a count
// of human prompts the model never writes, with a one-turn `.plumbbob/GRANT`
// beside it: both flat, per-worktree control (never per-build, never committed).
// `plumbbob turn` (the UserPromptSubmit hook) ticks TURN once per human prompt
// and rewrites GRANT from the literal prompt; the checkpoint latch reads them to
// refuse a land until a human turn has intervened since the step was entered.
// A background job's notice reaches the same hook and ticks neither; PROMPT,
// beside them, records the id of the last prompt the hook saw, so the hook can
// tell a notice folded into the running turn from one that starts its own.
// Kept in the sidecar so the lone GRANT `rmSync` stays where deletions of control
// state are allowed. ---

/**
 * TURN: the human-turn count the UserPromptSubmit hook maintains.
 */
export function turnPath(root: string): string {
  return join(root, DIRNAME, 'TURN')
}

/**
 * GRANT: the one-turn self-approval minted from the human's literal prompt.
 */
export function grantPath(root: string): string {
  return join(root, DIRNAME, 'GRANT')
}

/**
 * Rewrite (or clear) the one-turn GRANT: a non-null value is the minted grant
 * (`auto` | `steps <list>`), null clears it.
 *
 * The turn hook calls this on every human prompt (minted on a match, cleared
 * otherwise) so a grant lives exactly one turn by construction. Pairing the
 * write with its delete here means a grant can never half-persist, and the
 * delete lives where deletions belong.
 */
export function setGrant(root: string, grant: string | null): void {
  if (grant === null) {
    rmSync(grantPath(root), { force: true })
  } else {
    writeFileSync(grantPath(root), `${grant}\n`)
  }
}

/**
 * RUN: the range a `/plumbbob:run` the human typed is landing, written beside
 * GRANT by the turn hook so the checkpoint that completes the range knows a
 * run landed it. The latch never reads it.
 */
export function runPath(root: string): string {
  return join(root, DIRNAME, 'RUN')
}

/**
 * The range number the RUN mark names, or null when the mark is absent or
 * holds anything but a positive number.
 */
export function readRun(root: string): number | null {
  try {
    const n = Number(readFileSync(runPath(root), 'utf8').trim())
    return Number.isSafeInteger(n) && n > 0 ? n : null
  } catch {
    return null
  }
}

/**
 * Rewrite (or clear) the RUN mark: a range number marks that range's run,
 * null clears it. The turn hook calls this on every typed prompt, beside
 * `setGrant`, and the delete lives here with the grant's.
 */
export function setRun(root: string, item: number | null): void {
  if (item === null) {
    rmSync(runPath(root), { force: true })
  } else {
    writeFileSync(runPath(root), `${item}\n`)
  }
}

/** The skills whose typed invocation the turn hook records for `status --typed`. */
export type TypedSkill = 'build' | 'run'

/**
 * INVOKED: what the person typed after `/plumbbob:build` or `/plumbbob:run`
 * this turn, as the turn hook read it from the prompt.
 */
function invokedPath(root: string): string {
  return join(root, DIRNAME, 'INVOKED')
}

/**
 * Record a typed build or run with the TURN it was typed in, or clear the
 * record for any other prompt. The skills read it through `status --typed`, so
 * the person's text reaches the CLI from this file and never through a shell
 * line, where a backtick, a quote or a dollar sign in it would break the
 * command. Best-effort: a record that cannot be written costs only the
 * dashboard's repointing.
 */
export function noteInvoked(root: string, typed: { readonly skill: TypedSkill; readonly args: string } | null, turn: number): void {
  try {
    if (typed === null) {
      rmSync(invokedPath(root), { force: true })
    } else {
      writeFileSync(invokedPath(root), `${turn} ${typed.skill}\n${typed.args}\n`)
    }
  } catch {
    // A read-only tree: status falls back to the plan's own suggestion.
  }
}

/**
 * The text typed after a skill's command this turn, or null when the record is
 * absent, is another skill's, or was written in an earlier turn.
 */
export function readInvoked(root: string, skill: TypedSkill): string | null {
  try {
    const raw = readFileSync(invokedPath(root), 'utf8')
    const cut = raw.indexOf('\n')
    const [turn, named] = (cut === -1 ? raw : raw.slice(0, cut)).split(' ')
    if (named !== skill || Number(turn) !== readTurn(root)) return null
    return cut === -1 ? '' : raw.slice(cut + 1).trim()
  } catch {
    return null
  }
}

/**
 * PROMPT: the id of the last prompt the turn hook saw, typed or not.
 */
export function promptPath(root: string): string {
  return join(root, DIRNAME, 'PROMPT')
}

/**
 * The id of the last prompt the turn hook saw, or null when none is recorded.
 *
 * A notice the harness folds into a running turn arrives under that turn's id,
 * where one that starts a turn of its own arrives under a fresh one, so the
 * hook compares a notice's id against this one to tell the two apart.
 */
export function readPrompt(root: string): string | null {
  try {
    const id = readFileSync(promptPath(root), 'utf8').trim()
    return id === '' ? null : id
  } catch {
    return null
  }
}

/**
 * Record the id of the prompt the hook just saw, or clear the record when the
 * payload carried none, so a stale id can never make a later notice look as
 * though it joined the running turn.
 */
export function notePrompt(root: string, id: string | null): void {
  if (id === null) {
    rmSync(promptPath(root), { force: true })
  } else {
    writeFileSync(promptPath(root), `${id}\n`)
  }
}

/**
 * TICK: the per-build entry stamp: the TURN value recorded when work was
 * entered (`build <n>` for a step, `start` for the plan), cleared when
 * `checkpoint` lands.
 *
 * The checkpoint latch compares TURN against it to know whether a human turn
 * intervened across the entry→checkpoint span.
 */
export function tickPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'TICK')
}

/**
 * Stamp TICK with the current TURN.
 *
 * Stamped only when TURN holds a readable count: a host with no hooks never
 * grows a ledger, so the latch stays dormant there instead of wedging.
 */
export function stampTick(root: string, slug?: string | null): void {
  const turn = readTurn(root)
  if (turn === null) return
  writeFileSync(tickPath(root, slug), `${turn}\n`)
}

/**
 * Consume the entry stamp: `checkpoint` clears it when a step (or the plan)
 * lands, the same beat that clears STEP/SEAM/handoff.
 *
 * Absent is a no-op; the rmSync lives here with the sidecar's other deletions.
 */
export function clearTick(root: string, slug?: string | null): void {
  rmSync(tickPath(root, slug), { force: true })
}

// --- The plan mark: `builds/<slug>/MARK`, the plan as the CLI last knew it to
// be sanctioned. A snapshot of intent.md's text under the TURN it was taken in
// and the step whose entry settled it, so a later read can say whether the
// plan changed since, show the change, and tell whether a human turn stood
// between the two. Written when a build starts, when the plan lands, after
// each of the CLI's own writes to intent.md, at a step's entry, and at a typed
// prompt, which also notes the plan the human typed over when it differs from
// the snapshot. In-flight control like TICK: untracked, per-worktree, cleared
// at finish. ---

/**
 * MARK: the plan as the CLI last knew it sanctioned, beside TICK.
 */
export function markPath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'MARK')
}

/**
 * The plan mark: the snapshot of intent.md, the turn it was taken in (null
 * with no turn hook), and the step whose entry settled it (null when a start,
 * a plan commit, a landing, or a typed prompt took it). `seen` is the hash of
 * the plan as it stood at the human's last typed prompt, kept only while that
 * plan differs from the snapshot: the edit a person has typed over.
 */
export type PlanMark = {
  readonly turn: number | null
  readonly step: number | null
  readonly text: string
  readonly seen?: string
}

/**
 * The plan mark, or null when MARK is absent or its header does not parse: a
 * build started before the mark existed has none, and a mark that cannot be
 * read is no mark.
 */
export function readMark(root: string, slug?: string | null): PlanMark | null {
  let raw: string
  try {
    raw = readFileSync(markPath(root, slug), 'utf8')
  } catch {
    return null
  }
  const m = /^turn (\d+|-)\nstep (\d+|-)\n(?:seen ([0-9a-f]+)\n)?\n/.exec(raw)
  if (m === null) return null
  return {
    turn: m[1] === '-' ? null : Number(m[1]),
    step: m[2] === '-' ? null : Number(m[2]),
    text: raw.slice(m[0].length),
    ...(m[3] === undefined ? {} : { seen: m[3] }),
  }
}

/**
 * Write the plan mark: a `turn N` line, a `step K` line, a `seen <hash>` line
 * when it carries one, a blank line, then the snapshot byte for byte.
 *
 * Best-effort: a failed write leaves the older mark, or none, and a plan that
 * then reads as edited is shown to the person rather than lost.
 */
export function writeMark(root: string, slug: string | null | undefined, mark: PlanMark): void {
  try {
    const seen = mark.seen === undefined ? '' : `seen ${mark.seen}\n`
    writeFileSync(markPath(root, slug), `turn ${mark.turn ?? '-'}\nstep ${mark.step ?? '-'}\n${seen}\n${mark.text}`)
  } catch {
    // A read-only tree or a vanished build folder: the verb goes on.
  }
}

/**
 * Remove the plan mark: `finish` clears it with the build's other in-flight
 * control files. Absent is a no-op.
 */
export function clearMark(root: string, slug?: string | null): void {
  rmSync(markPath(root, slug), { force: true })
}

// --- The run's plan base: `builds/<slug>/BASE`, the plan as it stood when the
// human typed a grant that allows plan edits (`--plan-edits`). Its presence
// under the turn it names is the allowance; its snapshot is what the next
// card measures the run's edits against. In-flight control like MARK:
// untracked, per-worktree, dropped once a card has shown it and the human has
// typed again, and cleared at finish. ---

/**
 * BASE: the plan as it stood when a grant allowing plan edits was typed.
 */
export function basePath(root: string, slug?: string | null): string {
  return join(artifactDir(root, slug), 'BASE')
}

/**
 * The run's plan base: the turn the grant was typed in, the steps that have
 * landed a plan edit under it, whether the CLI's own `order` or `defer` wrote
 * the plan during the run, whether a card has shown the run's edits, the
 * snapshot of intent.md taken at that prompt, and, once the allowance has
 * ended, the plan as it stood then, so a later edit is never read as the
 * run's.
 */
export type PlanBase = {
  readonly turn: number
  readonly steps: ReadonlyArray<number>
  readonly cli: boolean
  readonly shown: boolean
  readonly text: string
  readonly after?: string
}

/**
 * The run's plan base, or null when BASE is absent or its header does not
 * parse: no base is no allowance.
 */
export function readBase(root: string, slug?: string | null): PlanBase | null {
  let raw: string
  try {
    raw = readFileSync(basePath(root, slug), 'utf8')
  } catch {
    return null
  }
  const m = /^turn (\d+)\nsteps ([\d,]*|-)\ncli (yes|no)\nshown (yes|no)\nfrozen (\d+|-)\n\n/.exec(raw)
  if (m === null) return null
  const listed = m[2] === '-' || m[2] === '' ? [] : (m[2] ?? '').split(',').map(Number)
  const body = raw.slice(m[0].length)
  const cut = m[5] === '-' ? null : Number(m[5])
  return {
    turn: Number(m[1]),
    steps: listed,
    cli: m[3] === 'yes',
    shown: m[4] === 'yes',
    text: cut === null ? body : body.slice(0, cut),
    ...(cut === null ? {} : { after: body.slice(cut) }),
  }
}

/**
 * Write the run's plan base: a `turn N` line, a `steps` line, a `cli` line, a
 * `shown` line, a `frozen` line giving the snapshot's length when a second
 * text follows it, a blank line, then the snapshot byte for byte and the
 * frozen plan after it. Best-effort, like the mark: a failed write leaves no
 * allowance, which is the strict reading.
 */
export function writeBase(root: string, slug: string | null | undefined, base: PlanBase): void {
  try {
    const steps = base.steps.length === 0 ? '-' : base.steps.join(',')
    const frozen = base.after === undefined ? '-' : String(base.text.length)
    const head = `turn ${base.turn}\nsteps ${steps}\ncli ${base.cli ? 'yes' : 'no'}\nshown ${base.shown ? 'yes' : 'no'}\nfrozen ${frozen}\n\n`
    writeFileSync(basePath(root, slug), `${head}${base.text}${base.after ?? ''}`)
  } catch {
    // A read-only tree or a vanished build folder: the run stays strict.
  }
}

/**
 * Remove the run's plan base. Absent is a no-op.
 */
export function clearBase(root: string, slug?: string | null): void {
  rmSync(basePath(root, slug), { force: true })
}

/**
 * The variable `plumbbob acp` sets on the agent it runs, saying the turn hook
 * is live in that session. Only a host with the hook should hold a ledger: one
 * that never ticks would refuse every checkpoint.
 */
export const TURN_HOOK_ENV = 'PLUMBBOB_TURN_HOOK'

/**
 * Start the turn ledger at 0 when the host says its turn hook is live and no
 * ledger exists yet. Under `plumbbob acp` the prompt that opens a build runs
 * before `.plumbbob/` exists, so the hook had nothing to count, and the plan
 * card that turn prints would be written with no ledger behind it. Seeded at
 * 0, the card is recorded in this turn, the proxy can draw its buttons, and
 * the plan's commit waits for the person's next turn.
 */
export function seedTurn(root: string): void {
  if (process.env[TURN_HOOK_ENV] !== '1' || readTurn(root) !== null) return
  try {
    writeFileSync(turnPath(root), '0\n')
  } catch {
    // A read-only tree: the ledger stays dormant, as on a host with no hook.
  }
}

/**
 * The TURN count, or null when the ledger is absent or unreadable.
 *
 * Absence is the "dormant" signal stampTick keys off and the doctor latch probe
 * reports: never an error.
 */
export function readTurn(root: string): number | null {
  try {
    const n = Number.parseInt(readFileSync(turnPath(root), 'utf8').trim(), 10)
    return Number.isFinite(n) && n >= 0 ? n : null
  } catch {
    return null
  }
}

// --- The relay record: `.plumbbob/RELAY`, the ending the CLI printed last, so a
// Stop hook can check that the turn closed on it. The verb that prints an
// ending records it here: it knows what it printed, where a hook scraping
// stdout would have to guess which command ran. Flat like TURN, because the
// turn it is checked against is the session's, not a build's. A later ending
// overwrites an earlier one, so a turn is judged by the last thing it printed. ---

// The tiers of docs/presentation.md, which decide how a turn has to carry an
// ending: a decision ending closes the turn, an orientation ending appears in
// it, and a driver ending is recorded only so that the last ending wins.
const RELAY_TIERS = ['decision', 'orientation', 'driver'] as const

// Which ending printed: handoff's nine forms first, then one per transition.
// It is what the check's reason names when the ending went missing.
const RELAY_RENDERS = [
  'card',
  'reminder',
  'stop',
  'stop-reminder',
  'plan',
  'boundary',
  'pointer',
  'driver',
  'harvest-card',
  'checkpoint',
  'plan-commit',
  'park',
  'defer',
  'revert',
  'abandon',
  'spike-open',
  'spike-report',
  'spike-done',
  'use',
  'order',
  'harvest',
  'finish',
  'start',
  'setup',
] as const

/** The tier an ending belongs to. */
export type RelayTier = (typeof RELAY_TIERS)[number]

/** Which ending printed. */
export type RelayRender = (typeof RELAY_RENDERS)[number]

/** One ending as a verb printed it: its tier, its render, and the text itself. */
export type Relay = {
  readonly tier: RelayTier
  readonly render: RelayRender
  // The command that prints a decision ending again, for a retry to run
  // (`plumbbob handoff --full`). A stored decision ending goes stale once the
  // model keeps working, so the retry reprints it; an orientation or driver
  // ending reports something already done, so it has none.
  readonly command?: string
  // The stop card a run's boundary still owes: set by the checkpoint that
  // completes the range a `RUN` mark names, and gone once `handoff --stop`
  // records the card in its place.
  readonly owes?: Owed
  // Exactly what went to stdout, trailing blank line included.
  readonly text: string
}

/** The stop card a boundary owes: the range and the plan's count of them, and the step whose landing completed it. */
export type Owed = { readonly range: number; readonly count: number; readonly step: number }

/**
 * A recorded ending, stamped with the TURN it printed in, and with the TURN
 * the check held open over it, once it has.
 */
export type RelayRecord = Relay & { readonly turn: number; readonly held?: number }

/**
 * RELAY: the ending the CLI printed last, at the flat sidecar root.
 */
export function relayPath(root: string): string {
  return join(root, DIRNAME, 'RELAY')
}

/**
 * Record an ending in RELAY, stamped with the current TURN: a header of
 * `key value` lines, a blank line, then the text exactly as it printed.
 *
 * Written only while TURN holds a count, the same dormancy `stampTick` keeps: a
 * host with no turn hook has no turn to check the ending against. Best-effort
 * by contract, since the ending has already reached stdout and a failed record
 * must not change it or the exit code.
 */
export function writeRelay(root: string, relay: Relay): void {
  const turn = readTurn(root)
  if (turn === null) return
  // A hold the check already spent on this turn survives the ending the retry
  // reprints, or a turn whose retry missed again would be held a second time.
  const held = readRelay(root)?.held === turn ? { held: turn } : {}
  try {
    writeFileSync(relayPath(root), formatRelay({ ...relay, turn, ...held }))
  } catch {
    // A read-only tree or a directory in the way: the ending already printed.
  }
}

/**
 * Drop the recorded ending, so the `Stop` check has nothing to judge until a
 * verb prints another.
 *
 * The turn hook calls this when a background job's notice starts a turn of its
 * own. The ending was judged when its own turn ended, and a notice leaves TURN
 * where it was, so without this the notice's turn would read as the one that
 * printed the ending and be held open for a card the human has already read.
 */
export function clearRelay(root: string): void {
  rmSync(relayPath(root), { force: true })
}

/**
 * Stamp the record with the turn the check held open over it, so the check
 * holds at most once per turn. False when the stamp could not be written, and
 * the check then holds nothing, since a hold it cannot count could repeat.
 */
export function holdRelay(root: string, record: RelayRecord): boolean {
  try {
    writeFileSync(relayPath(root), formatRelay({ ...record, held: record.turn }))
    return true
  } catch {
    return false
  }
}

/** A record as RELAY stores it: the header's `key value` lines, a blank line, then the text. */
function formatRelay(record: RelayRecord): string {
  const header = [`turn ${record.turn}`, `tier ${record.tier}`, `render ${record.render}`]
  if (record.command !== undefined) header.push(`command ${record.command}`)
  if (record.owes !== undefined) {
    header.push(`owes range ${record.owes.range} of ${record.owes.count} after step ${record.owes.step}`)
  }
  if (record.held !== undefined) header.push(`held ${record.held}`)
  return `${header.join('\n')}\n\n${record.text}`
}

/** The `owes` header field read back, or null when it is absent or does not parse. */
function owedOf(field: string | undefined): Owed | null {
  const m = /^range (\d+) of (\d+) after step (\d+)$/.exec(field ?? '')
  return m === null ? null : { range: Number(m[1]), count: Number(m[2]), step: Number(m[3]) }
}

/**
 * The recorded ending, or null when RELAY is absent or its header does not
 * parse: a record the check cannot read is no record.
 */
export function readRelay(root: string): RelayRecord | null {
  let raw: string
  try {
    raw = readFileSync(relayPath(root), 'utf8')
  } catch {
    return null
  }
  const split = raw.indexOf('\n\n')
  if (split === -1) return null
  const fields = new Map<string, string>()
  for (const line of raw.slice(0, split).split('\n')) {
    const space = line.indexOf(' ')
    if (space > 0) fields.set(line.slice(0, space), line.slice(space + 1))
  }
  const turn = count(fields.get('turn'))
  const tier = RELAY_TIERS.find((t) => t === fields.get('tier'))
  const render = RELAY_RENDERS.find((r) => r === fields.get('render'))
  if (turn === null || tier === undefined || render === undefined) return null
  const command = fields.get('command')
  const owes = owedOf(fields.get('owes'))
  const held = count(fields.get('held'))
  return {
    turn,
    tier,
    render,
    ...(command === undefined ? {} : { command }),
    ...(owes === null ? {} : { owes }),
    ...(held === null ? {} : { held }),
    text: raw.slice(split + 2),
  }
}

/** A header field read as a bare count, or null when it is absent or anything else. */
function count(field: string | undefined): number | null {
  return field !== undefined && /^\d+$/.test(field) ? Number(field) : null
}

/**
 * Walk up from `cwd` to the nearest ancestor with an active session (a
 * `.plumbbob/STATE` file), or null when there is none.
 *
 * The turn hook runs on every human prompt in every repo; this is the cheap,
 * git-free probe that keeps it a silent no-op outside a live plumbbob session:
 * filesystem only, never a host sniff.
 */
export function findSessionRoot(cwd: string): string | null {
  let dir = cwd
  let parent = dirname(dir)
  while (dir !== parent) {
    if (hasSession(dir)) return dir
    dir = parent
    parent = dirname(dir)
  }
  return hasSession(dir) ? dir : null
}

/**
 * Append `patterns` to the repo's info/exclude, each at most once.
 *
 * Idempotent: a re-`start` after finish must not double-add. `gitPath` resolves
 * to the *common* gitdir's exclude (the only one git reads) so this works from
 * a linked worktree, whose per-worktree gitdir has no `info/`. info/exclude
 * keeps the exclusion personal machinery, never something imposed on the repo's
 * own tracked ignore file.
 */
function addExcludes(root: string, patterns: ReadonlyArray<string>): ReadonlyArray<string> {
  const exclude = gitPath(root, 'info/exclude')
  mkdirSync(dirname(exclude), { recursive: true })
  let current = ''
  try {
    current = readFileSync(exclude, 'utf8')
  } catch {
    current = ''
  }
  const present = new Set(current.split('\n').map((line) => line.trim()))
  const missing = patterns.filter((pattern) => !present.has(pattern))
  if (missing.length === 0) return missing
  const prefix = current.length > 0 && !current.endsWith('\n') ? '\n' : ''
  appendFileSync(exclude, `${prefix}${missing.join('\n')}\n`)
  return missing
}

/**
 * The control-plane patterns git must never track: one per per-worktree file
 * plumbbob writes, in the order `excludeControl` appends them.
 *
 * `doctor` probes each one to say whether a repo is ready, so a control file
 * added here is one the writer and the reader both learn at once.
 */
const CONTROL_EXCLUDES: ReadonlyArray<string> = [
  `${DIRNAME}/STATE`,
  `${DIRNAME}/settings.local.json`,
  // The turn ledger and its one-turn grant: per-worktree control the model
  // never writes, and never commits.
  `${DIRNAME}/TURN`,
  `${DIRNAME}/GRANT`,
  // The range a typed run is landing, written beside the grant.
  `${DIRNAME}/RUN`,
  // The id of the last prompt the turn hook saw, which tells a notice folded
  // into the running turn from one that starts its own.
  `${DIRNAME}/PROMPT`,
  // What the person typed after a build or a run this turn, for `status --typed`.
  `${DIRNAME}/INVOKED`,
  // The in-flight step's detail file: flat per-session control the model
  // overwrites before every pause. checkpoint records it in the build-log's
  // Log and then clears it, so its archive is the tracked ledger, never this
  // path; excluding it keeps stageAll from ever sweeping it into a step commit.
  `${DIRNAME}/detail.md`,
  // The ending the CLI printed last, for the Stop check: per-worktree
  // control, rewritten by every ending, and never a step commit's to carry.
  `${DIRNAME}/RELAY`,
  `${DIRNAME}/builds/*/STEP`,
  `${DIRNAME}/builds/*/SEAM`,
  `${DIRNAME}/builds/*/SPIKE`,
  // The entry stamp is in-flight control like STEP/SEAM: checkpoint's
  // stageAll must never sweep it into a step commit.
  `${DIRNAME}/builds/*/TICK`,
  // The pause stamp is in-flight control too: which card has shown, so a
  // later handoff prints its one line. It must never ride a step commit.
  `${DIRNAME}/builds/*/PAUSE`,
  // The stop stamp likewise: the range whose card has shown, and the turn it
  // printed in, for the reminder and the record's latch.
  `${DIRNAME}/builds/*/STOP`,
  // The plan mark is a whole copy of intent.md, kept to tell an edit from the
  // plan as it was approved. Tracked, it would ride every step commit twice.
  `${DIRNAME}/builds/*/MARK`,
  // The run's plan base is a second copy of intent.md, as it stood when a
  // grant allowing plan edits was typed.
  `${DIRNAME}/builds/*/BASE`,
  // The agent-run handoff ledger is step-scoped in-flight state, not a
  // tracked artifact: it must never ride a step commit into the PR.
  `${DIRNAME}/builds/*/handoff.json`,
  // What an agent saved for the person to look at. Screenshots would ride
  // every PR and swell the repo, so they stay in the worktree and the build
  // log keeps their paths and captions. The flat form covers a session with no
  // build named.
  `${DIRNAME}/builds/*/evidence/`,
  `${DIRNAME}/evidence/`,
  // The checkride gate writes raw tool output to `.check/`; checkpoint's
  // stageAll must never sweep it into a step commit.
  '.check/',
]

/**
 * Git-exclude the control plane while the artifact plane stays tracked, and
 * return the patterns this call added (none when info/exclude already had them
 * all).
 *
 * With `builds/<slug>/` tracked, only the per-worktree control files are
 * excluded: the session sentinel STATE (whose content is the active-build
 * cursor), the personal settings overlay, the turn ledger, and the in-flight
 * markers inside every build. Everything else under `.plumbbob/` (settings.json,
 * and each build's intent/build-log/checkpoints/report) rides the branch into
 * the PR.
 */
export function excludeControl(root: string): ReadonlyArray<string> {
  return addExcludes(root, CONTROL_EXCLUDES)
}

/**
 * The control-plane patterns git does not ignore yet, in `CONTROL_EXCLUDES`
 * order.
 *
 * Read from git itself rather than from info/exclude, so a repo that ignores
 * the control files its own way (a `.gitignore` line, a global excludes file)
 * reads as covered. A build-scoped pattern is probed through a placeholder
 * build folder, and a directory pattern through a file inside it, since the
 * paths need not exist for git to answer.
 */
export function unignoredControl(root: string): ReadonlyArray<string> {
  const probe = (pattern: string): string => pattern.replace('/*/', '/example/').replace(/\/$/, '/example')
  const ignored = ignoredPaths(root, CONTROL_EXCLUDES.map(probe))
  return CONTROL_EXCLUDES.filter((pattern) => !ignored.has(probe(pattern)))
}

/**
 * `start --local`: opt out of the tracked layout into a fully untracked sidecar:
 * some team repos won't accept tool folders in-tree.
 *
 * Excludes the whole `.plumbbob/` directory.
 */
export function excludeSidecar(root: string): void {
  addExcludes(root, [`${DIRNAME}/`, '.check/'])
}

/**
 * Whether info/exclude already carries `pattern` verbatim.
 *
 * Absent or unreadable reads as "no": the caller's job is to write it, not to
 * fail on a repo that has never been excluded.
 */
function hasExclude(root: string, pattern: string): boolean {
  try {
    return readFileSync(gitPath(root, 'info/exclude'), 'utf8')
      .split('\n')
      .some((line) => line.trim() === pattern)
  } catch {
    return false
  }
}

/**
 * Re-apply the control-plane excludes on the way into a `git add -A`.
 *
 * `start` writes them once, but a plumbbob upgraded mid-build can add a control
 * file the running session's exclude never learned (TICK, GRANT and
 * handoff.json all arrived that way) and checkpoint/finish stage with `-A`,
 * which would sweep the unexcluded file into the commit and ride it into the PR.
 * Idempotent, so the common path is one read and no write.
 *
 * A fully untracked sidecar is already covered by its blanket `.plumbbob/` line;
 * layering the narrow patterns underneath would only add noise, so skip it. That
 * check reads info/exclude rather than the cursor because a null cursor means
 * "`--local` OR no build named", and calling excludeSidecar on the tracked
 * layout would untrack the whole artifact plane.
 */
export function refreshExcludes(root: string): void {
  if (sidecarExcluded(root)) return
  excludeControl(root)
}

/**
 * Whether this clone keeps the whole sidecar untracked: info/exclude carries
 * the blanket `.plumbbob/` line a `start --local` writes.
 */
export function sidecarExcluded(root: string): boolean {
  return hasExclude(root, `${DIRNAME}/`)
}
