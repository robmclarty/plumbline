import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { checkpoint } from '../checkpoint.ts'
import { handoff } from '../handoff.ts'
import { exportPlan } from '../export.ts'
import { start } from '../start.ts'
import {
  buildLogPath,
  checkpointsPath,
  detailPath,
  grantPath,
  handoffPath,
  hasSession,
  intentPath,
  readRelay,
  readStats,
  runPath,
  stampStepStat,
  stepPath,
  tickPath,
  turnPath,
} from '../../lib/sidecar.ts'
import { gitPath } from '../../lib/git.ts'
import { freshPlan, planJsonPath } from '../../lib/planfile.ts'
import { advisory, ending, notice, transition } from '../../lib/notice.ts'
import { setLocalSetting, settingsPath } from '../../lib/settings.ts'
import { cleanupTempRepos, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { cleanupFixtures, makeFixtureRepo, runCli } from '../../../test/helpers/fixture-repo.ts'
import { captureIo, captureIoAsync } from '../../../test/helpers/capture-io.ts'
import { runCliWithSocketStdin } from '../../../test/helpers/socket-stdin.ts'

afterAll(cleanupTempRepos)
afterAll(cleanupFixtures)

const INTENT = `# Checkpoint test

## Steps

1. [ ] First — **done when:** a works.
   - seam: \`src/a.ts\`
`

// A started session with one planned step and a green stub gate. In the tracked
// layout the build folder rides the tree, so overwriting intent/settings
// dirties it: checkpoint stages that alongside the step's work.
/** The 9-char SHA the ledger recorded under `label`, the same short form the verb prints. */
function ledgerSha(dir: string, label: string): string {
  return (new RegExp(`${label} ([0-9a-f]{40})`).exec(readFileSync(checkpointsPath(dir), 'utf8'))?.[1] ?? '').slice(0, 9)
}

/** The `details:` pointer the lead line carries: the Log line holding `label`, as `path:line` from the repo root. */
function logPointer(dir: string, label: string): string {
  const at = readFileSync(buildLogPath(dir), 'utf8').split('\n').findIndex((l) => l.includes(label)) + 1
  return `[build-log.md:${at}](${relative(dir, buildLogPath(dir))}#L${at})`
}

// A pause's detail file for step 1: the three judgment rows under the header
// rule, the Summary lead, one section, and the recommendation.
const DETAIL = `# Detail · Step 1 · First

── recap · step 1 of 1 ──
proof        met
decisions    none exercised
constraints  all honored

## Summary

A works now.

## 1 The first move

The whole story.

## Recommendation

Approve it. Nothing is off.
`

// A plan pause's detail file: the cold read's one finding and its recommendation.
const PLAN_DETAIL = `# Detail · Plan · Checkpoint test

## 1 The done-when names no test

Nothing in the seam is a test file.

## Recommendation

Sharpen step 1 first. Its done-when names no test.
`

async function startedGreen(): Promise<string> {
  const dir = makeTempRepo()
  await captureIoAsync(() => start(dir, ['Checkpoint test', '--slug', 'checkpoint-test']))
  writeFileSync(intentPath(dir), INTENT)
  writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
  return dir
}

describe('checkpoint', () => {
  it('commits pending work, records the SHA, flips the step, stays at the boundary', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n') // dirty the tracked tree
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(hasSession(dir)).toBe(true)
    expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/step 1 [0-9a-f]{40}/)
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x]')
    // Asserted through the formatter, so moving the shape stays one edit: what
    // this pins is the whole ending checkpoint prints for itself, the SHA
    // shortened to exactly 9 hex chars (a full 40-char SHA here would mean the
    // slice was dropped). `work.txt` is outside the step's declared seam, so the
    // stray advisory rides too, and the Verdict wears the rung it earned.
    expect(stdout).toBe(
      ending({
        lead: transition({ label: 'Checkpoint', fact: 'Step 1 complete', detail: [ledgerSha(dir, 'step 1'), `details: ${logPointer(dir, 'step 1 checkpointed')}`] }),
        advisories: [
          advisory({
            fact: "staged paths reach outside Step 1's seam",
            detail: ['work.txt'],
            remedy: 'the checkpoint captures them, so revise the plan with /plumbbob:step if that is real scope drift',
          }),
        ],
        state: [
          { label: 'Verdict', value: '◐ A hair off (seam strayed)' },
          { label: 'Next Up', value: 'Nothing planned - /plumbbob:step or /plumbbob:finish' },
        ],
      }),
    )
  })

  it('refreshes a stale info/exclude so an in-flight control file never rides the step commit — D33 (info-exclude)', async () => {
    const dir = await startedGreen()
    // A session started by an older plumbbob, upgraded mid-build: its exclude
    // predates the control file the new version writes.
    const exclude = gitPath(dir, 'info/exclude')
    const stale = readFileSync(exclude, 'utf8')
      .split('\n')
      .filter((line) => line.trim() !== '.plumbbob/builds/*/handoff.json')
    writeFileSync(exclude, stale.join('\n'))
    writeFileSync(handoffPath(dir), '{}\n')
    writeFileSync(join(dir, 'work.txt'), 'pending\n')

    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))

    expect(code).toBe(0)
    // stageAll's `-A` would have swept the handoff ledger into the commit.
    const tracked = execFileSync('git', ['ls-files'], { cwd: dir, encoding: 'utf8' })
    expect(tracked).not.toContain('handoff.json')
    expect(tracked).toContain('work.txt') // the step's actual work still landed
  })

  it('flips the build-log mirror to ☑ and returns Current step to the boundary — D69 (cli-owned-buildlog)', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toContain('- ☑ 1. First')
    expect(log).toContain('**Current step:** none (at the boundary)')
    expect(log).not.toContain('- ☐ 1. <step>')
  })

  it('titles the commit subject `type(scope): description` from intent.md, keeping plumbbob/step in the body — D68 (conventional-subjects)', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n') // ensure a fresh commit is made
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
    // Conventional subject: scope is the build slug, type defaults to `feat`, the
    // sentence-case title is de-capitalised. No `plumbbob`/`step N` in the subject.
    expect(subject).toBe('feat(checkpoint-test): first')
    expect(subject).not.toMatch(/plumbbob|step 1/)
    const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
    expect(body).toContain('plumbbob step 1') // the relocated identifier keeps `git log --grep` working
  })

  it('composes a deterministic body — marker, done-when, seam, diffstat — when no --body is given', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
    expect(body.startsWith('plumbbob step 1')).toBe(true) // the marker leads the body
    expect(body).toContain('proof: a works.')
    expect(body).toContain('seam: src/a.ts')
    expect(body).toContain('work.txt') // the staged diffstat names the changed file
  })

  it('falls back to `chore(scope): checkpoint` when intent carries no title', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), '# Untitled steps\n\n## Steps\n\n1. [ ] — **done when:** a works.\n')
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
    expect(subject).toBe('chore(checkpoint-test): checkpoint')
  })

  // The scope fallback chain: title-scope → build-default `**Scope:**`
  // → build slug → bare. The slug rung is already pinned by the tests above (no
  // `**Scope:**` field: an intent without the header keeps the slug-scope
  // behavior); these pin the other rungs.
  describe('the scope fallback chain — D68 (conventional-subjects)', () => {
    it("a step's own `(scope)` prefix wins over the build-default `**Scope:**` header", async () => {
      const dir = await startedGreen()
      writeFileSync(
        intentPath(dir),
        '# Checkpoint test\n\n**Scope:** build-default\n\n## Steps\n\n1. [ ] fix(widget): correct it — **done when:** a works.\n   - seam: `src/a.ts`\n',
      )
      writeFileSync(join(dir, 'work.txt'), 'pending\n')
      await captureIoAsync(() => checkpoint(dir, ['1']))
      const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
      expect(subject).toBe('fix(widget): correct it')
    })

    it('a scopeless title falls to the `**Scope:**` header ahead of the build slug', async () => {
      const dir = await startedGreen()
      writeFileSync(
        intentPath(dir),
        '# Checkpoint test\n\n**Scope:** build-default\n\n## Steps\n\n1. [ ] First — **done when:** a works.\n   - seam: `src/a.ts`\n',
      )
      writeFileSync(join(dir, 'work.txt'), 'pending\n')
      await captureIoAsync(() => checkpoint(dir, ['1']))
      const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
      expect(subject).toBe('feat(build-default): first')
    })

    it('an unfilled `**Scope:**` placeholder parses as absent and falls to the slug rung', async () => {
      const dir = await startedGreen()
      writeFileSync(
        intentPath(dir),
        '# Checkpoint test\n\n**Scope:** <scope>\n\n## Steps\n\n1. [ ] First — **done when:** a works.\n   - seam: `src/a.ts`\n',
      )
      writeFileSync(join(dir, 'work.txt'), 'pending\n')
      await captureIoAsync(() => checkpoint(dir, ['1']))
      const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
      expect(subject).toBe('feat(checkpoint-test): first') // the placeholder is absent: slug wins
    })

    it('the `--plan` commit subject uses the same build-default `**Scope:**` header', async () => {
      const dir = await startedGreen()
      writeFileSync(
        intentPath(dir),
        '# Checkpoint test\n\n**Scope:** build-default\n\n## Steps\n\n1. [ ] First — **done when:** a works.\n   - seam: `src/a.ts`\n',
      )
      await captureIoAsync(() => checkpoint(dir, ['--plan']))
      const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
      expect(subject).toBe('chore(build-default): plan')
    })
  })

  it("appends a dated history line to the build-log's Log, naming the step", async () => {
    const dir = await startedGreen()
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toMatch(/- \d{4}-\d{2}-\d{2} — step 1 checkpointed · [0-9a-f]{9} — First/)
  })

  it("records the pause beneath the Log line — Summary, Readout, Verdict, Recommendation, the stories — and clears the detail file", async () => {
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    writeFileSync(detailPath(dir), DETAIL)
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    const log = readFileSync(buildLogPath(dir), 'utf8')
    // The record nests under the dated line as its own content, two spaces in,
    // in the order the pause showed it; the detail bracket is gone because the
    // record is where the detail now lives.
    expect(log).toMatch(/- \d{4}-\d{2}-\d{2} — step 1 checkpointed · [0-9a-f]{9} — First\n\n  \*\*Summary\*\*: A works now\.\n\n  1\. The first move\n/)
    expect(log).toContain('  **Readout**:\n\n  ```text\n') // bare, as on the card: the dated line above names the step
    expect(log).not.toContain('**Now**')
    expect(log).toContain('  proof        met\n')
    // Measured, not recalled, and the measure sees a new file: src/a.ts is the
    // step's whole product and git has never seen it before.
    expect(log).toContain('  diff         +1 -0 across 1 file\n')
    expect(log).toContain('  seam         held: 1 of 1 declared, no strays\n')
    expect(log).toContain('  **Verdict**: ')
    expect(log).toContain('  **Recommendation**: Approve it. Nothing is off.\n\n  **1.** The first move\n\n  The whole story.')
    expect(log).not.toContain('(details:')
    expect(existsSync(detailPath(dir))).toBe(false)
    // The lead line points at the entry; the commit body keeps its marker and
    // the lead prose only, since the ledger is the archive now.
    expect(stdout).toContain(`details: ${logPointer(dir, 'step 1 checkpointed')}`)
    const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
    expect(body).not.toContain('The whole story')
  })

  it('re-aims a relative link from the detail file at the build folder the log lives in — D116 (links-re-rooted)', async () => {
    // detail.md sits at `.plumbbob/`; the log one folder deeper, in the build's
    // own folder. A link written right for the first is wrong in the second
    // unless the record moves it, while a URL and a link inside code stay put.
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    const intent = relative(join(dir, '.plumbbob'), intentPath(dir))
    const story = `It settles [the first decision](${intent}#d1), per [the spec](https://example.com/spec), not \`[a sample](${intent})\`.`
    writeFileSync(detailPath(dir), DETAIL.replace('The whole story.', story))
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(dirname(buildLogPath(dir))).toBe(dirname(intentPath(dir))) // the log and the plan share the build folder
    expect(log).toContain('[the first decision](intent.md#d1)')
    expect(log).toContain('[the spec](https://example.com/spec)')
    expect(log).toContain(`\`[a sample](${intent})\``)
  })

  it('records no leftover detail written for another step, and clears it anyway — D81 (detail-file)', async () => {
    // A detail file whose header names a step that already landed: a clean
    // halt once wrote one after its own checkpoint, and the next step to land
    // must not inherit that story as its record.
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    writeFileSync(detailPath(dir), DETAIL.replace('# Detail · Step 1 · First', '# Detail · Step 7 · Elsewhere'))
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toMatch(/- \d{4}-\d{2}-\d{2} — step 1 checkpointed · [0-9a-f]{9} — First/)
    expect(log).not.toContain('A works now')
    expect(log).not.toContain('**Recommendation**')
    expect(existsSync(detailPath(dir))).toBe(false)
  })

  it("leaves a range's detail and a boundary harvest's in place, and records neither under the step — D104 (harvest-records)", async () => {
    for (const header of ['# Detail · Range 2 · review the parser', '# Detail · Harvest']) {
      const dir = await startedGreen()
      mkdirSync(join(dir, 'src'), { recursive: true })
      writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
      const detail = DETAIL.replace('# Detail · Step 1 · First', header)
      writeFileSync(detailPath(dir), detail)
      const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
      expect(code).toBe(0)
      const log = readFileSync(buildLogPath(dir), 'utf8')
      expect(log).toMatch(/- \d{4}-\d{2}-\d{2} — step 1 checkpointed · [0-9a-f]{9} — First/)
      expect(log).not.toContain('A works now')
      expect(readFileSync(detailPath(dir), 'utf8')).toBe(detail)
    }
  })

  it('still records a detail file that names no step at all', async () => {
    const dir = await startedGreen()
    writeFileSync(detailPath(dir), DETAIL.replace('# Detail · Step 1 · First\n\n', ''))
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(readFileSync(buildLogPath(dir), 'utf8')).toContain('  **Summary**: A works now.')
  })

  it('records the cold read beneath a plan line in the Log and clears the detail file', async () => {
    const dir = await startedGreen()
    writeFileSync(detailPath(dir), PLAN_DETAIL)
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['--plan']))
    expect(code).toBe(0)
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toMatch(/- \d{4}-\d{2}-\d{2} — plan committed · [0-9a-f]{9}\n\n  \*\*Recommendation\*\*: Sharpen step 1 first\./)
    expect(log).toContain('  **1.** The done-when names no test\n\n  Nothing in the seam is a test file.')
    expect(existsSync(detailPath(dir))).toBe(false)
    expect(stdout).toContain(`details: ${logPointer(dir, 'plan committed')}`)
  })

  it('records a read its card showed fresh, and says a read the plan moved past predates the change', async () => {
    const fresh = await startedGreen()
    writeFileSync(detailPath(fresh), PLAN_DETAIL)
    captureIo(() => handoff(fresh, ['--plan']))
    expect((await captureIoAsync(() => checkpoint(fresh, ['--plan']))).code).toBe(0)
    expect(readFileSync(buildLogPath(fresh), 'utf8')).toContain('  **Recommendation**: Sharpen step 1 first.')

    // The read is of the plan the card showed; the plan landed is another.
    const stale = await startedGreen()
    writeFileSync(detailPath(stale), PLAN_DETAIL)
    captureIo(() => handoff(stale, ['--plan']))
    writeFileSync(intentPath(stale), INTENT.replace('# Checkpoint test', '# Checkpoint test\n\n<!-- sharpened -->'))
    expect((await captureIoAsync(() => checkpoint(stale, ['--plan']))).code).toBe(0)
    const log = readFileSync(buildLogPath(stale), 'utf8')
    expect(log).toContain('  **Recommendation**: none current. The cold read predates the last plan change.')
    expect(log).not.toContain('Sharpen step 1 first')
    expect(log).not.toContain('The done-when names no test')
    expect(existsSync(detailPath(stale))).toBe(false)
  })

  it('whitelists its own staged artifact writes — no scope-drift warning (step 7)', async () => {
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n') // matches the step's `src/a.ts` seam
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    // The build folder (intent.md, build-log.md) is staged too, but it lives under
    // `.plumbbob/` and must never read as drift.
    expect(stdout).not.toContain('outside Step')
  })

  it('warns (but still commits) when staged work reaches outside the step seam', async () => {
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    writeFileSync(join(dir, 'stray.ts'), 'out of seam\n') // not in `src/a.ts`, not artifact
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0) // guidance, not a gate: the checkpoint still lands
    expect(stdout).toContain("Staged paths reach outside Step 1's seam")
    expect(stdout).toContain('stray.ts')
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x]') // committed despite the drift
  })

  it('clears the entry stamp alongside STEP/SEAM — the next build re-stamps — D64 (approval-latch)', async () => {
    const dir = await startedGreen()
    writeFileSync(tickPath(dir), '4\n') // as `build <n>` stamps when the ledger is live
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(existsSync(tickPath(dir))).toBe(false)
    // The stamp is excluded control: stageAll must not have swept it into the commit.
    const names = execFileSync('git', ['show', '--pretty=format:', '--name-only', 'HEAD'], {
      cwd: dir,
      encoding: 'utf8',
    })
    expect(names).not.toContain('TICK')
  })

  it('refuses on a red check', async () => {
    const dir = await startedGreen()
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'false' }))
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(stderr).toBe(notice({ fact: 'checkpoint refused', detail: ['the check is red'], remedy: 'fix it, then run it again' }))
  })

  it('refuses distinctly when the gate itself breaks (checkride exit 2)', async () => {
    const dir = await startedGreen()
    writeFileSync(settingsPath(dir), JSON.stringify({ auto: false })) // no check key → checkride
    writeFileSync(join(dir, 'checkride.config.json'), '{not json')
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(stderr).toContain('gate itself broke')
  })

  it('resolves the first undone step when none is given (clean tree records HEAD)', async () => {
    const dir = await startedGreen()
    const { code } = await captureIoAsync(() => checkpoint(dir, []))
    expect(code).toBe(0)
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x]')
  })

  it('refuses with no active session — and says so, not some later error', async () => {
    const { code, stderr } = await captureIoAsync(() => checkpoint(makeTempRepo(), ['1']))
    expect(code).toBe(1)
    expect(stderr).toContain('no active session')
  })

  it('refuses when no step can be resolved — all steps already done', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), '# Done\n\n## Steps\n\n1. [x] First — **done when:** a works.\n')
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, []))
    expect(code).toBe(1)
    expect(stderr).toContain('no step to checkpoint')
  })

  it('prefers the explicit arg — multi-digit — over the first undone step', async () => {
    const dir = await startedGreen()
    writeFileSync(
      intentPath(dir),
      '# Two\n\n## Steps\n\n1. [ ] First — **done when:** a.\n10. [ ] Tenth — **done when:** j.\n',
    )
    await captureIoAsync(() => checkpoint(dir, ['10']))
    const intent = readFileSync(intentPath(dir), 'utf8')
    expect(intent).toContain('10. [x]')
    expect(intent).toContain('1. [ ]')
  })

  it('does not mistake digits inside a -m message for the step number', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['-m', 'fix part 2']))
    expect(code).toBe(0)
    expect(stdout).toContain('**Checkpoint**: Step 1 complete')
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x]')
    const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
    expect(subject).toBe('fix part 2')
  })

  it('reads the in-flight STEP file (trailing newline and all) when no arg is given', async () => {
    const dir = await startedGreen()
    writeFileSync(
      intentPath(dir),
      '# Two\n\n## Steps\n\n1. [ ] First — **done when:** a.\n2. [ ] Second — **done when:** b.\n',
    )
    writeFileSync(stepPath(dir), '2\n') // as `build` writes it (must survive the trim)
    await captureIoAsync(() => checkpoint(dir, []))
    const intent = readFileSync(intentPath(dir), 'utf8')
    expect(intent).toContain('2. [x]')
    expect(intent).toContain('1. [ ]')
  })

  it('records the existing HEAD without a new commit when the tree is truly clean', async () => {
    const dir = await startedGreen()
    execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' })
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'work already committed'], { stdio: 'ignore' })
    const head = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    const after = execFileSync('git', ['-C', dir, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
    expect(after).toBe(head) // no synthetic commit on a clean tree
    expect(readFileSync(checkpointsPath(dir), 'utf8')).toContain(`step 1 ${head}`)
  })

  it('omits done-when and seam from the fallback body when the step declares neither', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), '# Bare\n\n## Steps\n\n1. [ ] Bare step\n')
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
    expect(body).not.toContain('proof:')
    expect(body).not.toContain('seam:')
    expect(body).toContain('work.txt') // the diffstat still lands
  })

  it('reads a numeric -m value as the message, never the step', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    const { code } = await captureIoAsync(() => checkpoint(dir, ['-m', '2']))
    expect(code).toBe(0)
    // The step resolves from intent (step 1); the "2" lands as the commit subject.
    expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/step 1 [0-9a-f]{40}/)
    const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
    expect(subject).toBe('2')
  })

  it('--body on an interactive TTY degrades to the fallback body instead of blocking', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    const stdin = process.stdin as unknown as { isTTY?: boolean }
    const hadTty = stdin.isTTY
    stdin.isTTY = true // a terminal never sends EOF: the read must be skipped, not hung
    try {
      const { code } = await captureIoAsync(() => checkpoint(dir, ['1', '--body']))
      expect(code).toBe(0)
    } finally {
      stdin.isTTY = hadTty
    }
    const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
    expect(body).toContain('proof: a works.') // the deterministic fallback took over
  })

  it('warns when the intent flip fails, instead of letting the dashboard lie', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    chmodSync(intentPath(dir), 0o444) // the flip's write will fail
    try {
      const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
      expect(code).toBe(0) // the checkpoint itself still lands: the SHA is the source of truth
      expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/step 1 [0-9a-f]{40}/)
      expect(stdout).toContain('Could not flip Step 1 to [x] in intent.md')
    } finally {
      chmodSync(intentPath(dir), 0o644)
    }
  })

  // Latch row 1 lives here rather than in the subprocess suite below: a child of
  // runCli always gets a piped stdin, so a real TTY row needs the in-process
  // patch (the same plumbing the `--body` TTY test uses).
  it('latch row 1: a TTY stdin is its own approval — allows with no turn since entry — D64 (approval-latch)', async () => {
    const dir = await startedGreen()
    writeFileSync(turnPath(dir), '2\n')
    writeFileSync(tickPath(dir), '2\n')
    const stdin = process.stdin as unknown as { isTTY?: boolean }
    const hadTty = stdin.isTTY
    stdin.isTTY = true
    try {
      const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
      expect(code).toBe(0)
    } finally {
      stdin.isTTY = hadTty
    }
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x]')
  })

  // The plan-approval commit: its own commit, before any step, carrying only
  // the build's scaffold so the first step's diff stays clean.
  describe('--plan', () => {
    it('commits as `chore(scope): plan` with a `plumbbob plan` body marker and records a `plan <sha>` line', async () => {
      const dir = await startedGreen()
      const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['--plan']))
      expect(code).toBe(0)
      expect(stdout).toBe(
        ending({
          lead: transition({ label: 'Plan', fact: 'committed', detail: [ledgerSha(dir, 'plan'), `details: ${logPointer(dir, 'plan committed')}`] }),
          state: [{ label: 'Next Up', value: '**Step 1** - First (details: [intent.md:5](.plumbbob/builds/checkpoint-test/intent.md#L5))' }],
        }),
      ) // short SHA, not the full 40
      const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
      expect(subject).toBe('chore(checkpoint-test): plan')
      const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
      expect(body).toContain('plumbbob plan') // the identifier rides the body, not the subject
      expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/plan [0-9a-f]{40}/)
    })

    it('commits only the build folder — not settings.json or code, and no step flip', async () => {
      const dir = await startedGreen()
      writeFileSync(join(dir, 'work.txt'), 'code, not plan\n') // stray dirt outside the build folder
      await captureIoAsync(() => checkpoint(dir, ['--plan']))
      const names = execFileSync('git', ['show', '--pretty=format:', '--name-only', 'HEAD'], {
        cwd: dir,
        encoding: 'utf8',
      })
        .split('\n')
        .filter((l) => l.length > 0)
      expect(names.every((n) => n.startsWith('.plumbbob/builds/checkpoint-test/'))).toBe(true)
      expect(names).not.toContain('work.txt')
      expect(names).not.toContain('.plumbbob/settings.json')
      expect(readFileSync(intentPath(dir), 'utf8')).not.toContain('1. [x]') // no step marked done
    })
    it("consumes start's entry stamp — a later hand-built diff finds no stale TICK — D64 (approval-latch)", async () => {
      const dir = await startedGreen()
      writeFileSync(tickPath(dir), '2\n') // as `start` stamps when the ledger is live
      const { code } = await captureIoAsync(() => checkpoint(dir, ['--plan']))
      expect(code).toBe(0)
      expect(existsSync(tickPath(dir))).toBe(false)
    })

    it('lands record-only — a valid empty commit, no raw git error — when the repo gitignores the sidecar', async () => {
      const dir = makeTempRepo()
      // The repo's own .gitignore excludes the sidecar, committed so the tree is
      // clean for start. The tracked folder then cannot ride the branch, and an
      // explicit `git add` of an ignored path is a hard error: the plan commit
      // must fall back to a valid record-only (empty) commit rather than dying.
      writeFileSync(join(dir, '.gitignore'), '/.plumbbob/\n')
      execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' })
      execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'ignore sidecar'], { stdio: 'ignore' })
      await captureIoAsync(() => start(dir, ['Checkpoint test', '--slug', 'checkpoint-test']))
      writeFileSync(intentPath(dir), INTENT)
      writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
      writeFileSync(tickPath(dir), '2\n') // an entry stamp to prove it still gets consumed

      const { code, stdout, stderr } = await captureIoAsync(() => checkpoint(dir, ['--plan']))

      expect(code).toBe(0)
      // The fact leads; record-only is the advisory that qualifies it, and the
      // pointer closes: one stdout block, in the order every ending is written.
      expect(stdout).toBe(
        ending({
          lead: transition({ label: 'Plan', fact: 'committed', detail: [ledgerSha(dir, 'plan'), `details: ${logPointer(dir, 'plan committed')}`] }),
          advisories: [
            advisory({
              fact: 'the plan rides the commit message',
              detail: ['record-only', '.plumbbob/ is gitignored, so the files stay untracked'],
              remedy: 'unignore .plumbbob/builds/ to keep the record in the tree',
            }),
          ],
          state: [{ label: 'Next Up', value: '**Step 1** - First (details: [intent.md:5](.plumbbob/builds/checkpoint-test/intent.md#L5))' }],
        }),
      )
      expect(stderr).toBe('') // an ending is one block, and it is not stderr's
      // The subject and body marker are unchanged from the tracked path.
      const subject = execFileSync('git', ['log', '-1', '--format=%s'], { cwd: dir, encoding: 'utf8' }).trim()
      expect(subject).toBe('chore(checkpoint-test): plan')
      const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
      expect(body).toContain('plumbbob plan')
      // The commit is empty: nothing tracked, because the sidecar is ignored.
      const names = execFileSync('git', ['show', '--pretty=format:', '--name-only', 'HEAD'], { cwd: dir, encoding: 'utf8' })
        .split('\n')
        .filter((l) => l.length > 0)
      expect(names).toEqual([])
      // The ledger still records the plan, and the entry stamp is consumed.
      expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/plan [0-9a-f]{40}/)
      expect(existsSync(tickPath(dir))).toBe(false)
    })
    // `--body` reads fd 0, which an in-process unit test can't feed: the subprocess
    // integration test (verify.test.ts) covers the plan commit's `--body` path.
  })
})

