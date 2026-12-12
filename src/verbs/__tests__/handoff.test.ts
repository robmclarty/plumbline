import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { abandon } from '../abandon.ts'
import { checkpoint } from '../checkpoint.ts'
import { handoff, harvestProposals, parkList, parseDetailRange, stopRecord } from '../handoff.ts'
import { park } from '../park.ts'
import { revert } from '../revert.ts'
import { start } from '../start.ts'
import {
  activeBuild,
  buildLogPath,
  checkpointsPath,
  detailPath,
  intentPath,
  pausePath,
  readPause,
  readRelay,
  readStop,
  relayPath,
  seamPath,
  spikePath,
  statsPath,
  stepPath,
  stopPath,
  tickPath,
  turnPath,
  writePause,
} from '../../lib/sidecar.ts'
import { localSettingsPath, settingsPath } from '../../lib/settings.ts'
import { cleanupTempRepos, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { captureIo, captureIoAsync } from '../../../test/helpers/capture-io.ts'

afterAll(cleanupTempRepos)

// Step 1 done, 2 and 3 planned; step 3 carries a `- model:` recommendation and
// opens on line 9, which is where Next Up's `details:` pointer must land. Two
// constraints, since the CLI reads that count for the constraints row.
const INTENT = `# Handoff test

## Steps

1. [x] First — **done when:** a works.
   - seam: \`src/a.ts\`
2. [ ] Second — **done when:** b works.
   - seam: \`src/b.ts\`
3. [ ] Third — **done when:** c works.
   - seam: \`src/c.ts\`
   - model: sonnet — mechanical

## Constraints

- <a id="c1"></a>**C1 (no-new-deps)**: no new dependencies.
- <a id="c2"></a>**C2 (markdown-only)**: it has to read as plain text too.
`

const THIRD_STEP_LINE = 9

// What the model writes above its numbered detail sections: the lead handoff
// labels, and the section titles it renders as the highlights.
const SUMMARY = `
## Summary

The limiter runs before credentials are checked.

## 1 \`POST /login\` returns 429 on the 6th attempt inside a minute.

The full story.

## 2 Misses count against the bucket; a success does not reset it.

The rest of it.
`

const GREEN_RECAP = `── recap · step 2 of 3 ──
check        green (checkride: lint, types, test)
proof        met: b works
decisions    honored: D1 (some-decision)
constraints  all honored
seam         held: 1 file, all inside
diff         +10 -2 across 1 file
`

async function started(intent = INTENT): Promise<string> {
  const dir = makeTempRepo()
  await captureIoAsync(() => start(dir, ['Handoff test']))
  writeFileSync(intentPath(dir), intent)
  return dir
}

type CheckEntry = { name: string; ok: boolean; skipped?: boolean; output_file?: string | null }

function writeCheckSummary(dir: string, ok: boolean, checks: ReadonlyArray<CheckEntry>, totalMs?: number): void {
  mkdirSync(join(dir, '.check'), { recursive: true })
  const summary = { schema_version: 1, ok, checks_run: checks.length, total_duration_ms: totalMs, checks }
  writeFileSync(join(dir, '.check', 'summary.json'), JSON.stringify(summary))
}

/** The plan card's publish clause for a tracked build folder whose plan has not landed. */
function publishes(dir: string): string {
  return ` and commit it, so \`${relative(dir, dirname(intentPath(dir)))}/\` rides this branch into the PR`
}

/** The short link Next Up's bracket carries for step 3: the file's name and line, then the path from the repo root with its `#L` fragment. */
function thirdStepPointer(dir: string): string {
  return `[intent.md:${THIRD_STEP_LINE}](${relative(dir, intentPath(dir))}#L${THIRD_STEP_LINE})`
}

/** A body row of the state table, as a card renders it: the label in the first cell, the fact in the second. */
function stateRow(label: string, value: string): string {
  return `| ${label} | ${value} |`
}

/** The state table's header row, its label bold: the Verdict wherever one was measured. */
function stateHead(label: string, value: string): string {
  return `| **${label}** | ${value} |`
}

// The card's last line: the one link to the detail file (D113 (short-card)).
const MORE_DETAILS = '[more details](.plumbbob/detail.md)'

function git(dir: string, args: ReadonlyArray<string>): void {
  execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' })
}

/** Land a commit with `body` on the fixture repo, so the out-of-band count has something to see. */
function commitWith(dir: string, file: string, subject: string, body: string): void {
  writeFileSync(join(dir, file), `${subject}\n`)
  git(dir, ['add', '-A'])
  git(dir, ['commit', '-q', '-m', subject, '-m', body])
}

describe('handoff', () => {
  it('renders the whole decision-tier ending, labeled lines, the state table, and blank lines included', async () => {
    // The canonical pause, asserted whole: this is the shape every other test
    // here only checks one part of.
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\n')
    writeFileSync(join(dir, 'README.md'), `# fixture\n${Array.from({ length: 25 }, (_, i) => `line ${i + 1}`).join('\n')}\n`)
    writeFileSync(detailPath(dir), `${GREEN_RECAP}${SUMMARY}\n## recommendation\n\nApprove it. The seam held and the gate is green.\n`)
    writeCheckSummary(dir, true, [{ name: 'lint', ok: true }, { name: 'types', ok: true }, { name: 'test', ok: true }], 63_000)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toBe(
      [
        '**Summary**: The limiter runs before credentials are checked.',
        '',
        '**Readout**:',
        '',
        '```text',
        'check        green: 3 of 3 checks',
        'proof        met',
        'decisions    1 of 1 honored',
        'constraints  2 of 2 honored',
        'seam         held: 1 of 1 declared, no strays',
        'diff         +25 -0 across 1 file',
        '             - README.md +25 -0',
        'spent        63s gate · green first run',
        '```',
        '',
        '**Your Call**:',
        '',
        '- `looks good` → I checkpoint Step 2; back to the boundary',
        '- `expand`, or any question → I show more of what is there; nothing changes, and `show the pause` brings all of this back',
        '- anything that reads as direction → I make the change and say what moved; nothing lands until you approve',
        '- `revert` → I wind the work back to the last checkpoint',
        '',
        '| **Verdict** | ● Plumb |',
        '| --- | --- |',
        '| Now | **Step 2** - Second |',
        `| Next Up | **Step 3** on Sonnet - Third (details: ${thirdStepPointer(dir)}) |`,
        '',
        '**Recommendation**: Approve it. The seam held and the gate is green.',
        '',
        MORE_DETAILS,
        '',
        '',
      ].join('\n'),
    )
    expect(stdout).not.toContain('── recap') // the header rule left the rendering; the Now row carries the identity
    expect(stdout).not.toContain('1. `POST /login`') // the highlights stay in the detail file
  })

  it('names the step in flight in the Now row, with the count Next Up counts by, and nowhere else — D88 (current-step-shown)', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), `${GREEN_RECAP}${SUMMARY}`)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout.startsWith('**Summary**:')).toBe(true)
    expect(stdout).toContain('\n**Readout**:\n\n```text\n') // the label goes bare
    expect(stdout).toContain(`\n${stateHead('Verdict', '● Plumb')}\n| --- | --- |\n${stateRow('Now', '**Step 2** - Second')}\n`)
    expect(stdout.split('**Step 2**')).toHaveLength(2) // once, in the Now row
  })

  it('counts the Now line by the plan, not the build order, so it agrees with Next Up', async () => {
    // Step 4 is built ahead of step 3; both lines still count out of the four
    // steps the plan holds, by number, because a step keeps its number for life.
    const dir = await started(REORDERED)
    writeFileSync(stepPath(dir), '4\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateRow('Now', '**Step 4** - Fourth'))
    expect(stdout).toContain('| Next Up | **Step 3** - Third')
  })

  it('names a step the plan no longer holds by its number alone on the Now line', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '9\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateRow('Now', '**Step 9**')) // no "of 3": the count would be a lie
  })

  it('leaves the numbered highlights in the detail file, behind the one link the card closes on — D113 (short-card)', async () => {
    // The sections stay the model's, under the handles `expand 2` opens; the
    // card is read for the Verdict, the lead, and the call.
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), '## Summary\n\nOne line.\n\n## 1 First move\n\nthe story\n\n## 2 Second move\n\nthe rest\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout.startsWith('**Summary**: One line.\n\n')).toBe(true)
    expect(stdout).not.toContain('First move')
    expect(stdout).not.toContain('details: [detail.md]')
    expect(stdout.endsWith(`\n\n${MORE_DETAILS}\n\n`)).toBe(true)
  })

  it('unwraps a hard-wrapped Summary lead, keeping its paragraph breaks', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), '## Summary\n\nThe limiter runs first,\nand nothing else moved.\n\nThe step needed the extra breath.\n\n## 1 A move\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(
      '**Summary**: The limiter runs first, and nothing else moved.\n\nThe step needed the extra breath.\n\n',
    )
  })

  it('renders the lead alone when the step has no numbered sections', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), '## Summary\n\nOne line covers it.\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout.startsWith('**Summary**: One line covers it.\n\n**Your Call**:')).toBe(true)
  })

  it('vanishes the Summary block when the detail file carries no lead', async () => {
    // A label over nothing is worse than no label; the rest of the ending stands.
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), `${GREEN_RECAP}\n## 1 A move\n\nthe story\n`)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).not.toContain('**Summary**')
    expect(stdout).not.toContain('1. A move')
    expect(stdout.startsWith('**Readout**:\n')).toBe(true)
  })

  it('leaves the Now line and the Summary out of the boundary, driver, and plan tiers, where no step pause is pending', async () => {
    const dir = await started()
    writeFileSync(checkpointsPath(dir), 'step 2 abc1234\n')
    writeFileSync(detailPath(dir), '## Summary\n\nA lead the boundary never shows.\n\n## 1 A move\n')
    for (const args of [[], ['--driver'], ['--plan']]) {
      const { stdout } = captureIo(() => handoff(dir, args))
      expect(stdout).not.toContain('**Summary**')
      expect(stdout).not.toContain('| Now |')
    }
  })

  it('keeps every readout line inside 80 columns', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { stdout } = captureIo(() => handoff(dir, []))
    const fence = stdout.split('```text\n')[1]?.split('```')[0] ?? ''
    expect(fence.length).toBeGreaterThan(0)
    for (const line of fence.split('\n')) {
      expect(line.length).toBeLessThanOrEqual(80)
    }
  })

  it('at the pause, with nothing measured yet, renders no readout and omits the looks-good move', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n') // step 2 in flight, no detail.md, no .check/summary.json
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateHead('Verdict', '● Plumb'))
    expect(stdout).not.toContain('**Readout**')
    expect(stdout).not.toContain('looks good')
    expect(stdout).toContain('- `revert` → I wind the work back to the last checkpoint')
  })

  it('at the boundary (no step in flight), renders the state table, Verdict and Next Up, but no your-call block', async () => {
    const dir = await started()
    writeFileSync(checkpointsPath(dir), 'step 2 abc1234\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toBe(
      `${stateHead('Verdict', '● Plumb')}\n| --- | --- |\n${stateRow('Next Up', `**Step 3** on Sonnet - Third (details: ${thirdStepPointer(dir)})`)}\n\n`,
    )
    expect(stdout).not.toContain('**Your Call**')
    expect(stdout).not.toContain('**Readout**')
  })

  it('names the worst component in the verdict parenthetical, with no step segment', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    writeFileSync(statsPath(dir), JSON.stringify({ '2': { redChecks: 2 } }))
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(`${stateHead('Verdict', '◐ A hair off (2 red runs before green)')}\n`)
    expect(stdout.split('**Step 2**')).toHaveLength(2) // the identity renders once, in the Now row
  })

  it('leads the advisory rung with the seam stray, uncounted, ahead of red runs — D43 (verb-prints-its-ending)', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    // Both accrued; the stray outranks the red runs, and its rung carries no
    // count, because the stat bumps once per checkpoint, not once per path.
    writeFileSync(statsPath(dir), JSON.stringify({ '2': { driftWarnings: 2, redChecks: 2 } }))
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateHead('Verdict', '◐ A hair off (seam strayed)'))
  })

  it('folds a strayed seam row to a hair off, never out of plumb, and keeps looks good on the card', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(
      detailPath(dir),
      GREEN_RECAP.replace('seam         held: 1 file, all inside', 'seam         strayed: src/other.ts outside the seam'),
    )
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    // The seam is awareness, not a lock: the stray takes the advisory rung and
    // the card still offers the approve move, so the Verdict and the Your Call
    // block cannot disagree about it.
    expect(stdout).toContain(stateHead('Verdict', '◐ A hair off (seam strayed)'))
    expect(stdout).toContain('`looks good`')
  })

  it('folds a drifted done-when row into a not-standing verdict', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(
      detailPath(dir),
      GREEN_RECAP.replace('proof        met: b works', 'proof        drift: the plan no longer matches reality'),
    )
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateHead('Verdict', '✗ Not standing (proof drifted)'))
  })

  it('still reads a detail file whose proof row rides its older done-when label', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP.replace('proof        met: b works', 'done-when    not met: b is still broken'))
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain('proof        not met: b is still broken')
    expect(stdout).not.toContain('done-when')
    expect(stdout).toContain(stateHead('Verdict', '○ Out of plumb (proof not met)'))
  })

  describe('the measured proof row', () => {
    const PROVEN = INTENT.replace('2. [ ] Second — **done when:** b works.', '2. [ ] Second\n   - proof: `pnpm test b` passes; b works.')

    function writeProofRun(dir: string, step: number, command: string, exitCode: number, timestamp = '2026-11-13T10:00:00.000Z'): void {
      mkdirSync(join(dir, '.check'), { recursive: true })
      const record = { schema_version: 1, step, command, exit_code: exitCode, duration_ms: 4210, timestamp, output_file: 'proof.txt' }
      writeFileSync(join(dir, '.check', 'proof.json'), JSON.stringify(record))
    }

    async function paused(): Promise<string> {
      expect(PROVEN).not.toBe(INTENT)
      const dir = await started(PROVEN)
      writeFileSync(stepPath(dir), '2\n')
      writeFileSync(detailPath(dir), GREEN_RECAP)
      writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
      return dir
    }

    it('a green run of the step\'s command beats the attested row: the command, its exit, its time', async () => {
      const dir = await paused()
      writeProofRun(dir, 2, 'pnpm test b', 0)
      const { stdout } = captureIo(() => handoff(dir, []))
      expect(stdout).toContain('proof        met: `pnpm test b` · exit 0 · 4.2s\n')
      expect(stdout).toContain('`looks good`')
    })

    it('a red run fails the Verdict, points at the output, and withholds looks good', async () => {
      const dir = await paused()
      writeProofRun(dir, 2, 'pnpm test b', 1)
      const { stdout } = captureIo(() => handoff(dir, []))
      expect(stdout).toContain('proof        not met: `pnpm test b` · exit 1 · 4.2s\n             → .check/proof.txt\n')
      expect(stdout).toContain(stateHead('Verdict', '○ Out of plumb (proof not met)'))
      expect(stdout).not.toContain('`looks good`')
    })

    it('a run recorded for another step, or for a command the proof no longer opens on, measures nothing', async () => {
      const dir = await paused()
      writeProofRun(dir, 1, 'pnpm test b', 1)
      expect(captureIo(() => handoff(dir, ['--full'])).stdout).toContain('proof        met\n')
      writeProofRun(dir, 2, 'pnpm test a', 1)
      const { stdout } = captureIo(() => handoff(dir, ['--full']))
      expect(stdout).toContain('proof        met\n')
      expect(stdout).toContain('`looks good`')
    })

    it('a gate run after the proof retires it: the work moved, and the proof has not been asked again', async () => {
      const dir = await paused()
      writeProofRun(dir, 2, 'pnpm test b', 1, '2026-11-13T10:00:00.000Z')
      const summary = { schema_version: 1, timestamp: '2026-11-13T10:05:00.000Z', ok: true, checks_run: 1, checks: [{ name: 'test', ok: true }] }
      writeFileSync(join(dir, '.check', 'summary.json'), JSON.stringify(summary))
      const { stdout } = captureIo(() => handoff(dir, []))
      expect(stdout).toContain('proof        met\n')
      expect(stdout).toContain('`looks good`')
      // The other way round, the gate first and the proof behind it, is the checkpoint's own order.
      writeProofRun(dir, 2, 'pnpm test b', 1, '2026-11-13T10:06:00.000Z')
      expect(captureIo(() => handoff(dir, ['--full'])).stdout).toContain('proof        not met: `pnpm test b` · exit 1')
    })
  })

  it('measures a red check over a green attested row, pointing at the failing slot output', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP) // the model attested green...
    writeCheckSummary(dir, false, [
      { name: 'lint', ok: true },
      { name: 'test', ok: false, output_file: 'test.json' },
    ]) // ...but the measured run is red
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('check        red: test failing\n             → .check/test.json')
    expect(stdout).toContain(stateHead('Verdict', '○ Out of plumb (check red)'))
    expect(stdout).not.toContain('looks good')
  })

  it('collapses two or more failing slots to a count, listing them under the row', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeCheckSummary(dir, false, [
      { name: 'lint', ok: false, output_file: 'lint.json' },
      { name: 'types', ok: true },
      { name: 'test', ok: false, output_file: 'test.json' },
    ])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(
      ['check        red: 2 of 3 checks failing', '             - lint', '             - test', '             → .check/summary.json'].join(
        '\n',
      ),
    )
  })

  it('measures an override gate the same way: a one-check summary reads green: 1 of 1 checks and offers looks good', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    writeCheckSummary(dir, true, [{ name: 'npm test', ok: true, output_file: 'check.stdout.txt' }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('check        green: 1 of 1 checks')
    expect(stdout).toContain('`looks good`')
  })

  it('omits the model clause when the next step has no recommendation, keeping the details pointer', async () => {
    const noModel = INTENT.replace('   - model: sonnet — mechanical\n', '')
    const dir = await started(noModel)
    writeFileSync(stepPath(dir), '2\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateRow('Next Up', `**Step 3** - Third (details: ${thirdStepPointer(dir)})`))
    expect(stdout).not.toContain('model:')
  })

  it('reports no planned steps remain when everything is done', async () => {
    const allDone = INTENT.replace('2. [ ]', '2. [x]').replace('3. [ ]', '3. [x]')
    const dir = await started(allDone)
    writeFileSync(checkpointsPath(dir), 'step 3 abc1234\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(stateRow('Next Up', 'Nothing planned - /plumbbob:step or /plumbbob:finish'))
  })

  it('lets an explicit step number override the derived current step', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n') // in-flight is 2…
    writeFileSync(detailPath(dir), GREEN_RECAP)
    const { code, stdout } = captureIo(() => handoff(dir, ['1'])) // …but ask about 1
    expect(code).toBe(0)
    expect(stdout).toContain(stateRow('Now', '**Step 1** - First'))
    expect(stdout).toContain('| Next Up | **Step 2** - Second')
  })

  it('renders the pause for a named step that has not landed, with nothing in flight (a hand-built diff under verify)', async () => {
    // `/plumbbob:verify` on a diff built outside `/plumbbob:build` finds no STEP
    // marker; naming the step is how it asks for that step's pause.
    const dir = await started() // step 1 landed; 2 and 3 undone; nothing in flight
    writeFileSync(
      detailPath(dir),
      `# Detail · Step 2 · Second\n\n${GREEN_RECAP}${SUMMARY}\n## Recommendation\n\nApprove it. It does what step 2 asks.\n`,
    )
    const { code, stdout } = captureIo(() => handoff(dir, ['2']))
    expect(code).toBe(0)
    expect(stdout.startsWith('**Summary**: The limiter runs before credentials are checked.\n')).toBe(true)
    expect(stdout).toContain(stateRow('Now', '**Step 2** - Second'))
    expect(stdout).toContain('| Next Up | **Step 3** on Sonnet - Third')
    expect(stdout).toContain('**Your Call**:')
    expect(stdout).toContain('**Recommendation**: Approve it. It does what step 2 asks.')
  })

  it('keeps the boundary for a named step that has landed, or one the plan does not hold, with nothing in flight', async () => {
    const dir = await started()
    writeFileSync(checkpointsPath(dir), 'step 1 abc1234\n')
    const landed = captureIo(() => handoff(dir, ['1'])).stdout
    expect(landed).toContain('| **Verdict** |')
    expect(landed).not.toContain('**Your Call**')
    expect(landed).not.toContain('**Readout**')
    expect(landed).not.toContain('| Now |')
    expect(captureIo(() => handoff(dir, ['9'])).stdout).not.toContain('**Your Call**')
  })

  it('with no step in flight and no checkpoint yet, emits only the forward pointer and no verdict', async () => {
    // Fresh session (planned, nothing built): there is nothing measured, so the
    // table degrades to its pointer alone, which heads it.
    const dir = await started()
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout.trim()).toBe(`${stateHead('Next Up', `**Step 2** - Second (details: [intent.md:7](${relative(dir, intentPath(dir))}#L7))`)}\n| --- | --- |`)
  })

  it('treats a whitespace-only model recommendation as none', async () => {
    // `- model:` with only trailing space trims to empty in parseSteps; the model
    // token guard must read that as "no recommendation", not print an empty clause.
    const blankModel = INTENT.replace('   - model: sonnet — mechanical\n', '   - model:   \n')
    const dir = await started(blankModel)
    writeFileSync(stepPath(dir), '2\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('| Next Up | **Step 3** - Third (details:')
    expect(stdout).not.toContain('model:')
  })

  it('ends every ending with a trailing blank line, so the next output cannot clobber it', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout.endsWith('\n\n')).toBe(true)
  })

  it('renders the plan-pause ending under --plan: no verdict, and the plan moves', async () => {
    // The plan pause judges the plan, not a diff: nothing is measured, and
    // nothing is recorded yet, so `revert` has nothing to wind back to.
    const planned = INTENT.replace('1. [x] First', '1. [ ] First')
    const dir = await started(planned)
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(code).toBe(0)
    expect(stdout).not.toContain('Plumb')
    expect(stdout.startsWith('\n---\n\n**Your Call**:\n')).toBe(true) // the one tier that still opens on the seam rule: the plan is presented above it
    expect(stdout).toContain('| **Next Up** | **Step 1** - First') // no Verdict, so the pointer heads the table
    expect(stdout).toContain(`- \`looks good\` → I mark the plan decided${publishes(dir)}; /plumbbob:build starts Step 1`)
    expect(stdout).toContain('- `expand`, or any question → I show more of what is there; nothing changes')
    expect(stdout).toContain('- anything that reads as direction → I take it as what to sharpen; the plan is cheap to change now')
    expect(stdout).not.toContain('revert')
    expect(stdout.endsWith('\n\n')).toBe(true)
  })

  it('names a seam one edit away from a file that exists, and a seam the build would refuse, above the moves', async () => {
    const plan = INTENT.replace('1. [x] First', '1. [ ] First')
      .replace('`src/b.ts`', '`src/limter.ts`')
      .replace('   - seam: `src/c.ts`\n', '')
    const dir = await started(plan)
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'limiter.ts'), 'export const cap = 5\n')
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(stdout).toContain(
      [
        '---',
        '',
        '**Seams**: 2 to look at',
        '',
        `- [Step 2](${where}#L7) names \`src/limter.ts\`, which does not exist; \`src/limiter.ts\` does.`,
        `- [Step 3](${where}#L9) has no \`seam:\` line.`,
        '',
        '**Your Call**:',
      ].join('\n'),
    )
  })

  it('renders no Seams part when every seam names a file that exists or a new one', async () => {
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First'))
    expect(captureIo(() => handoff(dir, ['--plan'])).stdout).not.toContain('**Seams**')
  })

  it("sets a step's grain finding after its seam and like findings, in the same part and under the same count — D165 (grain)", async () => {
    // Step 1's seam is wide and otherwise clean, so its grain finding has to
    // land ahead of step 2's seam findings; step 2 draws all three kinds.
    const plan = INTENT.replace('1. [x] First', '1. [ ] First')
      .replace('`src/a.ts`', '`src/a.ts`, `src/a2.ts`, `src/a3.ts`, `src/a4.ts`, `src/a5.ts`')
      .replace('   - seam: `src/b.ts`\n', '   - seam: `src/limter.ts`, `src/b.ts`, `src/b2.ts`, `src/b3.ts`\n   - like: `src/gone.ts`\n')
      .replace('   - seam: `src/c.ts`\n', '')
    const dir = await started(plan)
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'limiter.ts'), 'export const cap = 5\n')
    // The overlay, since a developer on a local model sets the grain for themselves.
    writeFileSync(localSettingsPath(dir), JSON.stringify({ grain: 'fine' }))
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(code).toBe(0) // guidance: the card names it and refuses nothing
    expect(stdout).toContain(
      [
        '---',
        '',
        '**Seams**: 5 to look at',
        '',
        `- [Step 1](${where}#L5)'s seam names 5 paths; the grain is fine, which takes 3 at most.`,
        `- [Step 2](${where}#L7) names \`src/limter.ts\`, which does not exist; \`src/limiter.ts\` does.`,
        `- [Step 2](${where}#L7) likes \`src/gone.ts\`, which does not exist.`,
        `- [Step 2](${where}#L7)'s seam names 4 paths; the grain is fine, which takes 3 at most.`,
        `- [Step 3](${where}#L10) has no \`seam:\` line.`,
        '',
        '**Your Call**:',
      ].join('\n'),
    )
  })

  it('names a step proved in words under the coarse grain, and leaves one proved by a command alone — D165 (grain)', async () => {
    const plan = INTENT.replace('1. [x] First', '1. [ ] First').replace(
      '2. [ ] Second — **done when:** b works.\n   - seam: `src/b.ts`\n',
      '2. [ ] Second\n   - seam: `src/b.ts`\n   - proof: `pnpm vitest run b` passes; b works\n',
    )
    const dir = await started(plan)
    writeFileSync(settingsPath(dir), JSON.stringify({ grain: 'coarse' }))
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(code).toBe(0)
    expect(stdout).toContain(
      [
        '---',
        '',
        '**Seams**: 2 to look at',
        '',
        `- [Step 1](${where}#L5) is proved in words; the grain is coarse, where a proof opens on a command.`,
        `- [Step 3](${where}#L10) is proved in words; the grain is coarse, where a proof opens on a command.`,
        '',
        '**Your Call**:',
      ].join('\n'),
    )
  })

  it('renders no Seams part under a grain the plan is already cut to — D165 (grain)', async () => {
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First'))
    writeFileSync(settingsPath(dir), JSON.stringify({ grain: 'fine' })) // every seam names one path
    expect(captureIo(() => handoff(dir, ['--plan'])).stdout).not.toContain('**Seams**')
  })

  it('prints the card it printed before under the default grain, whether the key is absent, set to default, or names no grain — D165 (grain)', async () => {
    // A plan cut against both grains (a seam of 5, every proof in words) that
    // also draws one finding of the seam check's own.
    const plan = INTENT.replace('1. [x] First', '1. [ ] First')
      .replace('`src/a.ts`', '`src/a.ts`, `src/a2.ts`, `src/a3.ts`, `src/a4.ts`, `src/a5.ts`')
      .replace('   - seam: `src/c.ts`\n', '')
    const dir = await started(plan)
    const before = captureIo(() => handoff(dir, ['--plan'])).stdout
    const where = relative(dir, intentPath(dir))
    expect(before).toContain(['---', '', '**Seams**: 1 to look at', '', `- [Step 3](${where}#L9) has no \`seam:\` line.`, '', '**Your Call**:'].join('\n'))
    expect(before).not.toContain('the grain is')
    for (const grain of ['default', 'medium', 3]) {
      writeFileSync(settingsPath(dir), JSON.stringify({ grain }))
      expect(captureIo(() => handoff(dir, ['--plan'])).stdout).toBe(before)
    }
    // The same plan under each grain does differ, so the comparison is not empty.
    for (const grain of ['fine', 'coarse']) {
      writeFileSync(settingsPath(dir), JSON.stringify({ grain }))
      expect(captureIo(() => handoff(dir, ['--plan'])).stdout).not.toBe(before)
    }
  })

  it("names a wide step with no note under orchestration host, after the step's grain finding — D167 (host-orchestration)", async () => {
    // Step 1 is wide and proved in words, so under the coarse grain it draws
    // both kinds; step 2's one file is a single slice and draws nothing.
    const plan = INTENT.replace('1. [x] First', '1. [ ] First').replace('`src/a.ts`', '`src/a.ts`, `src/a.test.ts`, `docs/a.md`')
    const dir = await started(plan)
    writeFileSync(localSettingsPath(dir), JSON.stringify({ grain: 'coarse', orchestration: 'host' }))
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(code).toBe(0) // guidance: the card names it and refuses nothing
    expect(stdout).toContain(
      [
        `- [Step 1](${where}#L5) is proved in words; the grain is coarse, where a proof opens on a command.`,
        `- [Step 1](${where}#L5)'s seam holds 2 slices and no note names the split; orchestration is host, where a wide step carries one.`,
        `- [Step 2](${where}#L7) is proved in words; the grain is coarse, where a proof opens on a command.`,
      ].join('\n'),
    )
    expect(stdout).not.toContain(`[Step 2](${where}#L7)'s seam holds`)
  })

  it('prints the card it printed before with orchestration off, absent, or naming nothing — D167 (host-orchestration)', async () => {
    const plan = INTENT.replace('1. [x] First', '1. [ ] First').replace('`src/a.ts`', '`src/a.ts`, `docs/a.md`')
    const dir = await started(plan)
    const before = captureIo(() => handoff(dir, ['--plan'])).stdout
    expect(before).not.toContain('orchestration is host')
    for (const orchestration of ['off', 'workflow', true]) {
      writeFileSync(settingsPath(dir), JSON.stringify({ orchestration }))
      expect(captureIo(() => handoff(dir, ['--plan'])).stdout).toBe(before)
    }
    writeFileSync(settingsPath(dir), JSON.stringify({ orchestration: 'host' }))
    expect(captureIo(() => handoff(dir, ['--plan'])).stdout).toContain("'s seam holds 2 slices and no note names the split")
  })

  it('tables the open questions above the moves, with the move that settles them, and no Questions row — D118 (questions-table)', async () => {
    const questions = [
      '',
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (round-lines)**: Where do the round lines go?, *resolve by:* decide',
      '  - *plain:* Otherwise two rounds run together. More here.',
      '  - *lean:* The reply. It shows where the critic sent work back.',
      '- Q2: Is a bare opener enough?',
      '',
    ].join('\n')
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First') + questions)
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(stdout).toContain(
      [
        '---',
        '',
        '**Open questions**: **2** to answer',
        '',
        '| Question | Why it matters | Lean |',
        '| --- | --- | --- |',
        `| **Q1**: [Where do the round lines go?](${where}#L20) | Otherwise two rounds run together | The reply |`,
        `| **Q2**: [Is a bare opener enough?](${where}#L23) | not given | no lean proposed |`,
        '',
        '**Your Call**:',
      ].join('\n'),
    )
    expect(stdout).toContain(
      '- `yes to all leans`, or `yes to all leans except Q3: <your answer>` → I resolve each question in the table on its opener line, record the decision it settles, and show this card again\n',
    )
    expect(stdout).not.toContain('| Questions |') // the table says it
    // A step pause still counts them in its row, and a plan with none tables nothing.
    writeFileSync(stepPath(dir), '1\n')
    expect(captureIo(() => handoff(dir, [])).stdout).toContain(stateRow('Questions', '**2** to answer'))
    const none = await started(INTENT.replace('1. [x] First', '1. [ ] First'))
    const plain = captureIo(() => handoff(none, ['--plan'])).stdout
    expect(plain).not.toContain('Open questions')
    expect(plain).not.toContain('yes to all leans')
  })

  it('names each question by its handle, outside the link, and cuts a long one to twelve words, a code span whole and a comma dropped — D124 (brief-questions)', async () => {
    const questions = [
      '',
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (echo-the-move)**: When the human replies with bare approval, should the card quote `yes to all leans` back to them?, *resolve by:* decide',
      '  - *plain:* A quoted move reads as the record.',
      '  - *lean:* Quote it.',
      '- Q2: Should the stop card name the range it landed and its steps, or only its parks?',
      '- Q3: Does a twelve word question like this one stay whole in here?',
      '- Q4: Does [D4 (default-waves)](#d4) still hold once the cut lands?',
      '',
    ].join('\n')
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First') + questions)
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(stdout).toContain(
      `| **Q1**: [When the human replies with bare approval, should the card quote \`yes to all leans\`…](${where}#L20) | A quoted move reads as the record | Quote it |`,
    )
    expect(stdout).toContain(`| **Q2**: [Should the stop card name the range it landed and its steps…](${where}#L23) | not given | no lean proposed |`)
    expect(stdout).toContain(`| **Q3**: [Does a twelve word question like this one stay whole in here?](${where}#L24) |`)
    // A link inside the question keeps its label alone, since the question is itself a link.
    expect(stdout).toContain(`| **Q4**: [Does D4 (default-waves) still hold once the cut lands?](${where}#L25) |`)
  })

  it('lists a deferred question in its own table beneath, out of the leans\' reach, and counts it apart in the row — D120 (deferred-questions)', async () => {
    const questions = [
      '',
      '## Open questions',
      '',
      '- <a id="q1"></a>**Q1 (round-lines)**: Where do the round lines go?, *resolve by:* decide',
      '  - *plain:* Otherwise two rounds run together.',
      '  - *lean:* The reply.',
      "- <a id=\"q2\"></a>**Q2 (latency-budget)**: What latency budget do we hold?, *deferred:* 2026-10-31, until step 4's latency numbers. Then we pick.",
      '',
    ].join('\n')
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First') + questions)
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(stdout).toContain(
      [
        '---',
        '',
        '**Open questions**: **1** to answer · 1 deferred',
        '',
        '| Question | Why it matters | Lean |',
        '| --- | --- | --- |',
        `| **Q1**: [Where do the round lines go?](${where}#L20) | Otherwise two rounds run together | The reply |`,
        '',
        '**Deferred**: 1 left to the work',
        '',
        '| Deferred | Why it matters | Until |',
        '| --- | --- | --- |',
        `| **Q2**: [What latency budget do we hold?](${where}#L23) | not given | step 4's latency numbers |`,
        '',
        '**Your Call**:',
      ].join('\n'),
    )
    expect(stdout).toContain('- `yes to all leans`, or `yes to all leans except Q3: <your answer>` → I resolve each question in the table')
    expect(stdout).toContain(
      '- `defer Q3 until <what settles it>` → I mark Q3 deferred on its opener line, with what will settle it, and show this card again\n',
    )
    writeFileSync(stepPath(dir), '1\n')
    expect(captureIo(() => handoff(dir, [])).stdout).toContain(stateRow('Questions', '**1** to answer · 1 deferred'))
  })

  it('prints the Deferred table alone, with no questions table and no move to settle it, when every open question is deferred — D120 (deferred-questions)', async () => {
    const questions = [
      '',
      '## Open questions',
      '',
      "- <a id=\"q1\"></a>**Q1 (latency-budget)**: What latency budget do we hold?, *deferred:* 2026-10-31, until step 4's latency numbers",
      '- Q2: How wide is the window?, *deferred:*',
      '',
    ].join('\n')
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First') + questions)
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    const where = relative(dir, intentPath(dir))
    expect(stdout).toContain(
      [
        '---',
        '',
        '**Deferred**: 2 left to the work',
        '',
        '| Deferred | Why it matters | Until |',
        '| --- | --- | --- |',
        `| **Q1**: [What latency budget do we hold?](${where}#L20) | not given | step 4's latency numbers |`,
        `| **Q2**: [How wide is the window?](${where}#L21) | not given | not given |`,
        '',
        '**Your Call**:',
      ].join('\n'),
    )
    expect(stdout).not.toContain('Open questions')
    expect(stdout).not.toContain('yes to all leans')
    expect(stdout).not.toContain('defer Q3')
    writeFileSync(stepPath(dir), '1\n')
    expect(captureIo(() => handoff(dir, [])).stdout).toContain(stateRow('Questions', '2 deferred'))
  })

  it('says what approving publishes while the plan is uncommitted, and offers to keep it local — D117 (publish-on-the-card)', async () => {
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First'))
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(stdout).toContain(`rides this branch into the PR; /plumbbob:build starts Step 1\n`)
    expect(stdout).toContain(
      '- `keep it local` → I run `plumbbob start --local`, so the plan commits record-only and the folder stays off the branch\n',
    )
    // Once the plan has landed there is nothing left to publish or keep back.
    writeFileSync(checkpointsPath(dir), 'baseline abc1234\nplan def5678\n')
    const landed = captureIo(() => handoff(dir, ['--plan'])).stdout
    expect(landed).toContain('- `looks good` → I mark the plan decided; /plumbbob:build starts Step 1\n')
    expect(landed).not.toContain('keep it local')
  })

  it('names a record-only commit where git ignores the sidecar, with no way out to offer — D117 (publish-on-the-card)', async () => {
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First'))
    writeFileSync(join(dir, '.gitignore'), '.plumbbob/\n')
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(stdout).toContain(
      '- `looks good` → I mark the plan decided and commit it record-only (git ignores `.plumbbob/` here, so the commit message carries the plan); /plumbbob:build starts Step 1\n',
    )
    expect(stdout).not.toContain('keep it local')
  })

  it('points --plan at the first undone step, so a mid-build refine names where the build resumes', async () => {
    const dir = await started() // step 1 done, 2 and 3 planned
    writeFileSync(stepPath(dir), '2\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(code).toBe(0)
    expect(stdout).toContain('| **Next Up** | **Step 2** - Second')
    expect(stdout).toContain('/plumbbob:build starts Step 2')
  })

  it('renders the driver next-up line under --driver, pointing back at the step still in flight', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--driver']))
    expect(code).toBe(0)
    expect(stdout.trim()).toBe('**Next Up**: Back to **Step 2** - Second') // no seam rule: nothing of the model's precedes a driver pointer
    expect(stdout.endsWith('\n\n')).toBe(true)
  })

  it('falls back to the forward pointer under --driver with no step in flight', async () => {
    const dir = await started()
    writeFileSync(checkpointsPath(dir), 'step 2 abc1234\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--driver']))
    expect(code).toBe(0)
    expect(stdout.trim()).toBe(`**Next Up**: **Step 3** on Sonnet - Third (details: ${thirdStepPointer(dir)})`)
  })

  it('points at closing the spike under --driver, with the interrupted step as the trailing clause', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(spikePath(dir), 'active\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--driver']))
    expect(code).toBe(0)
    // The spike outranks the step it interrupted, so it is the move the pointer names.
    expect(stdout.trim()).toBe('**Next Up**: Close the spike - /plumbbob:spike done, then back to Step 2')
  })

  it('names closing the spike alone when one was opened at the boundary', async () => {
    const dir = await started()
    writeFileSync(spikePath(dir), 'active\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--driver']))
    expect(code).toBe(0)
    expect(stdout.trim()).toBe('**Next Up**: Close the spike - /plumbbob:spike done') // nothing in flight to come back to
  })

  it('ends a step exit on the forward pointer with no Verdict, since nothing landed', async () => {
    const dir = await started()
    // What a revert, an abandon, or a `spike done` at the boundary leaves behind:
    // a step checkpointed earlier, the STEP and SPIKE markers both gone.
    writeFileSync(checkpointsPath(dir), 'step 2 abc1234\n')
    writeFileSync(statsPath(dir), JSON.stringify({ '2': { redChecks: 2, reverts: 1 } })) // enough to fold a red Verdict, were one rendered
    const { code, stdout } = captureIo(() => handoff(dir, ['--driver']))
    expect(code).toBe(0)
    expect(stdout).not.toContain('**Verdict**')
    expect(stdout.trim()).toBe(`**Next Up**: **Step 3** on Sonnet - Third (details: ${thirdStepPointer(dir)})`)
  })

  it('names the step number alone when the plan no longer holds the in-flight step', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '9\n') // a step the plan does not contain
    const { code, stdout } = captureIo(() => handoff(dir, ['--driver']))
    expect(code).toBe(0)
    expect(stdout.trim()).toBe('**Next Up**: Back to **Step 9**') // no "of 3": the count would be a lie
  })

  it('computes the diff row from numstat and rides a small change inline', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\n')
    writeFileSync(join(dir, 'README.md'), '# fixture\nchanged\n') // one added line against the initial commit
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('diff         +1 -0 across 1 file · inline below')
    expect(stdout).toContain('```diff')
    expect(stdout).toContain('+changed')
  })

  it('measures a step whose product is a new file, seam row and fence included', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'src/new.ts\n')
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'new.ts'), 'const a = 1\nconst b = 2\nconst c = 3\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('seam         held: 1 of 1 declared, no strays')
    expect(stdout).toContain('diff         +3 -0 across 1 file · inline below')
    expect(stdout).toContain('```diff')
    expect(stdout).toContain('+++ b/src/new.ts')
  })

  it('sees a change that has already been staged', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\n')
    writeFileSync(join(dir, 'README.md'), '# fixture\nchanged\n')
    git(dir, ['add', 'README.md'])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('seam         held: 1 of 1 declared, no strays')
    expect(stdout).toContain('diff         +1 -0 across 1 file · inline below')
    expect(stdout).toContain('+changed')
  })

  it('counts a file staged and then edited again once', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\n')
    writeFileSync(join(dir, 'README.md'), '# fixture\none\n')
    git(dir, ['add', 'README.md'])
    writeFileSync(join(dir, 'README.md'), '# fixture\none\ntwo\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('diff         +2 -0 across 1 file')
  })

  it('counts an untracked binary at 0/0, so no fence is promised', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'logo.png\n')
    writeFileSync(join(dir, 'logo.png'), Buffer.from([0x89, 0x50, 0x00, 0x4e, 0x47]))
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('diff         +0 -0 across 1 file')
    expect(stdout).not.toContain('inline below')
    expect(stdout).not.toContain('```diff')
  })

  it('renders no diff or seam row when the step has touched nothing', async () => {
    // The artifact-plane filter, now that untracked files count: the build's own
    // tracked artifacts are untracked until the plan commit, and they are not work.
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).not.toContain('diff  ')
    expect(stdout).not.toContain('seam  ')
  })

  it('keeps a diff past 20 lines out of the block, behind its counted row', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\n')
    const lines = Array.from({ length: 25 }, (_, i) => `line ${i + 1}`).join('\n')
    writeFileSync(join(dir, 'README.md'), `# fixture\n${lines}\n`)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('diff         +25 -0 across 1 file')
    expect(stdout).not.toContain('inline below')
    expect(stdout).not.toContain('```diff')
  })

  it('sizes the seam row by the declared tokens the diff actually touched', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'README.md\nsrc/b.ts\n') // two declared, one touched
    writeFileSync(join(dir, 'README.md'), '# fixture\nchanged\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('seam         held: 1 of 2 declared, no strays')
  })

  it('replaces an attested seam row with its own stray measurement, pointing at the one path', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'src/b.ts\n') // the granted seam…
    writeFileSync(join(dir, 'README.md'), '# fixture\nchanged\n') // …and a change outside it
    writeFileSync(detailPath(dir), GREEN_RECAP) // the model attested `held`
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('seam         strayed: 1 path outside the seam\n             → README.md')
    expect(stdout).toContain(stateHead('Verdict', '◐ A hair off (seam strayed)'))
  })

  it('lists two or more strays under the row instead of naming one', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(seamPath(dir), 'src/b.ts\n')
    writeFileSync(join(dir, 'other.md'), '# other\n')
    git(dir, ['add', '-A'])
    git(dir, ['commit', '-q', '-m', 'add other'])
    writeFileSync(join(dir, 'README.md'), '# fixture\nchanged\n')
    writeFileSync(join(dir, 'other.md'), '# other\nmore\n')
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('seam         strayed: 2 paths outside the seam\n             - README.md\n             - other.md')
  })

  it('carries the gate verdict in the check row as a count, naming a narrowed gate', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeCheckSummary(dir, true, [
      { name: 'lint', ok: true },
      { name: 'types', ok: true },
      { name: 'test', ok: true, skipped: true },
    ])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('check        green: 2 of 3 checks · without test')
    expect(stdout).not.toContain('plumbbob: check') // the standalone verdict line left the anatomy
  })

  it('collapses a long list of deselected slots to its count, keeping the row inside its budget', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const skipped = ['struct', 'dead', 'links', 'refs', 'types', 'docs', 'prose', 'mutation', 'coverage']
    writeCheckSummary(dir, true, [{ name: 'lint', ok: true }, ...skipped.map((name) => ({ name, ok: true, skipped: true }))])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    const row = stdout.split('\n').find((l) => l.startsWith('check'))
    expect(row).toBe('check        green: 1 of 10 checks · without 9 others')
    expect((row ?? '').length).toBeLessThanOrEqual(80)
  })

  it('collapses the judgment rows the model wrote, reading the constraint count from intent.md', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('proof        met') // the Summary above is its evidence
    expect(stdout).toContain('decisions    1 of 1 honored')
    expect(stdout).toContain('constraints  2 of 2 honored') // both declared under `## Constraints`
  })

  it('carries a judgment row\'s continuation lines through the detail file into the readout', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(
      detailPath(dir),
      GREEN_RECAP.replace(
        'constraints  all honored\n',
        ['constraints  bent: C1 (no-new-deps), a dep rode in', '             - C2 (markdown-only), the fence lost its rails', '             → .plumbbob/detail.md', ''].join('\n'),
      ),
    )
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(
      [
        'constraints  bent: C1 (no-new-deps), a dep rode in',
        '             - C2 (markdown-only), the fence lost its rails',
        '             → .plumbbob/detail.md',
      ].join('\n'),
    )
    expect(stdout).toContain(stateHead('Verdict', '○ Out of plumb (constraints bent)'))
  })

  it('renders the spent row from stats.json and the last gate', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(
      statsPath(dir),
      JSON.stringify({ '2': { startedAt: '2026-09-02T10:00:00.000Z', landedAt: '2026-09-02T11:28:00.000Z', redChecks: 2, driftWarnings: 1 } }),
    )
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }], 63_400)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('spent        88 min · 63s gate · 2 red runs · 1 drift warning')
  })

  it('vanishes the spent row when there is nothing to count', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).not.toContain('spent')
  })

  it('leaves plumbbob\'s own plan commits out of the out-of-band count', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), GREEN_RECAP)
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const anchor = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    writeFileSync(checkpointsPath(dir), `step 1 ${anchor}\n`)
    commitWith(dir, 'plan.txt', 'chore(plan): harvest the boundary', 'plumbbob plan')
    const { stdout: quiet } = captureIo(() => handoff(dir, []))
    expect(quiet).toContain(stateHead('Verdict', '● Plumb')) // routine housekeeping is not an advisory
    commitWith(dir, 'other.txt', 'fix: something the human did', 'no marker here')
    const { stdout: noisy } = captureIo(() => handoff(dir, ['--full'])) // the same pause again: ask for the card
    expect(noisy).toContain(stateHead('Verdict', '◐ A hair off (1 commit outside the ledger)'))
  })

  it('leaves the detail file with a blank line around each heading after a step pause', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const tight = `${GREEN_RECAP}## Summary\nThe limiter runs first.\n## 1 It limits.\nThe full story.\n## Recommendation\nApprove it. The gate is green.\n`
    writeFileSync(detailPath(dir), tight)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(readFileSync(detailPath(dir), 'utf8')).toBe(
      `${GREEN_RECAP}\n## Summary\n\nThe limiter runs first.\n\n## 1 It limits.\n\nThe full story.\n\n## Recommendation\n\nApprove it. The gate is green.\n`,
    )
    // The render reads the normalized text: the lead and the recommendation still come through.
    expect(stdout).toContain('**Summary**: The limiter runs first.')
    expect(stdout).toContain('**Recommendation**: Approve it. The gate is green.')
  })

  it('leaves the detail file with a blank line around each heading after a plan pause', async () => {
    const dir = await started(INTENT.replace('1. [x] First', '1. [ ] First'))
    writeFileSync(detailPath(dir), '# Detail · Plan · Handoff test\n\n## 1 A hole.\nWhat closing it takes.\n## Recommendation\nSharpen it.\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(code).toBe(0)
    expect(readFileSync(detailPath(dir), 'utf8')).toBe(
      '# Detail · Plan · Handoff test\n\n## 1 A hole.\n\nWhat closing it takes.\n\n## Recommendation\n\nSharpen it.\n',
    )
    expect(stdout).toContain('**Recommendation**: Sharpen it.')
  })

  it('writes nothing when the detail file is already clean or absent', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const { code } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(() => readFileSync(detailPath(dir), 'utf8')).toThrow() // no file made out of nothing
    const clean = `${GREEN_RECAP}${SUMMARY}\n## Recommendation\n\nApprove it.\n`
    writeFileSync(detailPath(dir), clean)
    captureIo(() => handoff(dir, []))
    expect(readFileSync(detailPath(dir), 'utf8')).toBe(clean)
  })

  it.skipIf(process.getuid?.() === 0)('renders the same pause when the normalized detail cannot be written back', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const tight = `${GREEN_RECAP}## Summary\nThe limiter runs first.\n## Recommendation\nApprove it.\n`
    // `--full`: the second render is the same pause, which would otherwise print the reminder.
    const render = (): { code: number; stdout: string } => captureIo(() => handoff(dir, ['--full']))
    writeFileSync(detailPath(dir), tight)
    chmodSync(detailPath(dir), 0o444)
    const locked = render()
    chmodSync(detailPath(dir), 0o644)
    writeFileSync(detailPath(dir), tight)
    const open = render()
    expect(locked.code).toBe(0)
    expect(locked).toEqual(open)
  })

  it('unwraps a hard-wrapped recommendation so it flows at the renderer width', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(
      detailPath(dir),
      `${GREEN_RECAP}\n## recommendation\n\nApprove it. The gate is green\nand the seam held,\nso nothing blocks the land.\n`,
    )
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain('**Recommendation**: Approve it. The gate is green and the seam held, so nothing blocks the land.')
  })

  it('keeps each command fence in the recommendation line for line, between blank lines, while the prose around it unwraps', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(
      detailPath(dir),
      [
        `${GREEN_RECAP}`,
        '## Recommendation',
        '',
        'Try the install, then approve it. Pack it',
        'first:',
        '   ```sh',
        'pnpm -C apps/atis pack --pack-destination /tmp',
        '   ```',
        'Then, in an empty directory:',
        '',
        '```sh',
        'npm install /tmp/robmclarty-atis-0.0.0.tgz',
        '  npx atis --version',
        '',
        '```',
        'The gate is green.',
        '',
      ].join('\n'),
    )
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(
      [
        '**Recommendation**: Try the install, then approve it. Pack it first:',
        '',
        '```sh',
        'pnpm -C apps/atis pack --pack-destination /tmp',
        '```',
        '',
        'Then, in an empty directory:',
        '',
        '```sh',
        'npm install /tmp/robmclarty-atis-0.0.0.tgz',
        '  npx atis --version',
        '',
        '```',
        '',
        'The gate is green.',
        '',
        MORE_DETAILS,
      ].join('\n'),
    )
  })

  it('closes a command fence left open, so the link beneath it still renders as a link', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(detailPath(dir), `${GREEN_RECAP}\n## Recommendation\n\nRun it:\n~~~~sh\nnpx atis --version\n`)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    expect(stdout).toContain(`**Recommendation**: Run it:\n\n~~~~sh\nnpx atis --version\n~~~~\n\n${MORE_DETAILS}`)
  })

  it('labels the recommendation on the plan pause too, as the ending of a decision turn', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), '## recommendation\n\nDecide it. Every open question is closed.\n')
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(code).toBe(0)
    expect(stdout).toContain('**Your Call**:')
    expect(stdout.trimEnd().endsWith(`**Recommendation**: Decide it. Every open question is closed.\n\n${MORE_DETAILS}`)).toBe(true)
  })

  it('refuses --plan and --driver together, since they name different tiers', async () => {
    const dir = await started()
    const { code, stderr } = captureIo(() => handoff(dir, ['--plan', '--driver']))
    expect(code).toBe(1)
    expect(stderr).toContain('different tiers')
  })

  it('refuses with no active session', async () => {
    const { code, stderr } = captureIo(() => handoff(makeTempRepo(), []))
    expect(code).toBe(1)
    expect(stderr).toContain('no active session')
  })
})

