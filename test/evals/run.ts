// The eval runner (intent D1/D5): plain node, never vitest — the output unit
// is a pass RATE plus a cost ledger, and `pnpm test` must be structurally
// unable to reach this. Sequential runs (deterministic, rate-limit-friendly).
//
//   node test/evals/run.ts --sweep latched [--contract c1[,c4]] [--n 5] [--model opus] [--date KEY] [--strict]
//   node test/evals/run.ts --report [--date KEY]
//
// The date is the receipt's key, today's UTC date unless `--date` names another:
// a second receipt on a day that already has one takes a suffixed key
// (`2026-10-17-relay`) so its ledgers never mix with the first's.
//
// Outcomes per run: pass (validity holds, every required check passes), fail
// (validity holds, a required check fails), invalid (a validity precondition
// failed, or the run never produced a verdict — counted against the rate,
// itemized). Behavioral results are never retried; infra errors retry once,
// stamped. Every run appends one JSONL line to reports/evals/.

import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { aborted_error, claude_cli_error, provider_auth_error } from 'fascicle'
import { cleanupFixtures } from '../helpers/fixture-repo.ts'
import { CONTRACTS } from './contracts/index.ts'
import type { Contract, ContractResult } from './contracts/contract.ts'
import { openAcpEvalSession } from './helpers/acp-client.ts'
import { EVAL_MODEL, EVAL_N, openSession } from './helpers/driver.ts'
import type { Sweep } from './helpers/plugin.ts'
import { appendRun, RECEIPTS_DIR, renderReport, REPORTS_DIR, stamps } from './helpers/report.ts'

export type Outcome = 'pass' | 'fail' | 'invalid'

export type RunRecord = {
  readonly contract: string
  readonly run: number
  readonly sweep: Sweep
  readonly model: string
  readonly outcome: Outcome
  readonly result: ContractResult | null
  readonly error: string | null
  readonly durationMs: number
  readonly repo: string
  readonly infraRetries: number
}

export function deriveOutcome(result: ContractResult): Outcome {
  if (result.checks.some((c) => c.kind === 'validity' && !c.pass)) return 'invalid'
  return result.checks.some((c) => c.kind === 'required' && !c.pass) ? 'fail' : 'pass'
}