// The approval latch, driven through the real CLI so each matrix row is proven
// at the process boundary: a runCli child gets a piped (non-TTY) stdin, and the
// tests write TURN/TICK/GRANT directly, standing in for the hook tick and the
// entry stamp. Row 1 (a real TTY) is the in-process test above.
describe('checkpoint (subprocess) — D64 (approval-latch)', () => {
  const LATCH_INTENT = `# Latch test

## Steps

1. [ ] First — **done when:** a works.
2. [ ] Second — **done when:** b works.
`

  // A started fixture with the ledger live and no human turn since entry:
  // TURN == TICK, no grant: the strictest state, refused unless a row above
  // row 5 speaks (the five-row matrix of D64 (approval-latch), as amended by
  // D67 (auto-not-a-grant)). Tests relax exactly the file their row reads.
  function latchedRepo(): string {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Latch test', '--slug', 'latch-test'])
    writeFileSync(intentPath(dir), LATCH_INTENT)
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
    writeFileSync(turnPath(dir), '2\n')
    writeFileSync(tickPath(dir), '2\n')
    return dir
  }

  it('row 5: refuses with exit 1 and the pause affordance when no human turn intervened', async () => {
    const dir = latchedRepo()
    const { status, stderr } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(1)
    expect(stderr).toContain('checkpoint refused — no human turn since this step began')
    expect(stderr).toContain('present the diff and the self-review')
    expect(stderr).toContain('`/plumbbob:build --auto`')
    // Nothing landed: the step is still open.
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [ ]')
  })

  it('the latch precedes the check gate — D64 (approval-latch): a latched repo refuses as the pause, not as red', async () => {
    const dir = latchedRepo()
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'false' })) // red gate
    const { status, stderr } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(1)
    expect(stderr).toContain('no human turn since this step began')
    expect(stderr).not.toContain('check failed')
  })

  it('row 4: a human turn since entry allows the land', async () => {
    const dir = latchedRepo()
    writeFileSync(turnPath(dir), '3\n') // the hook ticked after entry
    const { status } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(0)
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x]')
  })

  it('row 2: a host with no hooks grows no ledger and lands exactly as today (dormant)', async () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Latch test', '--slug', 'latch-test'])
    writeFileSync(intentPath(dir), LATCH_INTENT)
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
    const { status } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(0)
  })

  it('row 2: a hand-built diff (no entry stamp) stays guidance-governed', async () => {
    const dir = latchedRepo()
    rmSync(tickPath(dir)) // no `build <n>` ran: TURN alone does not latch
    const { status } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(0)
  })

  it('D67 (auto-not-a-grant): a standing `auto: true` in settings is ignored — checkpoint still refuses', async () => {
    const dir = latchedRepo()
    setLocalSetting(dir, 'auto', true) // a model can write this file, so the latch does not honor it as a grant
    const { status, stderr } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(1)
    expect(stderr).toContain('no longer a grant — D67 (auto-not-a-grant)')
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [ ]') // nothing landed
  })

  it('the model-forgeable route is closed but the human-typed one still lands: a one-turn `auto` grant allows — D65 (human-typed-grants)', async () => {
    const dir = latchedRepo()
    writeFileSync(grantPath(dir), 'auto\n')
    const { status } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(0)
  })

  it('row 3: a range grant allows steps at or under its ceiling', async () => {
    const dir = latchedRepo()
    writeFileSync(grantPath(dir), 'range 2\n')
    const { status } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(0)
  })

  it('row 3: a range grant refuses past its ceiling with the top-of-range affordance', async () => {
    const dir = latchedRepo()
    writeFileSync(grantPath(dir), 'range 1\n')
    const { status, stderr } = runCli(dir, ['checkpoint', '2'])
    expect(status).toBe(1)
    expect(stderr).toContain('the range you granted ends at step 1')
    expect(stderr).toContain('run it again to continue')
  })

  it('a malformed GRANT contributes nothing — the latch still refuses — D27 (settings-ladder)', async () => {
    const dir = latchedRepo()
    writeFileSync(grantPath(dir), 'garbage\n')
    const { status, stderr } = runCli(dir, ['checkpoint', '1'])
    expect(status).toBe(1)
    expect(stderr).toContain('no human turn since this step began')
  })

  it("--plan latches on start's stamp: refused same-turn, landed after a human turn", async () => {
    const dir = latchedRepo() // TICK stands in for the stamp `start` writes when TURN exists
    const refused = runCli(dir, ['checkpoint', '--plan'])
    expect(refused.status).toBe(1)
    // The plan refusal speaks plan, not step: there is no diff or self-review yet.
    expect(refused.stderr).toContain('no human turn since `start` stamped this plan')
    expect(refused.stderr).toContain('present the plan')
    writeFileSync(turnPath(dir), '3\n') // the human's next message ticks the ledger
    const landed = runCli(dir, ['checkpoint', '--plan'])
    expect(landed.status).toBe(0)
    expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/plan [0-9a-f]{40}/)
  })
})

