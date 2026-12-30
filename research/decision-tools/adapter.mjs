// Optional entry point after python research/joint-plans/build.py.
import {propose} from '../joint-plans/search.mjs';
import {observe} from './tools.mjs';
export function analyzeOpening(view,baseline,dex,mode='off'){
 const decision=propose(view,baseline,dex);
 return {decision,diagnostic:observe(decision,mode)};
}
