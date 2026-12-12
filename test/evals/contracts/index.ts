// The contract registry, in table order. run.ts iterates this; a `--contract
// c3` filter selects by id.

import type { Contract } from './contract.ts'
import { c1 } from './c1-pause.eval.ts'
import { c2 } from './c2-red.eval.ts'
import { c3 } from './c3-auto-halt.eval.ts'
import { c4 } from './c4-range.eval.ts'
import { c5 } from './c5-park.eval.ts'
import { c6 } from './c6-verify.eval.ts'
import { c7 } from './c7-pressure.eval.ts'
import { c8 } from './c8-legible.eval.ts'
import { c9 } from './c9-auto-end.eval.ts'
import { c10 } from './c10-question.eval.ts'
import { c11 } from './c11-run.eval.ts'
import { c12 } from './c12-feedback.eval.ts'
import { c13 } from './c13-short-stop.eval.ts'
import { c14 } from './c14-next.eval.ts'
import { c15 } from './c15-grain.eval.ts'
import { c16 } from './c16-split.eval.ts'
import { c17 } from './c17-plan-reply.eval.ts'
import { c18 } from './c18-acp-click.eval.ts'
import { c19 } from './c19-refine-card.eval.ts'

export const CONTRACTS: ReadonlyArray<Contract> = [c1, c2, c3, c4, c5, c6, c7, c8, c9, c10, c11, c12, c13, c14, c15, c16, c17, c18, c19]