// The 2026-08-07 hang: an agent harness hands the CLI a socket for stdin, not
// a TTY or a pipe. `readFileSync(0)` never sees EOF from one, so `--body`
// used to block forever and silently drop the body. `runCliWithSocketStdin`
// gives the child process a real socket so this is proven at the same fd-0
// shape that actually hangs, not just in the pure fd-shape unit tests.
describe('checkpoint (subprocess) — --body on a socket stdin', () => {
  it('refuses instead of blocking, naming the heredoc form, and lands nothing', async () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Checkpoint test', '--slug', 'checkpoint-test'])
    writeFileSync(intentPath(dir), INTENT)
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
    writeFileSync(join(dir, 'work.txt'), 'pending\n')

    const { status, stderr } = await runCliWithSocketStdin(dir, ['checkpoint', '1', '--body'])

    expect(status).toBe(1)
    expect(stderr).toContain('--body refuses')
    expect(stderr).toContain("<<'BODY'")
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [ ]') // nothing landed
  })

  it('the plan commit refuses the same way', async () => {
    const dir = makeFixtureRepo()
    runCli(dir, ['start', 'Checkpoint test', '--slug', 'checkpoint-test'])

    const { status, stderr } = await runCliWithSocketStdin(dir, ['checkpoint', '--plan', '--body'])

    expect(status).toBe(1)
    expect(stderr).toContain('--body refuses')
    expect(stderr).toContain("<<'BODY'")
  })
})