// Four steps, 1 done, and a build order putting 4 ahead of 3: what the plan
// reads once `plumbbob order 4 3` has run against it. Step 4 opens on line 11.
const REORDERED = `# Handoff order test

## Steps

1. [x] First — **done when:** a works.
   - seam: \`src/a.ts\`
2. [ ] Second — **done when:** b works.
   - seam: \`src/b.ts\`
3. [ ] Third — **done when:** c works.
   - seam: \`src/c.ts\`
4. [ ] Fourth — **done when:** d works.
   - seam: \`src/d.ts\`

## Build order

4, 3
`

const FOURTH_STEP_LINE = 11

// Two parks open and one harvested: `parked 2 of 3 open`.
const PARKS = '# Build log\n\n## Park list\n\n- [ ] one idea\n- [ ] another\n- [x] harvested already\n\n## Harvest\n\n- (none yet)\n'

/** The `details:` target Next Up points at for step 4 of REORDERED. */
function fourthStepPointer(dir: string): string {
  return `[intent.md:${FOURTH_STEP_LINE}](${relative(dir, intentPath(dir))}#L${FOURTH_STEP_LINE})`
}

describe('handoff — the rows beneath Next Up in the state table', () => {
  it('names each step bold, on the model its plan line names, with no count and no model row — D115 (card-weights)', async () => {
    const dir = await started()
    writeFileSync(stepPath(dir), '2\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    // Step 2 declares no model, so it is its number alone; step 3 declares sonnet.
    expect(stdout).toContain(
      [
        stateRow('Now', '**Step 2** - Second'),
        stateRow('Next Up', `**Step 3** on Sonnet - Third (details: ${thirdStepPointer(dir)})`),
      ].join('\n'),
    )
    expect(stdout).not.toContain(' of 3')
    expect(stdout).not.toContain('| Model |')
    expect(stdout).not.toContain('model: **')
  })

  it('names no model for a step still holding the template fill-in — D115 (card-weights)', async () => {
    const dir = await started(INTENT.replace('- model: sonnet — mechanical', '- model: <smallest that can carry it>'))
    writeFileSync(stepPath(dir), '2\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(stateRow('Next Up', `**Step 3** - Third (details: ${thirdStepPointer(dir)})`))
    expect(stdout).not.toContain('<smallest')
  })

  it('names the harvest on the Parked row once nothing is in flight, and asks for the landing first mid-step — D115 (card-weights)', async () => {
    const dir = await started()
    writeFileSync(buildLogPath(dir), PARKS)
    expect(captureIo(() => handoff(dir, [])).stdout).toContain(stateRow('Parked', '**2** of 3 open: /plumbbob:harvest'))
    writeFileSync(stepPath(dir), '2\n')
    expect(captureIo(() => handoff(dir, [])).stdout).toContain(
      stateRow('Parked', '**2** of 3 open: /plumbbob:harvest once this step lands'),
    )
    writeFileSync(buildLogPath(dir), PARKS.replace(/- \[ \]/g, '- [x]'))
    expect(captureIo(() => handoff(dir, ['--full'])).stdout).toContain(stateRow('Parked', '**0** of 3 open'))
  })

  it('rides the build order and the park count as rows beneath Next Up, each under its own label — D111 (state-table)', async () => {
    const dir = await started(REORDERED)
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(buildLogPath(dir), PARKS)
    const { code, stdout } = captureIo(() => handoff(dir, []))
    expect(code).toBe(0)
    // The order starts at the step the pointer names and leaves out the one in
    // flight; the table closes the card when the detail file is empty.
    const rows = [
      stateRow('Next Up', `**Step 4** - Fourth (details: ${fourthStepPointer(dir)})`),
      stateRow('Order', '4, 3'),
      stateRow('Parked', '**2** of 3 open: /plumbbob:harvest once this step lands'),
    ].join('\n')
    expect(stdout.endsWith(`\n${rows}\n\n`)).toBe(true)
  })

  it('omits the Order row when the sequence is the numbering, keeping the parks', async () => {
    const dir = await started(REORDERED.replace('4, 3', '3, 4'))
    writeFileSync(stepPath(dir), '2\n')
    writeFileSync(buildLogPath(dir), PARKS)
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain('| Next Up | **Step 3** - Third')
    expect(stdout).toContain(`) |\n${stateRow('Parked', '**2** of 3 open: /plumbbob:harvest once this step lands')}\n\n`)
    expect(stdout).not.toContain('| Order |')
  })

  it('renders Next Up alone beneath the Verdict and Now with nothing re-sequenced and nothing parked', async () => {
    const dir = await started(REORDERED.replace('4, 3', '3, 4'))
    writeFileSync(stepPath(dir), '2\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain('| Next Up | **Step 3** - Third (details: [intent.md:')
    expect(stdout).not.toContain('| Order |')
    expect(stdout).not.toContain('| Parked |')
    expect(stdout).not.toContain('  · ') // the note beneath Next Up retired into the rows
  })

  it('caps the order at five and counts the rest', async () => {
    const eight = [
      '# Long plan',
      '',
      '## Steps',
      '',
      ...Array.from({ length: 8 }, (_, i) => `${i + 1}. [ ] Step ${i + 1} — **done when:** ok.\n   - seam: \`src/s${i + 1}.ts\``),
      '',
      '## Build order',
      '',
      '8, 7, 6, 5, 4, 3, 2',
      '',
    ].join('\n')
    const dir = await started(eight)
    writeFileSync(stepPath(dir), '1\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain('| Next Up | **Step 8** - Step 8 (details: [intent.md:')
    expect(stdout).toContain(`\n${stateRow('Order', '8, 7, 6, 5, 4 (and 2 more)')}\n`)
  })

  it('still counts the parks when nothing is planned', async () => {
    const dir = await started(INTENT.replace('2. [ ]', '2. [x]').replace('3. [ ]', '3. [x]'))
    writeFileSync(checkpointsPath(dir), 'step 3 abc1234\n')
    writeFileSync(buildLogPath(dir), PARKS)
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(`${stateRow('Next Up', 'Nothing planned - /plumbbob:step or /plumbbob:finish')}\n${stateRow('Parked', '**2** of 3 open: /plumbbob:harvest')}\n`)
  })

  it('points --plan at the first step in build order, and the plan moves agree', async () => {
    const dir = await started(REORDERED)
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(stdout).toContain(
      `${stateHead('Next Up', `**Step 4** - Fourth (details: ${fourthStepPointer(dir)})`)}\n| --- | --- |\n${stateRow('Order', '4, 3, 2')}\n`,
    )
    expect(stdout).toContain('/plumbbob:build starts Step 4')
  })

  it('carries the rows on the boundary table, and keeps the driver pointer to one line', async () => {
    const dir = await started(REORDERED.replace('2. [ ]', '2. [x]'))
    writeFileSync(checkpointsPath(dir), 'step 2 abc1234\n')
    const boundary = captureIo(() => handoff(dir, [])).stdout
    expect(boundary).toContain('| **Verdict** |')
    expect(boundary).toContain(
      `${stateRow('Next Up', `**Step 4** - Fourth (details: ${fourthStepPointer(dir)})`)}\n${stateRow('Order', '4, 3')}\n`,
    )
    // The driver line follows the order for its pick and carries no rows.
    const driver = captureIo(() => handoff(dir, ['--driver'])).stdout
    expect(driver.trim()).toBe(`**Next Up**: **Step 4** - Fourth (details: ${fourthStepPointer(dir)})`)
  })
})

// Four steps cut into three ranges: a bare call at step 1, a span over 2 and
// 3, and a bare call at step 4. Each range's model differs from its first
// step's, and range 3 has none, so the bracket says whose model it bolds.
const RANGED = `# Handoff range test

## Steps

1. [ ] First — **done when:** a works.
   - seam: \`src/a.ts\`
   - model: sonnet
2. [ ] Second — **done when:** b works.
   - seam: \`src/b.ts\`
   - model: sonnet
3. [ ] Third — **done when:** c works.
   - seam: \`src/c.ts\`
   - model: haiku
4. [ ] Fourth — **done when:** d works.
   - seam: \`src/d.ts\`
   - model: sonnet

## Build ranges

Three commands drive the build.

1. \`/plumbbob:build 1\`, **stop:** at step 1's pause, approve the schema
   - model: opus
2. \`/plumbbob:build 2-3\`, **stop:** review the parser before the card reads it
   - model: fable
3. \`/plumbbob:build 4\`, **stop:** at step 4's pause, pick the label
`

/** The `details:` target Next Up points at for step `n` of RANGED. */
function rangedPointer(dir: string, n: number): string {
  return `[intent.md:${2 + 3 * n}](${relative(dir, intentPath(dir))}#L${2 + 3 * n})`
}

/** RANGED with the steps in `done` ticked. */
function rangedWith(done: ReadonlyArray<number>, intent = RANGED): string {
  return done.reduce((text, n) => text.replace(`${n}. [ ]`, `${n}. [x]`), intent)
}

describe('handoff — the range line beneath Next Up', () => {
  it('names range 1 whole at the plan pause, each model beside the step or range it is for, and looks good names the run — D98 (card-names-the-run)', async () => {
    const dir = await started(RANGED)
    const { stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(stdout).toContain(
      `${stateHead('Next Up', `**Step 1** on Sonnet - First (details: ${rangedPointer(dir, 1)})`)}\n| --- | --- |\n${stateRow('', '**Range 1** on Opus: /plumbbob:run (step 1 to its pause)')}\n`,
    )
    expect(stdout).toContain(`- \`looks good\` → I mark the plan decided${publishes(dir)}; /plumbbob:run runs range 1 from Step 1\n`)
  })

  it('names the run from where a mid-build refine left the plan, and keeps the build for a step in no range', async () => {
    // Mid-build the plan has landed, so the rows say nothing of what it publishes.
    const dir = await started(rangedWith([1, 2]))
    writeFileSync(checkpointsPath(dir), 'baseline abc1234\nplan def5678\n')
    expect(captureIo(() => handoff(dir, ['--plan'])).stdout).toContain('- `looks good` → I mark the plan decided; /plumbbob:run runs range 2 from Step 3\n')
    const open = await started(rangedWith([1, 2, 3], RANGED.replace(/^3\. `[\s\S]*$/m, '')))
    writeFileSync(checkpointsPath(open), 'baseline abc1234\nplan def5678\n')
    expect(captureIo(() => handoff(open, ['--plan'])).stdout).toContain('- `looks good` → I mark the plan decided; /plumbbob:build starts Step 4\n')
  })

  it('names the run that lands the step in flight and the rest of its range at a step pause, and offers it as a move', async () => {
    const dir = await started(rangedWith([1]))
    writeFileSync(stepPath(dir), '2\n')
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }])
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(
      `${stateRow('Now', '**Step 2** on Sonnet - Second')}\n${stateRow('Next Up', `**Step 3** on Haiku - Third (details: ${rangedPointer(dir, 3)})`)}\n${stateRow('', '**Range 2** on Fable: /plumbbob:run (steps 2-3)')}\n`,
    )
    expect(stdout).toContain(
      [
        '- `looks good` → I checkpoint Step 2; back to the boundary',
        '- `/plumbbob:run` → I checkpoint Step 2, then run the rest of range 2 to its stop',
        '- `expand`, or any question',
      ].join('\n'),
    )
  })

  it('offers no run while the check is red, since the step could not land', async () => {
    const dir = await started(rangedWith([1]))
    writeFileSync(stepPath(dir), '2\n')
    writeCheckSummary(dir, false, [{ name: 'test', ok: false }])
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(`\n${stateRow('', '**Range 2** on Fable: /plumbbob:run (steps 2-3)')}\n`)
    expect(stdout).not.toContain('`/plumbbob:run` →')
  })

  it("names the next range's run once the step lands at the pause on a range's last step, or a bare range's, and keeps the four moves — D122 (next-range-under-next-up)", async () => {
    const last = await started(rangedWith([1, 2]))
    writeFileSync(stepPath(last), '3\n')
    writeCheckSummary(last, true, [{ name: 'test', ok: true }])
    const atLast = captureIo(() => handoff(last, [])).stdout
    // Next Up is the next range's step, on its own model; the line beneath names that range, on its model, and when its run opens.
    expect(atLast).toContain(
      `${stateRow('Next Up', `**Step 4** on Sonnet - Fourth (details: ${rangedPointer(last, 4)})`)}\n${stateRow('', '**Range 3**: /plumbbob:run once step 3 lands')}\n`,
    )
    expect(atLast).not.toContain('`/plumbbob:run` →')
    const bare = await started(RANGED)
    writeFileSync(stepPath(bare), '1\n')
    writeCheckSummary(bare, true, [{ name: 'test', ok: true }])
    const atBare = captureIo(() => handoff(bare, [])).stdout
    expect(atBare).toContain(
      `${stateRow('Next Up', `**Step 2** on Sonnet - Second (details: ${rangedPointer(bare, 2)})`)}\n${stateRow('', '**Range 2** on Fable: /plumbbob:run once step 1 lands')}\n`,
    )
    expect(atBare).not.toContain('`/plumbbob:run` →')
  })

  it('names the next range on the boundary, its row ahead of the parks', async () => {
    const dir = await started(rangedWith([1]))
    writeFileSync(checkpointsPath(dir), 'step 1 abc1234\n')
    writeFileSync(buildLogPath(dir), PARKS)
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(
      [
        stateRow('Next Up', `**Step 2** on Sonnet - Second (details: ${rangedPointer(dir, 2)})`),
        stateRow('', '**Range 2** on Fable: /plumbbob:run (steps 2-3)'),
        stateRow('Parked', '**2** of 3 open: /plumbbob:harvest'),
      ].join('\n'),
    )
  })

  it("keeps the step's model when the range declares none", async () => {
    const dir = await started(rangedWith([1, 2, 3]))
    writeFileSync(checkpointsPath(dir), 'step 3 abc1234\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(
      `${stateRow('Next Up', `**Step 4** on Sonnet - Fourth (details: ${rangedPointer(dir, 4)})`)}\n${stateRow('', '**Range 3**: /plumbbob:run (step 4 to its pause)')}\n`,
    )
  })

  it("gives a flagged range the re-cut words in place of a command, and the step's model", async () => {
    const shared = rangedWith([1], RANGED.replace('`/plumbbob:build 4`', '`/plumbbob:build 3-4`'))
    const dir = await started(shared)
    writeFileSync(checkpointsPath(dir), 'step 1 abc1234\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(
      `${stateRow('Next Up', `**Step 2** on Sonnet - Second (details: ${rangedPointer(dir, 2)})`)}\n${stateRow('', '**Range 2** needs a re-cut (step 3 is also in range 3)')}\n`,
    )
  })

  it('says no range names a step that sits in none', async () => {
    const open = rangedWith([1, 2, 3], RANGED.replace(/^3\. `[\s\S]*$/m, ''))
    const dir = await started(open)
    writeFileSync(checkpointsPath(dir), 'step 3 abc1234\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toContain(
      `${stateRow('Next Up', `**Step 4** on Sonnet - Fourth (details: ${rangedPointer(dir, 4)})`)}\n${stateRow('', 'no range names step 4')}\n`,
    )
  })

  it("keeps the driver pointer to one line, and renders a plan holding only the template's placeholder as before", async () => {
    const dir = await started(rangedWith([1]))
    writeFileSync(checkpointsPath(dir), 'step 1 abc1234\n')
    const driver = captureIo(() => handoff(dir, ['--driver'])).stdout
    expect(driver.trim()).toBe(`**Next Up**: **Step 2** on Sonnet - Second (details: ${rangedPointer(dir, 2)})`)
    const placeholder = RANGED.replace(
      /## Build ranges[\s\S]*$/,
      "## Build ranges\n\n1. `/plumbbob:build <N-M>`, **stop:** <the call that is the human's here>\n   - model: <the strongest model any step inside it recommends>\n",
    )
    const plain = await started(rangedWith([1], placeholder))
    writeFileSync(checkpointsPath(plain), 'step 1 abc1234\n')
    const { stdout } = captureIo(() => handoff(plain, []))
    expect(stdout).toContain(
      `${stateRow('Next Up', `**Step 2** on Sonnet - Second (details: ${rangedPointer(plain, 2)})`)}`,
    )
    expect(stdout).not.toContain('|  |')
  })
})

describe('handoff — the Stop row on the boundary where a range landed', () => {
  /** The Stop row for RANGED's range 2, as a boundary's table prints it. */
  const stopOf = (dir: string) =>
    stateRow('Stop', `**Range 2** landed - review the parser before the card reads it (details: [intent.md:24](${relative(dir, intentPath(dir))}#L24))`)

  it('says why the build stops when the step that landed finished a range, between the Verdict and Next Up', async () => {
    const dir = await started(rangedWith([1, 2, 3]))
    writeFileSync(checkpointsPath(dir), 'step 3 abc1234\n')
    const { stdout } = captureIo(() => handoff(dir, []))
    expect(stdout).toMatch(/^\| \*\*Verdict\*\* \| .* \|\n\| --- \| --- \|\n/)
    expect(stdout).toContain(`\n${stopOf(dir)}\n| Next Up | **Step 4** on Sonnet - Fourth`)
  })

  it('prints the line when a step landed by hand finishes the range out of order', async () => {
    const dir = await started(rangedWith([1, 3, 2]))
    writeFileSync(checkpointsPath(dir), 'step 3 abc1234\nstep 2 def5678\n')
    expect(captureIo(() => handoff(dir, [])).stdout).toContain(stopOf(dir))
  })

  it('prints no Stop row for a landing that leaves the range open, a bare range, or a plan without ranges', async () => {
    const open = await started(rangedWith([1, 2]))
    writeFileSync(checkpointsPath(open), 'step 2 abc1234\n')
    expect(captureIo(() => handoff(open, [])).stdout).not.toContain('| Stop |')
    const bare = await started(rangedWith([1]))
    writeFileSync(checkpointsPath(bare), 'step 1 abc1234\n')
    expect(captureIo(() => handoff(bare, [])).stdout).not.toContain('| Stop |')
    const plain = await started(rangedWith([1, 2, 3], RANGED.replace(/## Build ranges[\s\S]*$/, '')))
    writeFileSync(checkpointsPath(plain), 'step 3 abc1234\n')
    expect(captureIo(() => handoff(plain, [])).stdout).not.toContain('| Stop |')
  })
})

const REMINDER = '**Next Up**: Back to **Step 2** - Second\n\n'

/** Step 2 at its pause: a one-line change in its seam, a detail file, and a green gate. */
async function paused(): Promise<string> {
  const dir = await started()
  writeFileSync(stepPath(dir), '2\n')
  writeFileSync(seamPath(dir), 'README.md\n')
  writeFileSync(join(dir, 'README.md'), '# fixture\nchanged\n')
  writeFileSync(detailPath(dir), `${GREEN_RECAP}${SUMMARY}\n## Recommendation\n\nApprove it.\n`)
  writeCheckSummary(dir, true, [{ name: 'test', ok: true }], 63_000)
  return dir
}

function render(dir: string, args: ReadonlyArray<string> = []): { code: number; stdout: string } {
  const { code, stdout } = captureIo(() => handoff(dir, args))
  return { code, stdout }
}

/** Whether a render is the whole card: it opens on the Summary, offers the moves, and names step 2 in its Now row. */
function isCard(stdout: string): boolean {
  return stdout.startsWith('**Summary**') && stdout.includes('**Your Call**:') && stdout.includes('| Now | **Step 2** - Second |')
}

describe('handoff — a card shown once', () => {
  it('prints the whole card on the first render and the reminder on a second — D110 (reply-after-the-card)', async () => {
    const dir = await paused()
    const first = render(dir)
    expect(first.code).toBe(0)
    expect(isCard(first.stdout)).toBe(true)
    expect(render(dir)).toEqual({ code: 0, stdout: REMINDER })
    expect(render(dir)).toEqual({ code: 0, stdout: REMINDER }) // however many replies it takes
  })

  it('keeps the reminder when a reply rewrote the detail file, and --full shows the change', async () => {
    const dir = await paused()
    render(dir)
    writeFileSync(detailPath(dir), `${GREEN_RECAP}${SUMMARY}\n## Recommendation\n\nApprove it. The fix landed.\n`)
    expect(render(dir).stdout).toBe(REMINDER)
    const full = render(dir, ['--full'])
    expect(isCard(full.stdout)).toBe(true)
    expect(full.stdout).toContain('**Recommendation**: Approve it. The fix landed.')
  })

  it('keeps the reminder when a reply changed the work, in the seam or outside it', async () => {
    const dir = await paused()
    render(dir)
    writeFileSync(join(dir, 'README.md'), '# fixture\nedited\nagain\n')
    expect(render(dir).stdout).toBe(REMINDER)
    writeFileSync(join(dir, 'other.txt'), 'a file outside the seam\n')
    expect(render(dir).stdout).toBe(REMINDER)
    expect(render(dir, ['--full']).stdout).toContain('diff         +3 -0 across 2 files')
  })

  it("keeps the reminder when a gate run moves the check row, as checkride's per-turn gate does", async () => {
    // The gate the Stop hook runs skips the test slot, so its summary reads
    // `green: 1 of 2 checks · without test` where the full run read `1 of 1`;
    // the pause is the one the human read either way.
    const dir = await paused()
    render(dir)
    writeCheckSummary(dir, true, [{ name: 'lint', ok: true }, { name: 'test', ok: true, skipped: true }], 2_000)
    expect(render(dir).stdout).toBe(REMINDER)
    writeCheckSummary(dir, false, [{ name: 'test', ok: false, output_file: 'test.json' }], 63_000)
    expect(render(dir).stdout).toBe(REMINDER)
    expect(render(dir, ['--full']).stdout).toContain('check        red: test failing')
  })

  it('keeps the reminder when only the spent row moved — D8 (stamp-skips-spent)', async () => {
    const dir = await paused()
    render(dir)
    // Turns ticked and the gate re-ran green in a different time: spent moves, the pause does not.
    writeFileSync(turnPath(dir), '5\n')
    writeFileSync(tickPath(dir), '2\n')
    writeCheckSummary(dir, true, [{ name: 'test', ok: true }], 64_000)
    expect(render(dir).stdout).toBe(REMINDER)
    const full = render(dir, ['--full'])
    expect(full.stdout).toContain('3 turns')
    expect(full.stdout).toContain('64s gate')
  })

  it('prints the card on --full whatever the stamp says, and the reminder after it', async () => {
    const dir = await paused()
    const first = render(dir)
    const full = render(dir, ['--full'])
    expect(full).toEqual(first)
    expect(render(dir).stdout).toBe(REMINDER)
  })

  it('names the step a verify pause was asked about, with nothing in flight', async () => {
    const dir = await paused()
    writeFileSync(stepPath(dir), '') // a hand-built diff: no STEP marker, the step named instead
    expect(isCard(render(dir, ['2']).stdout)).toBe(true)
    expect(render(dir, ['2']).stdout).toBe(REMINDER)
  })

  it('stamps only what a card showed: a driver pointer and the plan card leave the next render whole', async () => {
    const dir = await paused()
    render(dir, ['--driver'])
    render(dir, ['--plan'])
    expect(existsSync(pausePath(dir))).toBe(false)
    expect(isCard(render(dir).stdout)).toBe(true)
  })

  it('shortens a boundary already shown to its pointer, and --full brings the table back', async () => {
    const dir = await started()
    writeFileSync(checkpointsPath(dir), 'step 2 abc1234\n')
    const pointer = `**Next Up**: **Step 3** on Sonnet - Third (details: ${thirdStepPointer(dir)})\n\n`
    const first = render(dir).stdout
    expect(first.startsWith(stateHead('Verdict', '● Plumb'))).toBe(true)
    expect(readFileSync(pausePath(dir), 'utf8')).toBe('landed 2\n')
    expect(render(dir).stdout).toBe(pointer)
    expect(render(dir, ['--full']).stdout).toBe(first)
  })

  it('stamps the boundary at a checkpoint and clears the stamp at a revert and an abandon, so the next pause renders whole', async () => {
    for (const exit of ['checkpoint', 'revert', 'abandon'] as const) {
      const dir = await paused()
      writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
      render(dir)
      expect(existsSync(pausePath(dir))).toBe(true)
      const { code } =
        exit === 'checkpoint'
          ? await captureIoAsync(() => checkpoint(dir, ['2']))
          : captureIo(() => (exit === 'revert' ? revert(dir, []) : abandon(dir, [])))
      expect(code).toBe(0)
      if (exit === 'checkpoint') {
        // The boundary the checkpoint printed is the card now shown: a later
        // handoff here ends on its pointer, and step 3's pause renders whole.
        // The landing answered step 2's pause card, which had shown, and says so
        // (D119 (short-stop-after-a-halt)).
        expect(readFileSync(pausePath(dir), 'utf8')).toBe('landed 2 answered\n')
        expect(render(dir).stdout.startsWith('**Next Up**: **Step 3** on Sonnet - Third')).toBe(true)
      } else {
        expect(existsSync(pausePath(dir))).toBe(false)
      }
    }
  })

  it('reads a landing that answered its pause card, and only a landing carries the mark — D119 (short-stop-after-a-halt)', async () => {
    const dir = await started()
    writePause(dir, undefined, { kind: 'landed', step: 2, answered: true })
    expect(readFileSync(pausePath(dir), 'utf8')).toBe('landed 2 answered\n')
    expect(readPause(dir)).toEqual({ kind: 'landed', step: 2, answered: true })
    writeFileSync(pausePath(dir), '2 answered\n') // a pause cannot answer itself
    expect(readPause(dir)).toEqual({ kind: 'pause', step: 2 })
    // A landing whose own pause card never showed carries no mark.
    const clean = await paused()
    writeFileSync(settingsPath(clean), JSON.stringify({ check: 'true' }))
    expect((await captureIoAsync(() => checkpoint(clean, ['2']))).code).toBe(0)
    expect(readFileSync(pausePath(clean), 'utf8')).toBe('landed 2\n')
  })

  it('reads a stamp written before the reminder held, a step and a hash, as that step\'s pause', async () => {
    const dir = await paused()
    writeFileSync(pausePath(dir), `2 ${'a'.repeat(64)}\n`)
    expect(render(dir).stdout).toBe(REMINDER)
  })

  it('keeps the stamp out of git, so no step commit sweeps it in', async () => {
    const dir = await paused()
    render(dir)
    const stamp = relative(dir, pausePath(dir))
    expect(() => git(dir, ['check-ignore', '-q', stamp])).not.toThrow()
  })

  it('prints the card on every render when the stamp cannot be written', async () => {
    const dir = await paused()
    mkdirSync(pausePath(dir)) // a directory where the stamp goes: every write fails
    const first = render(dir)
    expect(first.code).toBe(0)
    expect(isCard(first.stdout)).toBe(true)
    expect(render(dir)).toEqual(first) // never the reminder, never an error
  })
})

/** Tick the turn ledger to `turn`, the way the UserPromptSubmit hook would. */
function atTurn(dir: string, turn: number): void {
  writeFileSync(turnPath(dir), `${turn}\n`)
}

describe('handoff — the ending it records for the relay check', () => {
  it('records the step card with its tier, its render, the command that reprints it, the turn, and the text it printed', async () => {
    const dir = await paused()
    atTurn(dir, 7)
    const { stdout } = render(dir)
    expect(isCard(stdout)).toBe(true)
    expect(readRelay(dir)).toEqual({
      turn: 7,
      tier: 'decision',
      render: 'card',
      command: 'plumbbob handoff --full',
      text: stdout,
    })
  })

  it('records the reminder as a decision ending that plain handoff reprints', async () => {
    const dir = await paused()
    atTurn(dir, 7)
    render(dir)
    atTurn(dir, 8) // the human asked a question: a new turn at the same pause
    expect(render(dir).stdout).toBe(REMINDER)
    expect(readRelay(dir)).toEqual({
      turn: 8,
      tier: 'decision',
      render: 'reminder',
      command: 'plumbbob handoff',
      text: REMINDER,
    })
  })

  it('carries the step number a verify pause was named by, so the retry lands on the same pause', async () => {
    const dir = await paused()
    writeFileSync(stepPath(dir), '') // a hand-built diff: nothing in flight, the step named instead
    atTurn(dir, 3)
    const card = render(dir, ['2'])
    expect(readRelay(dir)).toMatchObject({ render: 'card', command: 'plumbbob handoff --full 2', text: card.stdout })
    render(dir, ['2'])
    expect(readRelay(dir)).toMatchObject({ render: 'reminder', command: 'plumbbob handoff 2', text: REMINDER })
  })

  it('carries a build named by flag, since the cursor may point at another', async () => {
    const dir = await paused()
    const slug = activeBuild(dir) ?? ''
    atTurn(dir, 3)
    render(dir, ['--build', slug])
    expect(readRelay(dir)?.command).toBe(`plumbbob handoff --full --build ${slug}`)
  })

  it('records the plan card as a decision ending that --plan reprints', async () => {
    const dir = await started()
    atTurn(dir, 2)
    const { stdout } = render(dir, ['--plan'])
    expect(readRelay(dir)).toEqual({
      turn: 2,
      tier: 'decision',
      render: 'plan',
      command: 'plumbbob handoff --plan',
      text: stdout,
    })
  })

  it('records the boundary, the fresh pointer, and the driver pointer with no command, since none is a pause', async () => {
    const dir = await started()
    atTurn(dir, 4)
    const pointer = render(dir).stdout
    expect(readRelay(dir)).toEqual({ turn: 4, tier: 'orientation', render: 'pointer', text: pointer })
    writeFileSync(checkpointsPath(dir), 'step 1 abc1234\n')
    const boundary = render(dir).stdout
    expect(boundary).toContain('| **Verdict** |')
    expect(readRelay(dir)).toEqual({ turn: 4, tier: 'orientation', render: 'boundary', text: boundary })
    // The same boundary again is its pointer alone, a driver ending that holds nothing open.
    const again = render(dir).stdout
    expect(readRelay(dir)).toEqual({ turn: 4, tier: 'driver', render: 'pointer', text: again })
    const driver = render(dir, ['--driver']).stdout
    expect(readRelay(dir)).toEqual({ turn: 4, tier: 'driver', render: 'driver', text: driver })
  })

  it('keeps the last ending a turn printed, so a park after the pause is what the turn is judged by', async () => {
    const dir = await paused()
    atTurn(dir, 5)
    render(dir)
    const parked = captureIo(() => park(dir, ['should the reminder name the check?']))
    expect(parked.code).toBe(0)
    expect(parked.stdout).toContain('**Parked**: should the reminder name the check?')
    expect(readRelay(dir)).toEqual({ turn: 5, tier: 'driver', render: 'park', text: parked.stdout })
  })

  it('records a revert and an abandon as driver endings, each the text it printed', async () => {
    for (const exit of ['revert', 'abandon'] as const) {
      const dir = await paused()
      atTurn(dir, 6)
      render(dir)
      const { code, stdout } = captureIo(() => (exit === 'revert' ? revert(dir, []) : abandon(dir, [])))
      expect(code).toBe(0)
      expect(readRelay(dir)).toEqual({ turn: 6, tier: 'driver', render: exit, text: stdout })
    }
  })

  it('records nothing without a turn ledger, since there is no turn to check the ending against', async () => {
    const dir = await paused()
    expect(isCard(render(dir).stdout)).toBe(true)
    expect(existsSync(relayPath(dir))).toBe(false)
  })

  it('prints the same ending and exits 0 when the record cannot be written', async () => {
    const dir = await paused()
    atTurn(dir, 9)
    mkdirSync(relayPath(dir)) // a directory where the record goes: every write fails
    const failed = render(dir)
    expect(failed.code).toBe(0)
    expect(isCard(failed.stdout)).toBe(true)
    rmSync(relayPath(dir), { recursive: true })
    const recorded = render(dir, ['--full'])
    expect(recorded).toEqual(failed)
    expect(readRelay(dir)?.text).toBe(recorded.stdout)
    // A transition verb's ending is just as untouched by a failed record.
    rmSync(relayPath(dir))
    mkdirSync(relayPath(dir))
    const parked = captureIo(() => park(dir, ['a tangent']))
    expect(parked).toEqual({ code: 0, stdout: '**Parked**: a tangent\n\n**Next Up**: Back to **Step 2** - Second\n\n', stderr: '' })
  })

  it('keeps the record out of git, so no step commit sweeps it in', async () => {
    const dir = await paused()
    atTurn(dir, 1)
    render(dir)
    expect(() => git(dir, ['check-ignore', '-q', relative(dir, relayPath(dir))])).not.toThrow()
  })

  it('reads a record whose header does not parse as no record', async () => {
    const dir = await started()
    writeFileSync(relayPath(dir), 'turn seven\ntier decision\nrender card\n\n**Next Up**: x\n\n')
    expect(readRelay(dir)).toBeNull()
    writeFileSync(relayPath(dir), 'turn 7\ntier loud\nrender card\n\n**Next Up**: x\n\n')
    expect(readRelay(dir)).toBeNull()
    writeFileSync(relayPath(dir), 'turn 7\ntier decision\nrender card') // no blank line, no text
    expect(readRelay(dir)).toBeNull()
  })
})

// Steps 1 to 3 landed, range 2 (steps 2 and 3) the last range a landing
// completed, and range 3 a bare call still to come. Range 2's item opens on
// line 18 and step 4 on line 11.
const STOPPED = `# Handoff stop test

## Steps

1. [x] First — **done when:** a works.
   - seam: \`src/a.ts\`
2. [x] Second — **done when:** b works.
   - seam: \`src/b.ts\`
3. [x] Third — **done when:** c works.
   - seam: \`src/c.ts\`
4. [ ] Fourth — **done when:** d works.
   - seam: \`src/d.ts\`
   - model: sonnet

## Build ranges

1. \`/plumbbob:build 1\`, **stop:** at step 1's pause, approve the schema
2. \`/plumbbob:build 2-3\`, **stop:** review the parser before the card reads it
   - model: fable
3. \`/plumbbob:build 4\`, **stop:** at step 4's pause, pick the label
`

// Range 2's detail: the header naming the range, its three judgment rows, the
// Summary, two highlights, a proposal for each open park (the first with the
// title and the why the lean table shows, the second in the one-line shape a
// detail had before them), and the move.
const RANGE_DETAIL = `# Detail · Range 2 · review the parser before the card reads it

── recap · range 2 of 3 ──
proof        met
decisions    none exercised
constraints  all honored

## Summary

The parser reads the plan, and the card reads the parser.

## 1 Step 2 parses the section.

The parser's story.

## 2 Step 3 renders it.

The card's story.

## Harvest

- P1 → tangent: the card renders it
  - title: card renders
  - why: the dashboard prints the link raw
- P2 → blocker: step 4 builds on it

## Recommendation

Approve it. Both steps held their seams.
`

/** Range 2 of `intent` landed: a real commit per step on the ledger, their stats, the parks, a green gate, and the range's detail. */
async function stopped(intent = STOPPED, detail = RANGE_DETAIL): Promise<{ dir: string; shas: ReadonlyArray<string> }> {
  const dir = await started(intent)
  mkdirSync(join(dir, 'src'), { recursive: true })
  const shas = ['a', 'b', 'c'].map((name, i) => {
    writeFileSync(join(dir, 'src', `${name}.ts`), `export const ${name} = ${i}\n`)
    git(dir, ['add', '-A'])
    git(dir, ['commit', '-q', '-m', `step ${i + 1}`])
    return execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
  })
  writeFileSync(checkpointsPath(dir), shas.map((sha, i) => `step ${i + 1} ${sha}\n`).join(''))
  writeFileSync(
    statsPath(dir),
    JSON.stringify({
      '2': { startedAt: '2026-10-18T10:00:00.000Z', landedAt: '2026-10-18T10:20:00.000Z' },
      '3': { startedAt: '2026-10-18T10:21:00.000Z', landedAt: '2026-10-18T10:45:00.000Z' },
    }),
  )
  writeFileSync(buildLogPath(dir), PARKS)
  writeCheckSummary(dir, true, [{ name: 'test', ok: true }], 60_000)
  writeFileSync(detailPath(dir), detail)
  return { dir, shas }
}

/** The stop card range 2 of STOPPED renders, whole. */
function stopCardOf(dir: string, shas: ReadonlyArray<string>): string {
  const intent = relative(dir, intentPath(dir))
  const log = relative(dir, buildLogPath(dir))
  return [
    '**Summary**: The parser reads the plan, and the card reads the parser.',
    '',
    '**Readout**:',
    '',
    '```text',
    'steps        2 of 2 landed',
    `             - 2 ${shas[1]?.slice(0, 7)} · 3 ${shas[2]?.slice(0, 7)}`,
    'check        green: 1 of 1 checks, 2 landings',
    'proof        met',
    'decisions    none exercised',
    'constraints  all honored',
    'seam         held: 2 of 2 steps, no strays',
    'diff         +2 -0 across 2 files',
    '             - src/b.ts +1 -0',
    '             - src/c.ts +1 -0',
    'spent        45 min · green first run at every landing',
    '```',
    '',
    '**Harvested**: **2** of 3 parked ideas open',
    '',
    '| Park | Why it matters | Lean |',
    '| --- | --- | --- |',
    `| **P1**: [card renders](${log}#L5) | the dashboard prints the link raw | tangent: the card renders it |`,
    `| **P2**: [another](${log}#L6) | not given | blocker: step 4 builds on it |`,
    '',
    '**Your Call**:',
    '',
    'Approving locks in each lean above; to change one, say so first (`make P1 a blocker`).',
    '',
    '- `looks good` → I record the review and every lean as proposed, folding a blocker into the plan; back to the boundary',
    '- `/plumbbob:run` → I record them the same way, then run range 3 to its stop',
    '- anything that reads as direction → I change the lean and say what moved; nothing is recorded until you approve',
    '- `expand`, or any question → I show more of what is there; nothing changes, and `show the stop` brings all of this back',
    '',
    '| **Verdict** | ● Plumb |',
    '| --- | --- |',
    `| Stop | **Range 2** landed - review the parser before the card reads it (details: [intent.md:18](${intent}#L18)) |`,
    `| Next Up | **Step 4** on Sonnet - Fourth (details: [intent.md:11](${intent}#L11)) |`,
    '|  | **Range 3**: /plumbbob:run (step 4 to its pause) |',
    '',
    '**Recommendation**: Approve it. Both steps held their seams.',
    '',
    MORE_DETAILS,
    '',
    '',
  ].join('\n')
}

const STOP_REMINDER = "**Next Up**: Back to **Range 2**'s stop - review the parser before the card reads it\n\n"

/** The short stop card: the whole card less its Summary, its Readout, and its recommendation. */
function shortStopCardOf(dir: string, shas: ReadonlyArray<string>): string {
  const whole = stopCardOf(dir, shas)
  const harvested = whole.indexOf('**Harvested**:')
  const recommendation = whole.indexOf('**Recommendation**:')
  return `${whole.slice(harvested, recommendation)}${MORE_DETAILS}\n\n`
}

describe("handoff --stop — the stop card that closes a run's range", () => {
  it('renders the card whole, in the order the spec stacks it — D100 (stop-card)', async () => {
    const { dir, shas } = await stopped()
    const { code, stdout } = render(dir, ['--stop'])
    expect(code).toBe(0)
    expect(stdout).toBe(stopCardOf(dir, shas))
  })

  it('prints the card short when the landing answered its own pause card, and --full prints it whole — D119 (short-stop-after-a-halt)', async () => {
    // Step 3 halted at its pause, the card showed, and `looks good` landed it:
    // the human read its Summary, Readout, and recommendation a moment ago.
    const { dir, shas } = await stopped()
    writeFileSync(pausePath(dir), 'landed 3 answered\n')
    const { code, stdout } = render(dir, ['--stop'])
    expect(code).toBe(0)
    expect(stdout).toBe(shortStopCardOf(dir, shas))
    expect(stdout).not.toContain('**Summary**')
    expect(stdout).not.toContain('**Readout**')
    expect(stdout).not.toContain('**Recommendation**')
    expect(readStop(dir)).toMatchObject({ range: 2 }) // it stamps the stop like the whole card
    expect(render(dir, ['--stop'])).toEqual({ code: 0, stdout: STOP_REMINDER })
    expect(render(dir, ['--stop', '--full']).stdout).toBe(stopCardOf(dir, shas))
  })

  it('prints the card whole after a landing that answered no pause card — D119 (short-stop-after-a-halt)', async () => {
    for (const stamp of ['landed 3\n', '3\n', 'landed 2 answered\n']) {
      const { dir, shas } = await stopped()
      writeFileSync(pausePath(dir), stamp)
      expect(render(dir, ['--stop']).stdout).toBe(stopCardOf(dir, shas))
    }
  })

  it('prints the short card as Your Call, the table, and the link when no park is open — D119 (short-stop-after-a-halt)', async () => {
    const { dir } = await stopped()
    writeFileSync(buildLogPath(dir), PARKS.replace(/- \[ \]/g, '- [x]'))
    writeFileSync(pausePath(dir), 'landed 3 answered\n')
    const { stdout } = render(dir, ['--stop'])
    expect(stdout.startsWith('**Your Call**:\n')).toBe(true)
    expect(stdout).not.toContain('**Harvested**')
    expect(stdout.endsWith(`|\n\n${MORE_DETAILS}\n\n`)).toBe(true)
  })

  it('renders once: a second render at the stop is the reminder, and --full reprints the card — D110 (reply-after-the-card)', async () => {
    const { dir, shas } = await stopped()
    render(dir, ['--stop'])
    expect(render(dir, ['--stop'])).toEqual({ code: 0, stdout: STOP_REMINDER })
    expect(render(dir, ['--stop', '--full']).stdout).toBe(stopCardOf(dir, shas))
  })

  it('keeps the reminder when a reply changed a lean, and --full shows it as it will be recorded, the example recast against it', async () => {
    const { dir } = await stopped()
    render(dir, ['--stop'])
    writeFileSync(detailPath(dir), RANGE_DETAIL.replace('P1 → tangent: the card renders it', 'P1 → blocker: step 4 reads it'))
    expect(render(dir, ['--stop']).stdout).toBe(STOP_REMINDER)
    const { stdout } = render(dir, ['--stop', '--full'])
    expect(stdout).toContain(`| **P1**: [card renders](${relative(dir, buildLogPath(dir))}#L5) | the dashboard prints the link raw | blocker: step 4 reads it |`)
    // The example is the first open park recast as the class its lean is not (D106 (leans-harvested)).
    expect(stdout).toContain('Approving locks in each lean above; to change one, say so first (`make P1 a tangent`).')
  })

  it("stamps the stop with its range and the turn it printed in, for the record's latch — D103 (stop-latched)", async () => {
    const { dir } = await stopped()
    atTurn(dir, 7)
    render(dir, ['--stop'])
    expect(readStop(dir)).toMatchObject({ range: 2, turn: 7 })
    atTurn(dir, 8)
    render(dir, ['--stop']) // the reminder leaves the stamp as the card wrote it
    expect(readStop(dir)?.turn).toBe(7)
    render(dir, ['--stop', '--full']) // a card printed again restamps its turn
    expect(readStop(dir)?.turn).toBe(8)
    expect(() => git(dir, ['check-ignore', '-q', relative(dir, stopPath(dir))])).not.toThrow()
  })

  it('records the card in RELAY with the command that reprints it as it printed, and the reminder with --stop — D119 (short-stop-after-a-halt)', async () => {
    const { dir } = await stopped()
    const slug = activeBuild(dir) ?? ''
    atTurn(dir, 5)
    const card = render(dir, ['--stop']).stdout
    expect(readRelay(dir)).toEqual({ turn: 5, tier: 'decision', render: 'stop', command: 'plumbbob handoff --stop', text: card })
    // A card shown whole on request reprints whole.
    render(dir, ['--stop', '--full'])
    expect(readRelay(dir)).toMatchObject({ render: 'stop', command: 'plumbbob handoff --stop --full' })
    atTurn(dir, 6)
    render(dir, ['--stop', '--build', slug])
    expect(readRelay(dir)).toEqual({
      turn: 6,
      tier: 'decision',
      render: 'stop-reminder',
      command: `plumbbob handoff --stop --build ${slug}`,
      text: STOP_REMINDER,
    })
  })

  it('prints the card again, in the same form, when asked again in the turn it printed in — D119 (short-stop-after-a-halt)', async () => {
    // The relay check's retry runs in the turn the card printed in, before the
    // human has read it, so it gets the card and not the reminder.
    const { dir, shas } = await stopped()
    writePause(dir, undefined, { kind: 'landed', step: 3, answered: true })
    atTurn(dir, 7)
    expect(render(dir, ['--stop']).stdout).toBe(shortStopCardOf(dir, shas))
    expect(render(dir, ['--stop']).stdout).toBe(shortStopCardOf(dir, shas))
    atTurn(dir, 8)
    expect(render(dir, ['--stop']).stdout).toBe(STOP_REMINDER)
    // A whole card reprints whole the same way.
    const whole = await stopped()
    atTurn(whole.dir, 3)
    expect(render(whole.dir, ['--stop']).stdout).toBe(stopCardOf(whole.dir, whole.shas))
    expect(render(whole.dir, ['--stop']).stdout).toBe(stopCardOf(whole.dir, whole.shas))
  })

  it('keeps the reminder for a second render on a host with no turn ledger', async () => {
    const { dir } = await stopped()
    render(dir, ['--stop'])
    expect(render(dir, ['--stop']).stdout).toBe(STOP_REMINDER)
  })

  it('renders without its Harvest part when no park is open, and the moves record the review alone — D100 (stop-card)', async () => {
    const { dir } = await stopped()
    writeFileSync(buildLogPath(dir), PARKS.replace(/- \[ \]/g, '- [x]'))
    const { stdout } = render(dir, ['--stop'])
    expect(stdout).not.toContain('**Harvested**')
    expect(stdout).not.toContain('Approving locks in')
    expect(stdout).toContain('```\n\n**Your Call**:\n\n- `looks good`')
    expect(stdout).toContain(
      [
        '**Your Call**:',
        '',
        '- `looks good` → I record the review; back to the boundary',
        '- `/plumbbob:run` → I record it the same way, then run range 3 to its stop',
        '- anything that reads as direction → I change the review and say what moved; nothing is recorded until you approve',
        '- `expand`, or any question → I show more of what is there; nothing changes, and `show the stop` brings all of this back',
      ].join('\n'),
    )
  })

  it('reads a park the detail left out as `no lean proposed`, named by its own text, and a lean with no reason as its class alone', async () => {
    const detail = RANGE_DETAIL.replace('- P1 → tangent: the card renders it\n', '').replace('P2 → blocker: step 4 builds on it', 'P2 → pivot')
    const { dir } = await stopped(STOPPED, detail)
    const { stdout } = render(dir, ['--stop'])
    const log = relative(dir, buildLogPath(dir))
    expect(stdout).toContain(`| **P1**: [one idea](${log}#L5) | not given | no lean proposed |`)
    expect(stdout).toContain(`| **P2**: [another](${log}#L6) | not given | pivot |\n`)
    // A park with no lean recasts as a blocker, the change the card could take.
    expect(stdout).toContain('(`make P1 a blocker`)')
  })

  it('renders a detail written with the `- park 6 →` wire the same as the `- P6 →` one', async () => {
    const legacy = RANGE_DETAIL.replace('- P1 →', '- park 1 →').replace('- P2 →', '- park 2 →')
    const { dir, shas } = await stopped(STOPPED, legacy)
    expect(render(dir, ['--stop']).stdout).toBe(stopCardOf(dir, shas))
  })

  it("names the finish on the plan's last range, with nothing planned beneath it — D102 (settle-in-one-reply)", async () => {
    const last = STOPPED.replace('4. [ ] Fourth', '4. [x] Fourth').replace(/3\. `\/plumbbob:build 4`.*$/m, '3. `/plumbbob:build 4-4`, **stop:** the final read')
    const { dir } = await stopped(last)
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'd.ts'), 'export const d = 3\n')
    git(dir, ['add', '-A'])
    git(dir, ['commit', '-q', '-m', 'step 4'])
    const sha = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    writeFileSync(checkpointsPath(dir), `${readFileSync(checkpointsPath(dir), 'utf8')}step 4 ${sha}\n`)
    writeFileSync(detailPath(dir), RANGE_DETAIL.replace('Range 2 · review the parser before the card reads it', 'Range 3 · the final read').replace('range 2 of 3', 'range 3 of 3'))
    const { code, stdout } = render(dir, ['--stop'])
    expect(code).toBe(0)
    expect(stdout).toContain('| Stop | **Range 3** landed - the final read')
    expect(stdout).toContain(`${stateRow('Next Up', 'Nothing planned - /plumbbob:step or /plumbbob:finish')}\n\n**Recommendation**`)
    expect(stdout).toContain('- `/plumbbob:finish` → I record them the same way, then write the report and close the build')
    expect(stdout).not.toContain('/plumbbob:run')
  })

  it('refuses when no range that lands its steps just landed, with a step in flight, or with nothing landed', async () => {
    const open = await started(STOPPED.replace('3. [x] Third', '3. [ ] Third'))
    writeFileSync(checkpointsPath(open), 'step 2 abc1234\n')
    const opened = captureIo(() => handoff(open, ['--stop']))
    expect(opened).toEqual({
      code: 1,
      stdout: '',
      stderr: 'plumbbob: no stop card to render (step 2 landed last, and completed no range)\n  → plumbbob handoff renders this boundary\n',
    })
    const bare = await started(STOPPED.replace(/\[x\]/g, '[ ]').replace('1. [ ] First', '1. [x] First'))
    writeFileSync(checkpointsPath(bare), 'step 1 abc1234\n')
    expect(captureIo(() => handoff(bare, ['--stop'])).stderr).toContain("(range 1 of 3 is bare, and its stop was step 1's pause)")
    const { dir } = await stopped()
    writeFileSync(stepPath(dir), '4\n')
    expect(captureIo(() => handoff(dir, ['--stop'])).stderr).toBe(
      'plumbbob: no stop card to render (step 4 is in flight)\n  → plumbbob handoff renders its pause\n',
    )
    const fresh = await started(STOPPED)
    expect(captureIo(() => handoff(fresh, ['--stop'])).stderr).toContain('(no step has landed)')
  })

  it('refuses a detail file written for anything but the range that landed', async () => {
    for (const detail of [`# Detail · Step 3 · Third\n\n${SUMMARY}`, RANGE_DETAIL.replace('Range 2 ·', 'Range 1 ·'), '']) {
      const { dir } = await stopped(STOPPED, detail)
      atTurn(dir, 3)
      const refused = captureIo(() => handoff(dir, ['--stop']))
      expect(refused.code).toBe(1)
      expect(refused.stderr).toBe(
        "plumbbob: no stop card to render (the detail file is not range 2's)\n  → write range 2's detail in .plumbbob/detail.md, then plumbbob handoff --stop\n",
      )
      expect(existsSync(stopPath(dir))).toBe(false)
      expect(readRelay(dir)).toBeNull()
    }
  })

  it('refuses beside --plan or --driver, which name other tiers', async () => {
    const { dir } = await stopped()
    for (const other of ['--plan', '--driver']) {
      const refused = captureIo(() => handoff(dir, ['--stop', other]))
      expect(refused.code).toBe(1)
      expect(refused.stderr).toBe(`plumbbob: handoff: ${other} and --stop name different tiers; pass one.\n`)
    }
  })
})

// A boundary harvest's wire: the header that names it, and a proposal for each open park in PARKS.
const HARVEST_DETAIL = '# Detail · Harvest\n\n## Harvest\n\n- P1 → tangent: later\n  - title: one\n  - why: it can wait\n- P2 → blocker: step 3 reads it\n'

describe("handoff --harvest — a boundary harvest's leans", () => {
  it('renders the lean table the stop card carries, then the moves that settle it in one reply — D112 (lean-table)', async () => {
    const dir = await started()
    writeFileSync(buildLogPath(dir), PARKS)
    writeFileSync(detailPath(dir), HARVEST_DETAIL)
    atTurn(dir, 3)
    const { code, stdout } = render(dir, ['--harvest'])
    const log = relative(dir, buildLogPath(dir))
    expect(code).toBe(0)
    expect(stdout).toBe(
      [
        '**Harvested**: **2** of 3 parked ideas open',
        '',
        '| Park | Why it matters | Lean |',
        '| --- | --- | --- |',
        `| **P1**: [one](${log}#L5) | it can wait | tangent: later |`,
        `| **P2**: [another](${log}#L6) | not given | blocker: step 3 reads it |`,
        '',
        '**Your Call**:',
        '',
        'Approving locks in each lean above; to change one, say so first (`make P1 a blocker`).',
        '',
        '- `looks good` → I record every lean as proposed, folding a blocker into the plan',
        '- anything that reads as direction → I change the lean and say what moved; nothing is recorded until you approve',
        '- `expand`, or any question → I show more of what is there; nothing changes',
        '',
        '',
      ].join('\n'),
    )
    // A driver ending: nothing is pending to hold the turn for, and no stamp is written.
    expect(readRelay(dir)).toEqual({ turn: 3, tier: 'driver', render: 'harvest-card', text: stdout })
    expect(existsSync(pausePath(dir))).toBe(false)
  })

  it("refuses a detail file that is no harvest's, and a list with no park open", async () => {
    const dir = await started()
    writeFileSync(buildLogPath(dir), PARKS)
    writeFileSync(detailPath(dir), RANGE_DETAIL)
    expect(captureIo(() => handoff(dir, ['--harvest']))).toEqual({
      code: 1,
      stdout: '',
      stderr:
        "plumbbob: no harvest to render (the detail file is not a harvest's)\n  → write the proposals in .plumbbob/detail.md under `# Detail · Harvest`, then plumbbob handoff --harvest\n",
    })
    writeFileSync(detailPath(dir), HARVEST_DETAIL)
    writeFileSync(buildLogPath(dir), PARKS.replace(/- \[ \]/g, '- [x]'))
    expect(captureIo(() => handoff(dir, ['--harvest'])).stderr).toBe(
      'plumbbob: no harvest to render (no park is open)\n  → plumbbob park "<one line>" captures one\n',
    )
  })
})

describe("handoff — the stop's record and its readers", () => {
  it('records the card as the human settled it, with the full story beneath — D104 (harvest-records)', async () => {
    const { dir, shas } = await stopped()
    const record = stopRecord(dir, activeBuild(dir), RANGE_DETAIL, PARKS) ?? ''
    const card = stopCardOf(dir, shas)
    // The record keeps the highlights the card leaves in the detail file.
    expect(record.startsWith('**Summary**: The parser reads the plan, and the card reads the parser.\n\n1. Step 2 parses')).toBe(true)
    // The Readout and the Harvested part read as the card showed them, with the
    // Verdict between them as a line, since the record keeps no table. Each park
    // links to the list's heading, since a line number in the log would drift.
    const readout = card.slice(card.indexOf('**Readout**'), card.indexOf('\n\n**Harvested**'))
    const harvested = card
      .slice(card.indexOf('**Harvested**'), card.indexOf('\n\n**Your Call**'))
      .replaceAll(`${relative(dir, buildLogPath(dir))}#L5`, '#park-list')
      .replaceAll(`${relative(dir, buildLogPath(dir))}#L6`, '#park-list')
    expect(record).toContain(
      `${readout}\n\n**Verdict**: ● Plumb\n\n${harvested}\n\n**Recommendation**: Approve it. Both steps held their seams.\n\n**1.** Step 2 parses the section.\n\nThe parser's story.`,
    )
    expect(record).not.toContain('| Next Up |')
    expect(record).not.toContain('**Your Call**')
    expect(record).not.toContain(MORE_DETAILS)
    expect(stopRecord(dir, activeBuild(dir), `# Detail · Step 3 · Third\n${SUMMARY}`, PARKS)).toBeNull()
  })

  it('numbers every park ever parked, harvested ones included, so a handle never moves', () => {
    const log = '# Build log\n\n## Park list\n\n> how to park\n- [x] first\n- [ ] second (tangent)\n  - [ ] indented, and counted as the note counts it\n- [X] third\n- [ ] fourth\n\n## Harvest\n\n- [ ] not a park either\n'
    expect(parkList(log)).toEqual([
      { handle: 1, line: 6, open: false, text: 'first' },
      { handle: 2, line: 7, open: true, text: 'second (tangent)' },
      { handle: 3, line: 8, open: true, text: 'indented, and counted as the note counts it' },
      { handle: 4, line: 9, open: false, text: 'third' },
      { handle: 5, line: 10, open: true, text: 'fourth' },
    ])
    expect(parkList('# Build log\n')).toEqual([])
  })

  it('reads each proposal under the Harvest section by its handle, and nothing outside it', () => {
    const detail = [
      '# Detail · Range 2 · x',
      '',
      '- P9 → pivot: not in the section',
      '',
      '## Harvest',
      '',
      '- P6 → tangent: the bracket already points at the item',
      '  - title: Stop note',
      '  - why: the note says why the build stops',
      '- park 7 → Blocker: step 10 assumes it',
      '- why: flush, so it is no field of P7',
      '- P8 -> later',
      '  - Why: read whatever its case',
      '- P 10 → tangent: a handle with a space is not one',
      '- an aside, not a proposal',
      '',
      '## Recommendation',
      '',
      '- P1 → tangent: not in the section either',
    ].join('\n')
    // The card's `P6` handle, with the `park 7` wire a detail written before it carried still read (D105 (park-handles)).
    // The field lines indented beneath a proposal are its title and why (D112 (lean-table)).
    expect(harvestProposals(detail)).toEqual([
      { handle: 6, kind: 'tangent', reason: 'the bracket already points at the item', title: 'Stop note', why: 'the note says why the build stops' },
      { handle: 7, kind: 'blocker', reason: 'step 10 assumes it', title: '', why: '' },
      { handle: 8, kind: 'later', reason: '', title: '', why: 'read whatever its case' },
    ])
    expect(harvestProposals('# Detail · Range 2 · x\n')).toEqual([])
  })

  it('escapes a pipe in a park, so its row keeps its three cells', async () => {
    const { dir } = await stopped(STOPPED, RANGE_DETAIL.replace('  - title: card renders\n', ''))
    writeFileSync(buildLogPath(dir), PARKS.replace('- [ ] one idea', '- [ ] test isFile()||isFIFO() first'))
    const { stdout } = render(dir, ['--stop'])
    expect(stdout).toContain(
      `| **P1**: [test isFile()\\|\\|isFIFO() first](${relative(dir, buildLogPath(dir))}#L5) | the dashboard prints the link raw | tangent: the card renders it |`,
    )
  })

  it("reads the range a detail reviews off its header, and nothing off a step's or a harvest's", () => {
    expect(parseDetailRange(RANGE_DETAIL)).toBe(2)
    expect(parseDetailRange('\n# Detail · Range 12 · at Step 3, a call\n')).toBe(12)
    expect(parseDetailRange('# Detail · Step 3 · Range 2 of the parser')).toBeNull()
    expect(parseDetailRange('# Detail · Harvest\n')).toBeNull()
    expect(parseDetailRange('')).toBeNull()
  })
})

describe('handoff --plan — a recommendation dated to the plan it read', () => {
  const READ = '# Detail · Plan · Handoff test\n\n## 1 Step 2 names no test\n\nIts seam holds no test file.\n\n## Recommendation\n\nSharpen step 2 first. Its proof names no test.\n'
  const FRESH = `**Recommendation**: Sharpen step 2 first. Its proof names no test.\n\n${MORE_DETAILS}`
  const STALE = `**Recommendation**: none current. The cold read predates the last plan change.\n\n${MORE_DETAILS}`

  /** The plan card as it prints now, trailing whitespace dropped. */
  function card(dir: string): string {
    const { code, stdout } = captureIo(() => handoff(dir, ['--plan']))
    expect(code).toBe(0)
    return stdout.trimEnd()
  }

  it('prints a fresh read as written, on the first card and on a reprint', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), READ)
    expect(card(dir).endsWith(FRESH)).toBe(true)
    expect(readFileSync(pausePath(dir), 'utf8')).toMatch(/^plan ([0-9a-f]{16}) [0-9a-f]{16} \1\n$/)
    expect(card(dir).endsWith(FRESH)).toBe(true)
  })

  it('withholds a read the plan has moved past, keeps the link, and says so on every reprint', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), READ)
    card(dir)
    writeFileSync(intentPath(dir), INTENT.replace('b works', 'the b test passes'))
    const stale = card(dir)
    expect(stale.endsWith(STALE)).toBe(true)
    expect(stale).not.toContain('Sharpen step 2 first')
    // The reprint stamps the plan it showed, and the read is no younger for it.
    expect(card(dir).endsWith(STALE)).toBe(true)
    expect(readFileSync(detailPath(dir), 'utf8')).toBe(READ)
  })

  it('reads a rewritten detail file as a new read of the plan as it stands', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), READ)
    card(dir)
    writeFileSync(intentPath(dir), INTENT.replace('b works', 'the b test passes'))
    expect(card(dir).endsWith(STALE)).toBe(true)
    writeFileSync(detailPath(dir), READ.replace('Sharpen step 2 first. Its proof names no test.', 'Approve it. Step 2 names its test now.'))
    expect(card(dir).endsWith(`**Recommendation**: Approve it. Step 2 names its test now.\n\n${MORE_DETAILS}`)).toBe(true)
  })

  it('takes the read back as fresh when the plan returns to the text it read', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), READ)
    card(dir)
    writeFileSync(intentPath(dir), `${INTENT}\n<!-- a stray -->\n`)
    expect(card(dir).endsWith(STALE)).toBe(true)
    writeFileSync(intentPath(dir), INTENT)
    expect(card(dir).endsWith(FRESH)).toBe(true)
  })

  it('treats a read with no stamp as fresh and stamps it on first sight, so a card from an older CLI is not called stale on a guess', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), READ)
    // What a CLI before the stamp left: the hash of a plan, and nothing of the read.
    writeFileSync(pausePath(dir), 'plan 0123456789abcdef\n')
    expect(card(dir).endsWith(FRESH)).toBe(true)
    writeFileSync(intentPath(dir), INTENT.replace('b works', 'the b test passes'))
    expect(card(dir).endsWith(STALE)).toBe(true)
  })

  it('says nothing of a stale read when there is no read: an empty detail file ends the card on its table', async () => {
    const dir = await started()
    card(dir)
    writeFileSync(intentPath(dir), INTENT.replace('b works', 'the b test passes'))
    const out = card(dir)
    expect(out).not.toContain('**Recommendation**')
    expect(out).not.toContain(MORE_DETAILS)
  })

  it("shows nothing of a step's, a range's or a harvest's detail under the plan card, since none is a read of the plan", async () => {
    const dir = await started() // step 1 done, 2 and 3 planned
    writeFileSync(stepPath(dir), '2\n')
    for (const header of ['# Detail · Step 2 · Second', '# Detail · Range 1 · the review', '# Detail · Harvest']) {
      writeFileSync(detailPath(dir), `${header}\n\n## Recommendation\n\nApprove the step. The gate is green.\n`)
      const out = card(dir)
      expect(out, header).not.toContain('**Recommendation**')
      expect(out, header).not.toContain(MORE_DETAILS)
    }
    // A file with no header may be the plan's read, as it always could.
    writeFileSync(detailPath(dir), '## Recommendation\n\nApprove it. The plan is sound.\n')
    expect(card(dir).endsWith(`**Recommendation**: Approve it. The plan is sound.\n\n${MORE_DETAILS}`)).toBe(true)
  })

  it('judges nothing over a decided plan, whose card keeps the stamp it found', async () => {
    const dir = await started()
    writeFileSync(detailPath(dir), READ)
    card(dir)
    writeFileSync(checkpointsPath(dir), 'baseline abc1234\nplan def5678\n')
    const stamp = readFileSync(pausePath(dir), 'utf8')
    writeFileSync(intentPath(dir), INTENT.replace('b works', 'the b test passes'))
    expect(card(dir).endsWith(FRESH)).toBe(true)
    expect(readFileSync(pausePath(dir), 'utf8')).toBe(stamp)
  })
})