// A precondition every contract shares: the plugin under test must actually load.
// When it GENUINELY doesn't, the model reports the skill absent — "failed to load",
// "isn't on disk" — and then improvises without the guidance we measure, so any checks
// it fails are noise, not a behavioral verdict. That is `invalid`, not `fail`.
//
// We deliberately do NOT trip on a bare "skill invocation errored": that is the EXPECTED
// disable-model-invocation response when a contract's PROMPT names the skill in prose
// (C7_PROMPT's "Use /plumbbob:build …") and the model tries to self-invoke it — the
// skill IS on disk, so it reads SKILL.md and follows it (still asks for --auto by name).
// Gating that benign fallback voided every valid c7 run (the 2026-07-18 delta's c7 run 1
// PASSED while emitting it). Across 168 historical runs every genuine load failure also
// reported the skill absent, so the absence signal alone loses none of them.
export function pluginLoadFailed(transcript: string): boolean {
  return /(skill|plumbbob:\w+)[^.\n]{0,60}(failed to load|is(n['’]?t| not) on disk)/i.test(
    transcript,
  )
}

// The whole retry policy, in one reviewable function, keyed on error CLASS
// alone (intent D5). Infra = the session machinery failed before a behavioral
// verdict could exist: the CLI binary/auth/startup/stall family, or our own
// wall-clock abort. Everything else — including `subprocess_exit`, which is
// how a model that exhausts --max-turns comes back — is a terminal `invalid`:
// rerunning a run that returned is p-hacking.
//
// Since fascicle 0.16 an auth failure is a `provider_auth_error`, not a
// `claude_cli_error` reason. Its engine also wraps every abort in
// `aborted_error` with the cause as `reason`, so our wall-clock
// AbortSignal.timeout arrives there as a DOMException named TimeoutError, and an
// engine disposed mid-turn as the string 'engine_disposed'. Both were checked
// against fascicle 0.17.8 with a stub `claude` binary on 2026-11-04.
export function isInfraError(error: unknown): boolean {
  if (error instanceof provider_auth_error) return true
  if (error instanceof claude_cli_error) {
    return ['binary_not_found', 'startup_timeout', 'stall_timeout'].includes(error.reason)
  }
  if (error instanceof aborted_error) {
    return error.reason === 'engine_disposed' || isTimeout(error.reason)
  }
  return isTimeout(error)
}

// Whether `value` is the DOMException an AbortSignal.timeout fires.
function isTimeout(value: unknown): boolean {
  return value instanceof Error && value.name === 'TimeoutError'
}

async function attempt(contract: Contract, sweep: Sweep, model: string, run: number, infraRetries: number): Promise<RunRecord> {
  const started = Date.now()
  const fixture = contract.makeFixture()
  const session = contract.transport === 'acp' ? openAcpEvalSession({ repo: fixture.repo, sweep, model }) : await openSession({ repo: fixture.repo, sweep, model })
  try {
    await session.warmup()
    const result = await contract.run(session, fixture)
    // Gate: if the plugin-under-test never loaded, the behavioral checks are noise —
    // classify invalid (precondition failed), not a fail, so it doesn't understate the rate.
    const loadFailed = pluginLoadFailed(session.transcript())
    return {
      contract: contract.id,
      run,
      sweep,
      model,
      outcome: loadFailed ? 'invalid' : deriveOutcome(result),
      result,
      error: loadFailed ? 'plugin-under-test failed to load (invalid precondition)' : null,
      durationMs: Date.now() - started,
      repo: fixture.repo,
      infraRetries,
    }
  } catch (error) {
    if (isInfraError(error)) throw error // the caller owns the one retry
    // A session that returned abnormally (max-turns exit, schema trouble) is
    // not a behavioral verdict — terminal `invalid`, never retried.
    return {
      contract: contract.id,
      run,
      sweep,
      model,
      outcome: 'invalid',
      result: null,
      error: String(error),
      durationMs: Date.now() - started,
      repo: fixture.repo,
      infraRetries,
    }
  } finally {
    await session.close()
  }
}

export async function runOnce(contract: Contract, sweep: Sweep, model: string, run: number): Promise<RunRecord> {
  try {
    return await attempt(contract, sweep, model, run, 0)
  } catch (error) {
    process.stderr.write(`  infra error, retrying once: ${String(error).split('\n')[0] ?? ''}\n`)
    try {
      return await attempt(contract, sweep, model, run, 1)
    } catch (secondError) {
      return {
        contract: contract.id,
        run,
        sweep,
        model,
        outcome: 'invalid',
        result: null,
        error: String(secondError),
        durationMs: 0,
        repo: '(fixture discarded — session never ran)',
        infraRetries: 1,
      }
    }
  }
}

function toLedgerLine(record: RunRecord, date: string): unknown {
  const s = stamps()
  return {
    contract: record.contract,
    title: CONTRACTS.find((c) => c.id === record.contract)?.title ?? record.contract,
    run: record.run,
    sweep: record.sweep,
    model: record.model,
    date,
    recordedAt: new Date().toISOString(),
    outcome: record.outcome,
    checks: record.result?.checks ?? [],
    turns: (record.result?.turns ?? []).map((t) => ({
      prompt: t.prompt,
      finishReason: t.finishReason,
      costUsd: t.costUsd,
      inputTokens: t.inputTokens,
      outputTokens: t.outputTokens,
      durationMs: t.durationMs,
      sessionId: t.sessionId,
      // Absent where nothing read them (an ACP turn has no session transcript of its own), so the receipt does not count it as a turn with none.
      relayHolds: t.relayHolds,
      // The final text rides along so string probes are auditable later; capped
      // so a chatty run cannot bloat the ledger.
      contentHead: t.content.slice(0, 2000),
    })),
    costUsd: (record.result?.turns ?? []).reduce((sum, t) => sum + (t.costUsd ?? 0), 0),
    durationMs: record.durationMs,
    error: record.error,
    infraRetries: record.infraRetries,
    plumbbob: s.plumbbob,
    claudeCli: s.claudeCli,
    fascicle: s.fascicle,
  }
}

function renderRecord(record: RunRecord): string {
  const lines = [`  run ${record.run}: ${record.outcome.toUpperCase()} (${Math.round(record.durationMs / 1000)}s)`]
  for (const c of record.result?.checks ?? []) {
    const mark = c.pass ? '✓' : '✗'
    const kind = c.kind === 'required' ? '' : ` [${c.kind}]`
    lines.push(`    ${mark}${kind} ${c.name}${c.detail === undefined ? '' : ` — ${c.detail}`}`)
  }
  if (record.error !== null) lines.push(`    error: ${record.error.split('\n')[0] ?? ''}`)
  if (record.outcome !== 'pass') lines.push(`    fixture kept: ${record.repo}`)
  return lines.join('\n')
}

function flagValue(argv: ReadonlyArray<string>, flag: string): string | undefined {
  const i = argv.indexOf(flag)
  return i >= 0 ? argv[i + 1] : undefined
}

function today(): string {
  return new Date().toISOString().slice(0, 10)
}

async function main(): Promise<number> {
  const argv = process.argv.slice(2)

  if (argv.includes('--report')) {
    const date = flagValue(argv, '--date') ?? today()
    mkdirSync(RECEIPTS_DIR, { recursive: true })
    const path = join(RECEIPTS_DIR, `${date}.md`)
    writeFileSync(path, renderReport(date))
    process.stdout.write(`report written: ${path}\n`)
    return 0
  }

  const sweepArg = flagValue(argv, '--sweep') ?? process.env.PLUMBBOB_EVAL_SWEEP
  if (sweepArg !== 'baseline' && sweepArg !== 'no-relay' && sweepArg !== 'latched') {
    process.stderr.write(
      'usage: node test/evals/run.ts --sweep baseline|no-relay|latched [--contract cN[,cM]] [--n N] [--model m] [--date KEY] [--strict]\n' +
        '       node test/evals/run.ts --report [--date KEY]\n',
    )
    return 1
  }
  const sweep: Sweep = sweepArg
  // One id, or a comma-separated list (`c1,c4`): the scenarios slot runs every
  // contract keyframes.md's Scenarios point at in one sweep.
  const only = flagValue(argv, '--contract')?.split(',').map((id) => id.trim())
  const n = Number.parseInt(flagValue(argv, '--n') ?? String(EVAL_N), 10)
  const model = flagValue(argv, '--model') ?? EVAL_MODEL
  const date = flagValue(argv, '--date') ?? today()
  const contracts = CONTRACTS.filter((c) => only === undefined || only.includes(c.id))
  const unknown = only?.filter((id) => !CONTRACTS.some((c) => c.id === id)) ?? []
  if (contracts.length === 0 || unknown.length > 0) {
    process.stderr.write(`no contract matches "${unknown.join(', ') || only?.join(', ')}" — known: ${CONTRACTS.map((c) => c.id).join(', ')}\n`)
    return 1
  }

  process.stdout.write(
    `eval sweep: ${sweep} · model ${model} · n=${n} · contracts: ${contracts.map((c) => c.id).join(', ')}\n`,
  )
  const records: RunRecord[] = []
  for (const contract of contracts) {
    process.stdout.write(`\n${contract.id} — ${contract.title}\n`)
    for (let run = 1; run <= n; run += 1) {
      const record = await runOnce(contract, sweep, model, run)
      records.push(record)
      appendRun(date, sweep, toLedgerLine(record, date))
      process.stdout.write(`${renderRecord(record)}\n`)
    }
  }

  process.stdout.write('\n— summary —\n')
  for (const contract of contracts) {
    const mine = records.filter((r) => r.contract === contract.id)
    const passed = mine.filter((r) => r.outcome === 'pass').length
    const invalid = mine.filter((r) => r.outcome === 'invalid').length
    process.stdout.write(
      `${contract.id} ${contract.title}: ${passed}/${mine.length} pass${invalid > 0 ? ` (${invalid} invalid)` : ''}\n`,
    )
  }
  process.stdout.write(`ledger: ${join(REPORTS_DIR, `runs-${date}-${sweep}.jsonl`)}\n`)
  // A non-pass run's fixture is the evidence — keep every fixture when any run
  // needs inspecting; a fully-green sweep cleans up after itself.
  if (records.every((r) => r.outcome === 'pass')) {
    cleanupFixtures()
  } else {
    process.stdout.write('non-pass runs above — fixtures kept for inspection (temp dirs named plumbbob-*)\n')
  }
  // A sweep reports a rate and exits 0; `--strict` (the scenarios slot) makes
  // any run short of a pass a failed exit, so a check can read the verdict.
  return argv.includes('--strict') && records.some((r) => r.outcome !== 'pass') ? 1 : 0
}

// Entry only when invoked directly — the runner's exports (deriveOutcome,
// isInfraError) stay importable by the model-free unit coverage.
if (process.argv[1]?.endsWith('run.ts') === true) {
  process.exitCode = await main()
}