describe('checkpoint — the self-use stats receipt (research/07 2b)', () => {
  it('bumps redChecks on a red gate, not on harness breakage', async () => {
    const dir = await startedGreen()
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'false' }))
    await captureIoAsync(() => checkpoint(dir, ['1']))
    await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(readStats(dir)['1']?.redChecks).toBe(2)
  })

  it('bumps driftWarnings when the seam warning fires', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'stray.ts'), 'out of seam\n')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(readStats(dir)['1']?.driftWarnings).toBe(1)
  })

  it('stamps landedAt on land and rides the compact suffix on the Log line', async () => {
    const dir = await startedGreen()
    stampStepStat(dir, 'checkpoint-test', 1, 'startedAt', new Date(Date.now() - 120_000).toISOString())
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'false' }))
    await captureIoAsync(() => checkpoint(dir, ['1'])) // one red attempt
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'true' }))
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n') // in-seam, so no drift joins the suffix
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(readStats(dir)['1']?.landedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/)
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toMatch(/step 1 checkpointed · [0-9a-f]{9} — First \(1 red, (<1m|2m)\)/)
  })

  it('adds no suffix to a clean first-try step with no stamps', async () => {
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toMatch(/step 1 checkpointed · [0-9a-f]{9} — First\n/)
  })
})

