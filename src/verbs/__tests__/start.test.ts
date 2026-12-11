import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { start } from '../start.ts'
import { status } from '../status.ts'
import { parseStepFields } from '../../lib/intent.ts'
import { parseBuildRanges } from '../../lib/orient.ts'
import { activeBuild, buildDir, excludeControl, grantPath, hasSession, sidecarDir, tickPath, TURN_HOOK_ENV, turnPath } from '../../lib/sidecar.ts'
import { cleanupTempRepos, makeTempDir, makeTempRepo } from '../../../test/helpers/temp-repo.ts'
import { captureIo, captureIoAsync } from '../../../test/helpers/capture-io.ts'
import { advisory, ending, transition } from '../../lib/notice.ts'

afterAll(cleanupTempRepos)

// Derived slugs are date-prefixed (local time, matching datedSlug in start.ts).
const now = new Date()
const pad = (n: number) => String(n).padStart(2, '0')
const TODAY = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`

describe('start', () => {
  it('scaffolds a tracked builds/<slug>/ folder and opens the session on a clean repo', async () => {
    const dir = makeTempRepo()
    const { code, stdout } = await captureIoAsync(() => start(dir, ['My Feature']))
    expect(code).toBe(0)
    expect(hasSession(dir)).toBe(true)
    const build = join(dir, '.plumbbob', 'builds', `${TODAY}-my-feature`)
    expect(existsSync(join(build, 'intent.md'))).toBe(true)
    expect(existsSync(join(build, 'build-log.md'))).toBe(true)
    expect(readFileSync(join(build, 'checkpoints'), 'utf8')).toMatch(/^baseline [0-9a-f]{40}\n$/)
    // No pointer: the plan skill owns the turn that follows and no step exists
    // to aim at, so the ending closes on a remedy line (D43 (verb-prints-its-ending)).
    // A bare temp repo has nothing for the gate to see, so its advisory rides
    // the same block rather than a second stream.
    const sha = readFileSync(join(build, 'checkpoints'), 'utf8').slice(9, 18)
    expect(stdout).toBe(
      ending({
        lead: transition({
          label: 'Session',
          fact: 'started "My Feature"',
          detail: [`baseline ${sha}`],
          remedy: `frame and decide in .plumbbob/builds/${TODAY}-my-feature/intent.md, then build a step`,
        }),
        advisories: [
          advisory({
            fact: 'the check gate sees no code checks in this repo',
            detail: ['checkride detected no tools', 'checkpoints gate on it and would green vacuously'],
            remedy: 'add {"check": "npm test"} to .plumbbob/settings.json while you are still planning',
          }),
        ],
      }),
    )
    expect(stdout).not.toContain('**Next Up**')
  })

  it('points the STATE cursor at the new build — D28 (state-cursor)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    expect(activeBuild(dir)).toBe(`${TODAY}-my-feature`)
  })

  it('narrows info/exclude to the control patterns, tracking the artifact plane', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    const exclude = readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8').split('\n')
    expect(exclude).toContain('.plumbbob/settings.local.json')
    expect(exclude).toContain('.plumbbob/builds/*/SEAM')
    expect(exclude).not.toContain('.plumbbob/')
  })

  it('stamps the plan entry TICK from a surviving turn ledger — D64 (approval-latch)', async () => {
    const dir = makeTempRepo()
    // A prior session left the ledger and its excludes behind: TURN is excluded
    // control, so it must not read as the dirty tree `start` refuses on.
    excludeControl(dir)
    mkdirSync(sidecarDir(dir), { recursive: true })
    writeFileSync(turnPath(dir), '3\n')
    const { code } = await captureIoAsync(() => start(dir, ['My Feature']))
    expect(code).toBe(0)
    expect(readFileSync(tickPath(dir), 'utf8')).toBe('3\n')
  })

  it('stamps no TICK when the ledger is absent — the first-session plan stays guidance-governed', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    expect(existsSync(tickPath(dir))).toBe(false)
  })

  it('opens the ledger at 0 when plumbbob acp says the turn hook is live, so the first plan card is a counted turn', async () => {
    const dir = makeTempRepo()
    const saved = process.env[TURN_HOOK_ENV]
    process.env[TURN_HOOK_ENV] = '1'
    try {
      await captureIoAsync(() => start(dir, ['Seeded Ledger']))
    } finally {
      if (saved === undefined) delete process.env[TURN_HOOK_ENV]
      else process.env[TURN_HOOK_ENV] = saved
    }
    expect(readFileSync(turnPath(dir), 'utf8')).toBe('0\n')
    // The plan's commit now waits for the person's next turn: TURN must pass this TICK.
    expect(readFileSync(tickPath(dir), 'utf8')).toBe('0\n')
  })

  it('leaves a surviving ledger alone when the hook is said to be live', async () => {
    const dir = makeTempRepo()
    excludeControl(dir)
    mkdirSync(sidecarDir(dir), { recursive: true })
    writeFileSync(turnPath(dir), '3\n')
    const saved = process.env[TURN_HOOK_ENV]
    process.env[TURN_HOOK_ENV] = '1'
    try {
      await captureIoAsync(() => start(dir, ['Kept Ledger']))
    } finally {
      if (saved === undefined) delete process.env[TURN_HOOK_ENV]
      else process.env[TURN_HOOK_ENV] = saved
    }
    expect(readFileSync(turnPath(dir), 'utf8')).toBe('3\n')
  })

  it('clears a stale GRANT left behind by an earlier session — D65 (human-typed-grants), one-turn lifetime', async () => {
    const dir = makeTempRepo()
    excludeControl(dir)
    mkdirSync(sidecarDir(dir), { recursive: true })
    writeFileSync(turnPath(dir), '3\n')
    writeFileSync(grantPath(dir), 'auto\n') // an abandoned session's last tick minted this
    const { code } = await captureIoAsync(() => start(dir, ['My Feature']))
    expect(code).toBe(0)
    expect(existsSync(grantPath(dir))).toBe(false)
  })

  it('warns at plan time when the gate sees no code checks, with the exact fix (research/07 Build 2a)', async () => {
    const dir = makeTempRepo() // bare: no tsconfig, no test runner; only always-on repo checks
    const { code, stdout } = await captureIoAsync(() => start(dir, ['Bare Repo']))
    expect(code).toBe(0) // the warning is guidance, never the exit code
    expect(stdout).toContain('The check gate sees no code checks')
    expect(stdout).toContain('add {"check": "npm test"} to .plumbbob/settings.json')
  })

  it('probes silently when checkride can see the code', async () => {
    const dir = makeTempRepo()
    writeFileSync(join(dir, 'tsconfig.json'), '{}\n')
    execFileSync('git', ['-C', dir, 'add', '-A'])
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'tsconfig'])
    const { code, stdout } = await captureIoAsync(() => start(dir, ['Typed Repo']))
    expect(code).toBe(0)
    expect(stdout).not.toContain('no code checks')
  })

  it('probes silently when a check is already configured (settings.local.json)', async () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarDir(dir), { recursive: true })
    writeFileSync(join(sidecarDir(dir), 'settings.local.json'), JSON.stringify({ check: 'true' }))
    excludeControl(dir) // keep the untracked overlay from reading as a dirty tree
    const { code, stdout } = await captureIoAsync(() => start(dir, ['Configured Repo']))
    expect(code).toBe(0)
    expect(stdout).not.toContain('no code checks')
  })

  it('announces record-only mode when the repo gitignores the sidecar', async () => {
    const dir = makeTempRepo()
    // The repo's own .gitignore excludes the sidecar (committed, so the tree is
    // clean). The tracked build folder can't ride the branch, so plan/finish
    // commits will be record-only: say so at start, not at the first checkpoint.
    writeFileSync(join(dir, '.gitignore'), '/.plumbbob/\n')
    execFileSync('git', ['-C', dir, 'add', '-A'])
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'ignore sidecar'])
    const { code, stdout } = await captureIoAsync(() => start(dir, ['My Feature']))
    expect(code).toBe(0)
    expect(stdout).toContain('This repo gitignores .plumbbob/')
    expect(stdout).toContain('record-only')
  })

  it('stays silent about record-only under the default tracked layout', async () => {
    const dir = makeTempRepo()
    const { stdout } = await captureIoAsync(() => start(dir, ['My Feature']))
    expect(stdout).not.toContain('record-only')
  })

  it('refuses when the derived slug collides with an existing build — D38 (cli-owns-slugs)', async () => {
    const dir = makeTempRepo()
    mkdirSync(buildDir(dir, `${TODAY}-my-feature`), { recursive: true }) // a prior build already owns the slug
    const { code, stderr } = await captureIoAsync(() => start(dir, ['My Feature']))
    expect(code).toBe(1)
    expect(stderr).toContain('already exists')
    expect(hasSession(dir)).toBe(false)
  })

  it('honors an explicit --slug over the title', async () => {
    const dir = makeTempRepo()
    const { code } = await captureIoAsync(() => start(dir, ['My Feature', '--slug', 'custom-name']))
    expect(code).toBe(0)
    expect(existsSync(join(dir, '.plumbbob', 'builds', 'custom-name', 'intent.md'))).toBe(true)
    expect(activeBuild(dir)).toBe('custom-name')
  })

  it('refuses when the title yields an empty slug and no --slug is given', async () => {
    const dir = makeTempRepo()
    const { code, stderr } = await captureIoAsync(() => start(dir, ['!!! ???']))
    expect(code).toBe(1)
    expect(stderr).toContain('could not derive a build slug')
    expect(hasSession(dir)).toBe(false)
  })

  it('--local scaffolds the fully-untracked flat layout with no cursor — D26 (build-folders)', async () => {
    const dir = makeTempRepo()
    const { code, stdout } = await captureIoAsync(() => start(dir, ['My Feature', '--local']))
    expect(code).toBe(0)
    expect(existsSync(join(dir, '.plumbbob', 'intent.md'))).toBe(true)
    expect(existsSync(join(dir, '.plumbbob', 'builds'))).toBe(false)
    expect(activeBuild(dir)).toBeNull() // STATE present but empty; no builds/ to fall back to
    expect(stdout).toContain('.plumbbob/intent.md')
    const exclude = readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8').split('\n')
    expect(exclude).toContain('.plumbbob/')
  })

  it('scaffolds an empty settings.json — no check, no auto; absence is the default — D32 (checkride-gate)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    expect(existsSync(join(dir, '.plumbbob', 'config'))).toBe(false)
    const settings = JSON.parse(readFileSync(join(dir, '.plumbbob', 'settings.json'), 'utf8')) as {
      check?: string
      auto?: boolean
    }
    // No plumbbob-injected opinions in the tracked file: absence of `check` means
    // checkride, absence of `auto` means false. The human owns this file.
    expect(settings).toEqual({})
  })

  it('preserves an existing settings.json — a re-start never clobbers a hand-added check', async () => {
    const dir = makeTempRepo()
    // A prior session left a tracked settings.json carrying the human's custom
    // gate. Commit it so the tree is clean (exactly what a re-start faces); `start`
    // must scaffold write-if-absent, not overwrite it.
    mkdirSync(join(dir, '.plumbbob'), { recursive: true })
    writeFileSync(join(dir, '.plumbbob', 'settings.json'), `${JSON.stringify({ check: 'fascicle run check', auto: true }, null, 2)}\n`)
    execFileSync('git', ['-C', dir, 'add', '-A'], { stdio: 'ignore' })
    execFileSync('git', ['-C', dir, 'commit', '-q', '-m', 'seed settings'], { stdio: 'ignore' })
    await captureIoAsync(() => start(dir, ['My Feature']))
    const settings = JSON.parse(readFileSync(join(dir, '.plumbbob', 'settings.json'), 'utf8')) as {
      check?: string
      auto?: boolean
    }
    expect(settings.check).toBe('fascicle run check')
    expect(settings.auto).toBe(true)
  })

  it('scaffolds the build ranges as scaffold: no ranges on a fresh dashboard — D92 (build-ranges)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    const path = join(dir, '.plumbbob', 'builds', `${TODAY}-my-feature`, 'intent.md')
    const intent = readFileSync(path, 'utf8')
    // The section sits right after the build order, holding the placeholder the
    // presentation spec fixes, word for word.
    const headings = intent.split('\n').filter((l) => l.startsWith('## '))
    expect(headings.indexOf('## Build ranges')).toBe(headings.indexOf('## Build order') + 1)
    expect(intent).toContain(
      [
        "1. `/plumbbob:build <N-M>`, **stop:** <the call that is the human's here: a decision the plan leaves open, a review before later steps build on what landed, or a thing only a human can do>",
        '   - model: <the strongest model any step inside it recommends>',
      ].join('\n'),
    )
    expect(parseBuildRanges(intent)).toEqual({ ranges: [], malformed: [] })
    // The guidance names the run while the item keeps the range's command
    // (D96 (plan-names-the-grant)).
    expect(intent).toContain('the card names `/plumbbob:run` beneath Next Up')
    expect(intent).toContain("The item's command stays the range's definition")
    // The placeholder reads as no section at all: the dashboard is the one a plan
    // without `## Build ranges` renders, with no ranges block and no drift row,
    // and a run names no range, so it prints no header and points at the cut.
    const fresh = captureIo(() => status(dir)).stdout
    expect(fresh).not.toMatch(/ranges|⚠/)
    const run = captureIo(() => status(dir, ['--run', ''])).stdout
    expect(run).not.toMatch(/^run /m)
    expect(run).toContain('(the plan declares none; `/plumbbob:build` builds step 1 alone)')
    writeFileSync(path, intent.replace(/## Build ranges[\s\S]*?(?=## Open questions)/, ''))
    expect(captureIo(() => status(dir)).stdout).toBe(fresh)
  })

  it('teaches the three step lines a scheduler reads, and the export after a hand edit, while its own steps carry none', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    const intent = readFileSync(join(dir, '.plumbbob', 'builds', `${TODAY}-my-feature`, 'intent.md'), 'utf8')
    for (const line of ['`- after: 2, 4-5`', '`- stop: planned`', '`- effort: high`', 'run `plumbbob export` again\nafter any edit you make here by hand']) {
      expect(intent).toContain(line)
    }
    // The guidance sits above the list, so the scaffold's own steps still read
    // with no line of the three and no finding.
    for (const n of [1, 2]) {
      const parsed = parseStepFields(intent, n)
      expect(parsed.ok && [parsed.fields.after, parsed.fields.stop, parsed.fields.effort]).toEqual([null, null, null])
    }
  })

  it('echoes the checkride gate into the scaffolded build-log (documentation only)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['My Feature']))
    const log = readFileSync(join(dir, '.plumbbob', 'builds', `${TODAY}-my-feature`, 'build-log.md'), 'utf8')
    expect(log).toContain('checkride')
  })

  it('rejects an empty title', async () => {
    const dir = makeTempRepo()
    const { code, stderr } = await captureIoAsync(() => start(dir, []))
    expect(code).toBe(1)
    expect(stderr).toContain('needs a title')
    expect(hasSession(dir)).toBe(false)
  })

  it('rejects a non-git directory', async () => {
    const { code, stderr } = await captureIoAsync(() => start(makeTempDir(), ['x']))
    expect(code).toBe(1)
    expect(stderr).toContain('not a git repository')
  })

  it('rejects a repo with no commits', async () => {
    const { code, stderr } = await captureIoAsync(() => start(makeTempRepo({ commit: false }), ['x']))
    expect(code).toBe(1)
    expect(stderr).toContain('no commits yet')
  })

  it('refuses a dirty tree unless --allow-dirty', async () => {
    const dir = makeTempRepo()
    writeFileSync(join(dir, 'README.md'), '# dirty\n')
    expect((await captureIoAsync(() => start(dir, ["x"]))).code).toBe(1)
    const { code, stdout } = await captureIoAsync(() => start(dir, ['--allow-dirty', 'x']))
    expect(code).toBe(0)
    expect(stdout).toContain('Recording HEAD as the baseline with a dirty tree ⚠ (--allow-dirty)')
    expect(hasSession(dir)).toBe(true)
  })

  it('lets the untracked settings scaffold stand beside a clean baseline — D126 (setup-before-start)', async () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarDir(dir), { recursive: true })
    writeFileSync(join(sidecarDir(dir), 'settings.json'), '{\n  "check": "true"\n}\n')
    const { code, stdout } = await captureIoAsync(() => start(dir, ['after setup']))
    expect(code).toBe(0)
    expect(stdout).not.toContain('dirty tree')
    // start never rewrites the file it found.
    expect(readFileSync(join(sidecarDir(dir), 'settings.json'), 'utf8')).toBe('{\n  "check": "true"\n}\n')
  })

  it('still refuses when anything beyond the settings scaffold is untracked', async () => {
    const dir = makeTempRepo()
    mkdirSync(sidecarDir(dir), { recursive: true })
    writeFileSync(join(sidecarDir(dir), 'settings.json'), '{}\n')
    writeFileSync(join(sidecarDir(dir), 'notes.md'), 'mine\n')
    const { code, stderr } = await captureIoAsync(() => start(dir, ['after setup']))
    expect(code).toBe(1)
    expect(stderr).toContain('the working tree is dirty')
  })

  it('refuses a second session', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['first']))
    const { code, stderr } = await captureIoAsync(() => start(dir, ['second']))
    expect(code).toBe(1)
    expect(stderr).toContain('already active')
  })

  it('keeps an open session local before its plan commit lands — D117 (publish-on-the-card)', async () => {
    // The plan card's way out: `--local` on the open build writes the blanket
    // exclude a `--local` start writes, so git stops seeing the build folder.
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['first']))
    const { code, stdout } = await captureIoAsync(() => start(dir, ['--local']))
    expect(code).toBe(0)
    expect(stdout).toBe(
      ending({
        lead: transition({
          label: 'Session',
          fact: 'kept local',
          detail: ['.plumbbob/ excluded in this clone', 'the plan and finish commits land record-only'],
          remedy: 'plumbbob handoff --plan to show the plan card again',
        }),
      }),
    )
    const exclude = readFileSync(join(dir, '.git', 'info', 'exclude'), 'utf8')
    expect(exclude.split('\n')).toContain('.plumbbob/')
    const ignored = execFileSync('git', ['check-ignore', '-q', '--', buildDir(dir, activeBuild(dir) ?? '')], { cwd: dir, stdio: 'pipe' })
    expect(ignored.toString()).toBe('') // exit 0: the build folder is ignored now
  })

  it('refuses to keep a session local once its plan has landed — D117 (publish-on-the-card)', async () => {
    const dir = makeTempRepo()
    await captureIoAsync(() => start(dir, ['first']))
    writeFileSync(join(buildDir(dir, activeBuild(dir) ?? ''), 'checkpoints'), 'baseline abc1234\nplan def5678\n')
    const { code, stderr } = await captureIoAsync(() => start(dir, ['--local']))
    expect(code).toBe(1)
    expect(stderr).toContain('this session can no longer be kept local')
    expect(stderr).toContain('plumbbob finish')
  })
})
