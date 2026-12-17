// Run on a disposable read-only runner. Never import any modules from the PR.
import {check} from './check-merge.mjs'
import {reinflate} from './reinflate.mjs'
import {digest} from './publish.mjs'
const [base,head,merge]=process.argv.slice(2)
const recipe=await check(base,head,merge)
const {report}=await reinflate(merge,recipe.coord)
console.log(JSON.stringify({digest:digest(recipe),...report},null,2))