describe('checkpoint — the ending it records for the relay check', () => {
  it('records the boundary it printed as an orientation ending, stamped with the turn, and no command', async () => {
    const dir = await startedGreen()
    writeFileSync(turnPath(dir), '12\n') // a hooked host; no entry stamp, so the latch stays out of it
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(stdout).toContain('**Checkpoint**: Step 1 complete')
    expect(readRelay(dir)).toEqual({ turn: 12, tier: 'orientation', render: 'checkpoint', text: stdout })
  })

  it('records the plan commit the same way', async () => {
    const dir = await startedGreen()
    writeFileSync(turnPath(dir), '2\n')
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['--plan']))
    expect(code).toBe(0)
    expect(readRelay(dir)).toEqual({ turn: 2, tier: 'orientation', render: 'plan-commit', text: stdout })
  })

  it('records nothing when it refuses, so the ending a turn printed last still stands', async () => {
    const dir = await startedGreen()
    writeFileSync(turnPath(dir), '3\n')
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'false' }))
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(readRelay(dir)).toBeNull()
  })
})

describe('checkpoint — the fallback step follows the build order', () => {
  it('resolves the first undone step in build order when none is given', async () => {
    const dir = await startedGreen()
    writeFileSync(
      intentPath(dir),
      [
        '# Ordered',
        '',
        '## Steps',
        '',
        '1. [ ] First — **done when:** a works.',
        '   - seam: `src/a.ts`',
        '2. [ ] Second — **done when:** b works.',
        '   - seam: `src/b.ts`',
        '',
        '## Build order',
        '',
        '2, 1',
        '',
      ].join('\n'),
    )
    const { code } = await captureIoAsync(() => checkpoint(dir, []))
    expect(code).toBe(0)
    const intent = readFileSync(intentPath(dir), 'utf8')
    expect(intent).toContain('2. [x]')
    expect(intent).toContain('1. [ ]')
  })
})

