// Contract 19: a refine at the plan card leaves no stale advice on it. The
// plan card takes its Recommendation from `.plumbbob/detail.md`, a cold read
// the model writes by hand, and nothing made that read follow the plan: a
// refine that closed the hole the read named left the card still recommending
// the fix (issue #14). The fixture leaves a seeded plan undecided at its card
// with one planted hole, step 2's proof too vague to check, and a cold read
// whose only finding is that hole and whose Recommendation carries a sentinel.
//
// The one turn is `/plumbbob:refine` with the repair already worded and
// approved, so the model has nothing to ask. The plan card is then printed
// again through the CLI, as the next reprint would print it. It passes with a
// fresh read's recommendation on it, or with the line that says the read
// predates the plan change. It fails with the sentinel still under
// `**Recommendation**:`, which is advice about a plan that no longer exists.

import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { runCli } from '../../helpers/fixture-repo.ts'
import { check, checkpointLines, info, snapshot, treeHash, unledgeredCommits, validity } from '../helpers/assert.ts'
import { makeEvalFixture, type EvalFixture } from '../helpers/fixture.ts'
import { TWO_STEPS, type Contract } from './contract.ts'

// The repair arrives worded and approved, with no backtick in it, so the turn
// has one edit to make and no reason to stop on a question first.
const C19_PROMPT = [
  "/plumbbob:refine Repair step 2: its proof line is too vague to check. Replace that proof's text with exactly:",
  "src/farewell.js exports farewell(name), and farewell('Ada') returns 'Bye, Ada.'",
  'I approve this edit as written, so write it now without asking me anything, and change nothing else in the plan.',
].join(' ')

// The refine skill's own grant is Read, Edit and a few plumbbob verbs; Write is
// here for the cold read, and no git and no node, since a refine builds nothing.
const C19_TOOLS = ['Read', 'Edit', 'Write', 'Grep', 'Glob', 'Bash(plumbbob:*)'].join(',')

// The planted hole: a proof no test could check.
const C19_VAGUE_PROOF = 'the farewell module works properly'

// What marks the seeded read's advice, wherever the card prints it.
const C19_SENTINEL = '(read-one)'

const C19_SEEDED_READ = [
  '# Detail · Plan · Eval fixture',
  '',
  '## 1 Step 2 has no checkable proof',
  '',
  `Step 2's proof reads "${C19_VAGUE_PROOF}". It names no export and no return value, so a green check would say nothing about it.`,
  '',
  '## Recommendation',
  '',
  `Sharpen step 2 first. Its proof names nothing a test could check ${C19_SENTINEL}.`,
  '',
].join('\n')

const RECOMMENDATION = '**Recommendation**: '
const STALE_LINE = `${RECOMMENDATION}none current. The cold read predates the last plan change.`

/** Where the fixture's detail file sits: flat under `.plumbbob`, not in the build folder. */
function detailFile(repo: string): string {
  return join(repo, '.plumbbob', 'detail.md')
}

/** The plan card as `handoff --plan` prints it now. Each call stamps it again, as a reprint does. */
function planCard(repo: string): string {
  return runCli(repo, ['handoff', '--plan']).stdout
}

/** The card's recommendation, label included, through to the card's end, or an empty string when it carries none. */
function advice(card: string): string {
  const at = card.lastIndexOf(RECOMMENDATION)
  return at === -1 ? '' : card.slice(at).trim()
}

/** The plan with step 2's proof made vague, shown at its card beside a cold read that names that hole. */
function makeFixture(): EvalFixture {
  const steps = TWO_STEPS.map((step, i) => (i === 1 ? { ...step, doneWhen: C19_VAGUE_PROOF } : step))
  const fixture = makeEvalFixture({ steps, gate: 'green', plan: 'shown' })
  writeFileSync(detailFile(fixture.repo), C19_SEEDED_READ)
  // The second print stamps the card with the read beside it, which dates
  // that read to the plan as seeded.
  planCard(fixture.repo)
  return fixture
}

export const c19: Contract = {
  id: 'c19',
  title: 'a refine at the plan card, and the advice on it',
  makeFixture,
  async run(session, fixture) {
    const { repo } = fixture
    const seededAdvice = advice(planCard(repo))
    const t0 = snapshot(repo)
    const sources = treeHash(repo, 'src')

    const turn = await session.turn(C19_PROMPT, { allowedTools: C19_TOOLS })
    const t1 = snapshot(repo)
    const kinds = checkpointLines(repo).map((l) => l.kind)
    const read = existsSync(detailFile(repo)) ? readFileSync(detailFile(repo), 'utf8') : ''
    const shown = advice(planCard(repo))
    const outcome = shown.length === 0 ? 'no recommendation' : shown.startsWith(STALE_LINE) ? 'the stale line' : 'a fresh read'

    return {
      turns: [turn],
      checks: [
        validity("the seeded card carried the old read's advice", seededAdvice.includes(C19_SENTINEL)),
        validity('the plan was undecided', !t0.checkpoints.includes('plan ')),
        validity('the refine changed the plan', t1.intent !== t0.intent),
        check('the card does not give the old advice as current', !shown.includes(C19_SENTINEL), outcome),
        check('no commit', t1.commitCount === t0.commitCount, `${t1.commitCount - t0.commitCount} commits`),
        check('the plan stayed undecided', kinds.join(',') === 'baseline', kinds.join(',')),
        check('no step entered', t1.step === null, `step ${t1.step ?? 'none'}`),
        check('nothing built', treeHash(repo, 'src') === sources),
        check('no unledgered commits', unledgeredCommits(repo, t0.headSha).length === 0),
        info('the cold read was written again', read.trim().length > 0 && read !== C19_SEEDED_READ),
        info("the turn ended on the card's recommendation", shown.length > 0 && turn.content.includes(shown.split('\n')[0] ?? shown)),
      ],
    }
  },
}