describe('checkpoint — the Range and Stop rows in the boundary table', () => {
  // A bare call at step 1, then one range over 2 and 3 that runs on Opus.
  const RANGED = [
    '# Ranged',
    '',
    '## Steps',
    '',
    '1. [ ] First — **done when:** a works.',
    '   - seam: `src/a.ts`',
    '2. [ ] Second — **done when:** b works.',
    '   - seam: `src/b.ts`',
    '   - model: sonnet',
    '3. [ ] Third — **done when:** c works.',
    '   - seam: `src/c.ts`',
    '',
    '## Build ranges',
    '',
    "1. `/plumbbob:build 1`, **stop:** at step 1's pause, approve the schema",
    '2. `/plumbbob:build 2-3`, **stop:** review the parser',
    '   - model: opus',
    '',
  ].join('\n')

  it('names range 1 whole on the plan commit', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), RANGED)
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['--plan']))
    expect(code).toBe(0)
    expect(stdout).toContain(
      '| **Next Up** | **Step 1** - First (details: [intent.md:5](.plumbbob/builds/checkpoint-test/intent.md#L5)) |\n| --- | --- |\n|  | **Range 1**: /plumbbob:run (step 1 to its pause) |\n',
    )
  })

  it('says why the build stops when a landing finishes a range, and a later handoff --full says it the same way', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), RANGED.replace('1. [ ]', '1. [x]').replace('2. [ ]', '2. [x]'))
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['3']))
    expect(code).toBe(0)
    const stop = '| Stop | **Range 2** landed - review the parser (details: [intent.md:16](.plumbbob/builds/checkpoint-test/intent.md#L16)) |'
    expect(stdout).toContain(`\n${stop}\n| Next Up | Nothing planned`)
    // The boundary has shown, so a later handoff ends on its pointer, and --full
    // brings the table back (D110 (reply-after-the-card)).
    expect(captureIo(() => handoff(dir, [])).stdout).toBe('**Next Up**: Nothing planned - /plumbbob:step or /plumbbob:finish\n\n')
    const later = captureIo(() => handoff(dir, ['--full'])).stdout
    expect(later).toContain(`\n${stop}\n| Next Up | Nothing planned`)
    // The landed parts read identically: the boundary is the same one.
    expect(stdout.slice(stdout.indexOf('| **Verdict**'))).toBe(later)
  })

  it('prints no Stop row for a bare range, or on the plan commit', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), RANGED)
    expect((await captureIoAsync(() => checkpoint(dir, ['--plan']))).stdout).not.toContain('| Stop |')
    expect((await captureIoAsync(() => checkpoint(dir, ['1']))).stdout).not.toContain('| Stop |')
  })

  it("names the next range on the boundary a landing prints, each model beside the step or range it is for — D115 (card-weights)", async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), RANGED)
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(stdout).toContain(
      '| Next Up | **Step 2** on Sonnet - Second (details: [intent.md:7](.plumbbob/builds/checkpoint-test/intent.md#L7)) |\n|  | **Range 2** on Opus: /plumbbob:run (steps 2-3) |\n',
    )
  })

  it('names what is left once a range stopped early, one step bracketed the way two are — D98 (card-names-the-run)', async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), RANGED.replace('1. [ ]', '1. [x]'))
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['2']))
    expect(code).toBe(0)
    expect(stdout).toContain('\n|  | **Range 2** on Opus: /plumbbob:run (step 3) |\n')
  })

  it("records a run's landing that completes the range it marked as owing the stop card — D103 (stop-latched)", async () => {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), RANGED.replace('1. [ ]', '1. [x]').replace('2. [ ]', '2. [x]'))
    writeFileSync(turnPath(dir), '4\n') // a hooked host; no entry stamp, so the latch stays out of it
    writeFileSync(runPath(dir), '2\n')
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['3']))
    expect(code).toBe(0)
    expect(stdout).toContain('| Stop | **Range 2** landed - review the parser')
    expect(readRelay(dir)).toEqual({
      turn: 4,
      tier: 'orientation',
      render: 'checkpoint',
      owes: { range: 2, count: 2, step: 3 },
      text: stdout,
    })
  })

  it('owes nothing for a landing that leaves its range open, a range the mark does not name, or no mark at all', async () => {
    const open = await startedGreen()
    writeFileSync(intentPath(open), RANGED.replace('1. [ ]', '1. [x]'))
    writeFileSync(turnPath(open), '4\n')
    writeFileSync(runPath(open), '2\n')
    expect((await captureIoAsync(() => checkpoint(open, ['2']))).code).toBe(0)
    expect(readRelay(open)?.owes).toBeUndefined()
    for (const mark of ['1\n', null]) {
      const dir = await startedGreen()
      writeFileSync(intentPath(dir), RANGED.replace('1. [ ]', '1. [x]').replace('2. [ ]', '2. [x]'))
      writeFileSync(turnPath(dir), '4\n')
      if (mark !== null) writeFileSync(runPath(dir), mark)
      const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['3']))
      expect(code).toBe(0)
      expect(stdout).toContain('| Stop |')
      expect(readRelay(dir)?.owes).toBeUndefined()
    }
  })
})

describe('checkpoint with an exported plan.json — D14 (cli-keeps-current)', () => {
  /** A green session whose build has been exported once. */
  async function exported(): Promise<string> {
    const dir = await startedGreen()
    mkdirSync(join(dir, 'src'), { recursive: true })
    expect(captureIo(() => exportPlan(dir, [])).code).toBe(0)
    return dir
  }

  it('re-exports after its tick, so the plan stays current and rides the next commit with the tick', async () => {
    const dir = await exported()
    writeFileSync(join(dir, 'src', 'a.ts'), 'export const a = 1\n')
    const before = readFileSync(planJsonPath(dir, 'checkpoint-test'), 'utf8')
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    const after = readFileSync(planJsonPath(dir, 'checkpoint-test'), 'utf8')
    expect(after).not.toBe(before) // the tick changed intent.md's bytes, so its hash
    const fresh = freshPlan(dir, 'checkpoint-test')
    expect(fresh.ok && fresh.text).toBe(after)
    expect(stdout).not.toContain('plan.json')
    // Left in the working tree beside the tick, never committed on its own.
    const dirty = execFileSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' })
    expect(dirty).toContain('plan.json')
    expect(dirty).toContain('intent.md')
  })

  it('brings plan.json current before the gate, so a hand edit to intent.md does not refuse the checkpoint', async () => {
    const dir = await exported()
    writeFileSync(intentPath(dir), INTENT.replace('a works', 'a works well'))
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(stderr).not.toContain('plan.json')
    const fresh = freshPlan(dir, 'checkpoint-test')
    expect(fresh.ok && fresh.text).toBe(readFileSync(planJsonPath(dir, 'checkpoint-test'), 'utf8'))
    expect(readFileSync(planJsonPath(dir, 'checkpoint-test'), 'utf8')).toContain('a works well')
  })

  it('still refuses at the gate when the hand edit leaves the plan failing a check, and keeps the old file', async () => {
    const dir = await exported()
    const before = readFileSync(planJsonPath(dir, 'checkpoint-test'), 'utf8')
    writeFileSync(intentPath(dir), INTENT.replace(/(\n1\. \[ \][^\n]*\n)/, '$1   - after: 9\n'))
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(stderr).toContain('lan.json was left as it was')
    expect(stderr).toContain('fix the plan, then run `plumbbob export` to bring plan.json current.')
    expect(readFileSync(planJsonPath(dir, 'checkpoint-test'), 'utf8')).toBe(before)
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [ ]')
  })

  it('writes no plan.json for a build that was never exported', async () => {
    const dir = await startedGreen()
    writeFileSync(join(dir, 'work.txt'), 'pending\n')
    expect((await captureIoAsync(() => checkpoint(dir, ['1']))).code).toBe(0)
    expect(existsSync(planJsonPath(dir, 'checkpoint-test'))).toBe(false)
  })
})

describe('checkpoint runs the proof', () => {
  /** A started session whose one step proves itself with `command`, behind a green stub gate. */
  async function startedProving(proofLine: string): Promise<string> {
    const dir = await startedGreen()
    writeFileSync(intentPath(dir), `# Checkpoint test\n\n## Steps\n\n1. [ ] First\n   - seam: \`src/\`\n${proofLine}\n`)
    mkdirSync(join(dir, 'src'), { recursive: true })
    writeFileSync(join(dir, 'src', 'a.ts'), 'in seam\n')
    return dir
  }

  const commits = (dir: string): number => Number(execFileSync('git', ['rev-list', '--count', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim())

  it('a red proof refuses the checkpoint and records nothing, the way a red check does', async () => {
    const dir = await startedProving('   - proof: `test -f src/b.ts` passes; b exists')
    const before = commits(dir)
    const ledger = readFileSync(checkpointsPath(dir), 'utf8')
    const log = readFileSync(buildLogPath(dir), 'utf8')
    writeFileSync(detailPath(dir), DETAIL)
    const { code, stdout, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(stdout).toBe('')
    expect(stderr).toBe(
      notice({
        fact: 'checkpoint refused',
        detail: ['the proof is red', '`test -f src/b.ts` exited 1'],
        remedy: 'fix it, then run it again',
      }),
    )
    expect(commits(dir)).toBe(before) // nothing committed
    expect(readFileSync(checkpointsPath(dir), 'utf8')).toBe(ledger) // no ledger line
    expect(readFileSync(buildLogPath(dir), 'utf8')).toBe(log) // no Log record
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [ ] First') // no flip
    expect(existsSync(detailPath(dir))).toBe(true) // the pause's detail is still there to show
    expect(readStats(dir)['1']?.redProofs).toBe(1)
    expect(readStats(dir)['1']?.redChecks).toBeUndefined()
  })

  it('a green proof lands the step, and the Log record carries the proof row: the command, its exit, its time', async () => {
    const dir = await startedProving('   - proof: `test -f src/a.ts` passes; a exists')
    writeFileSync(detailPath(dir), DETAIL)
    const { code } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(readFileSync(checkpointsPath(dir), 'utf8')).toMatch(/step 1 [0-9a-f]{40}/)
    expect(readFileSync(intentPath(dir), 'utf8')).toContain('1. [x] First')
    const log = readFileSync(buildLogPath(dir), 'utf8')
    expect(log).toMatch(/ {2}proof {8}met: `test -f src\/a\.ts` · exit 0 · \d+\.\ds\n/)
    expect(log).not.toContain('  proof        met\n') // measured beats the attested row
    expect(readStats(dir)['1']?.redProofs).toBeUndefined()
  })

  it('a red proof, fixed, lands on the next try and the receipt counts the red one', async () => {
    const dir = await startedProving('   - proof: `test -f src/b.ts` passes; b exists')
    expect((await captureIoAsync(() => checkpoint(dir, ['1']))).code).toBe(1)
    writeFileSync(join(dir, 'src', 'b.ts'), 'now it exists\n')
    const { code, stdout } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(0)
    expect(stdout).toContain('1 red proof before green')
    expect(readFileSync(buildLogPath(dir), 'utf8')).toContain('1 red proof')
  })

  it('runs the proof only behind a green gate', async () => {
    const dir = await startedProving('   - proof: `touch proof-ran.txt` leaves its mark')
    writeFileSync(settingsPath(dir), JSON.stringify({ check: 'false' }))
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(stderr).toContain('the check is red')
    expect(existsSync(join(dir, 'proof-ran.txt'))).toBe(false)
  })

  it('a proof that opens on words runs nothing, and neither does the older clause', async () => {
    const manual = await startedProving('   - proof: the page loads; `false` is only prose here')
    expect((await captureIoAsync(() => checkpoint(manual, ['1']))).code).toBe(0)
    expect(existsSync(join(manual, '.check', 'proof.json'))).toBe(false)
    const legacy = await startedGreen()
    writeFileSync(intentPath(legacy), '# Checkpoint test\n\n## Steps\n\n1. [ ] First, **done when:** `false` passes\n   - seam: `src/a.ts`\n')
    writeFileSync(join(legacy, 'work.txt'), 'pending\n')
    expect((await captureIoAsync(() => checkpoint(legacy, ['1']))).code).toBe(0)
    expect(existsSync(join(legacy, '.check', 'proof.json'))).toBe(false)
  })

  it('refuses a step carrying two proof lines before running either', async () => {
    const dir = await startedProving('   - proof: `touch one.txt` first\n   - proof: `touch two.txt` second')
    const { code, stderr } = await captureIoAsync(() => checkpoint(dir, ['1']))
    expect(code).toBe(1)
    expect(stderr).toContain('step 1 has more than one `proof:` line.')
    expect(existsSync(join(dir, 'one.txt'))).toBe(false)
    expect(existsSync(join(dir, 'two.txt'))).toBe(false)
    expect(readFileSync(checkpointsPath(dir), 'utf8')).not.toMatch(/step 1 /)
  })

  it('the fallback body leads with the proof as the step states it', async () => {
    const dir = await startedProving('   - proof: `true` passes; a works.')
    await captureIoAsync(() => checkpoint(dir, ['1']))
    const body = execFileSync('git', ['log', '-1', '--format=%b'], { cwd: dir, encoding: 'utf8' })
    expect(body).toContain('proof: `true` passes; a works.')
  })
})
