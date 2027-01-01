const MAX_ATTEMPTS = 5000;
const MAX_HINTS = 20;
const DAY_MS = 86400000;
const isRecord = value => value !== null && typeof value === "object" && !Array.isArray(value);
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const median = values => {
  if (!values.length) return null;
  const sorted = [...values].sort((a,b)=>a-b), middle = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle-1]+sorted[middle])/2;
};
function validateAttempt(a, i) {
  if (!isRecord(a)) throw new TypeError(`Attempt ${i+1} must be an object.`);
  if (typeof a.skillId !== "string" || !a.skillId.trim() || a.skillId.length > 80) throw new TypeError(`Attempt ${i+1} has an invalid skillId.`);
  if (typeof a.skillLabel !== "string" || !a.skillLabel.trim() || a.skillLabel.length > 120) throw new TypeError(`Attempt ${i+1} has an invalid skillLabel.`);
  if (typeof a.correct !== "boolean") throw new TypeError(`Attempt ${i+1} must specify correct as a boolean.`);
  if (a.hintsUsed !== undefined && (!Number.isInteger(a.hintsUsed) || a.hintsUsed < 0 || a.hintsUsed > MAX_HINTS)) throw new TypeError(`Attempt ${i+1} hintsUsed must be an integer from 0 to ${MAX_HINTS}.`);
  if (a.durationSeconds !== undefined && (!Number.isFinite(a.durationSeconds) || a.durationSeconds < 1 || a.durationSeconds > 86400)) throw new TypeError(`Attempt ${i+1} durationSeconds must be between 1 and 86400.`);
  if (a.confidence !== undefined && (!Number.isFinite(a.confidence) || a.confidence < 0 || a.confidence > 1)) throw new TypeError(`Attempt ${i+1} confidence must be between 0 and 1.`);
  if (a.evidenceScore !== undefined && (!Number.isFinite(a.evidenceScore) || a.evidenceScore < 0 || a.evidenceScore > 1)) throw new TypeError(`Attempt ${i+1} evidenceScore must be between 0 and 1.`);
  const attemptedAt = a.attemptedAt === undefined ? new Date().toISOString() : a.attemptedAt;
  if (typeof attemptedAt !== "string" || !Number.isFinite(Date.parse(attemptedAt))) throw new TypeError(`Attempt ${i+1} attemptedAt must be a valid date string.`);
  return {...a, attemptedAt:new Date(attemptedAt).toISOString()};
}
function analyseSkill(items, now) {
  const ordered=[...items].sort((a,b)=>Date.parse(a.attemptedAt)-Date.parse(b.attemptedAt));
  let alpha=2,beta=2,effectiveEvidence=0;
  for(const a of ordered){const w=1/(1+0.35*(a.hintsUsed??0)),s=a.evidenceScore??(a.correct?1:0);effectiveEvidence+=w;alpha+=w*s;beta+=w*(1-s);}
  const total=alpha+beta, mastery=alpha/total, uncertainty=Math.sqrt(alpha*beta/(total*total*(total+1)));
  const lower=clamp(mastery-1.282*uncertainty,0,1),upper=clamp(mastery+1.282*uncertainty,0,1);
  const recommendation=ordered.length<3?{action:"Build a baseline",reason:"There are not yet enough attempts to estimate this skill reliably. Try a few short, varied questions.",days:1}:mastery<.55?{action:"Rebuild the foundations",reason:"Recent evidence suggests this skill needs more supported practice before moving to harder questions.",days:1}:mastery<.78?{action:"Practise retrieval",reason:"The skill is developing. Mix short recall questions with one worked problem, then try again without hints.",days:2}:{action:"Maintain with spaced review",reason:"Current evidence is encouraging. Revisit later with a fresh question to check that the skill remains available.",days:mastery>=.9?7:4};
  const recent=ordered.slice(-3),previous=ordered.slice(-6,-3),acc=list=>list.length?list.filter(a=>a.correct).length/list.length:null;
  const ra=acc(recent),pa=acc(previous),confidence=ordered.filter(a=>typeof a.confidence==="number");
  const timed=ordered.filter(a=>typeof a.durationSeconds==="number"),hinted=ordered.filter(a=>typeof a.hintsUsed==="number");
  const gap=confidence.length>=3?confidence.reduce((s,a)=>s+a.confidence,0)/confidence.length-confidence.filter(a=>a.correct).length/confidence.length:null;
  const latest=ordered[ordered.length-1],reviewBase=Date.parse(latest.attemptedAt);
  return {skillId:latest.skillId,skillLabel:latest.skillLabel,attempts:ordered.length,effectiveEvidence:Number(effectiveEvidence.toFixed(2)),masteryEstimate:Number(mastery.toFixed(3)),uncertainty80:[Number(lower.toFixed(3)),Number(upper.toFixed(3))],evidenceLevel:ordered.length<3?"early":ordered.length<6?"developing":"established",observedAccuracy:Number((ordered.filter(a=>a.correct).length/ordered.length).toFixed(3)),recentAccuracy:ra===null?null:Number(ra.toFixed(3)),previousAccuracy:pa===null?null:Number(pa.toFixed(3)),trend:ra===null||pa===null?"not-enough-history":ra-pa>=.15?"improving":ra-pa<=-.15?"needs-attention":"steady",confidenceCalibrationGap:gap===null?null:Number(gap.toFixed(3)),medianDurationSeconds:median(timed.map(a=>a.durationSeconds)),hintsPerAttempt:hinted.length?Number((hinted.reduce((s,a)=>s+a.hintsUsed,0)/hinted.length).toFixed(2)):null,lastAttemptAt:latest.attemptedAt,nextReviewAt:new Date(Math.max(now,reviewBase)+recommendation.days*DAY_MS).toISOString(),recommendation:{action:recommendation.action,reason:recommendation.reason},reviewIntervalDays:recommendation.days,priority:Number((100*(1-mastery)+20*uncertainty).toFixed(1))};
}
export function analyseLearningSignals(input) {
  if(!isRecord(input)||!Array.isArray(input.attempts))throw new TypeError("Provide an object with an attempts array.");
  if(input.attempts.length>MAX_ATTEMPTS)throw new RangeError(`At most ${MAX_ATTEMPTS} attempts can be analysed at once.`);
  const nowValue=input.now===undefined?new Date():new Date(input.now);
  if(!Number.isFinite(nowValue.getTime()))throw new TypeError("now must be a valid date.");
  const groups=new Map();
  for(const a of input.attempts.map(validateAttempt)){
    if(!groups.has(a.skillId))groups.set(a.skillId,[]);
    const group=groups.get(a.skillId);
    if(group.length && group[0].skillLabel!==a.skillLabel)throw new TypeError(`Skill ${a.skillId} has inconsistent labels.`);
    group.push(a);
  }
  const skills=[...groups.values()].map(group=>analyseSkill(group,nowValue.getTime())).sort((a,b)=>b.priority-a.priority||a.skillLabel.localeCompare(b.skillLabel));
  return {engine:"shadecode-cortex-learning-signals",version:1,generatedAt:nowValue.toISOString(),totalAttempts:input.attempts.length,skillCount:skills.length,skills,limitations:["Estimates are based only on supplied practice events.","This is a learning aid, not a validated psychometric test or exam-grade predictor.","Small samples create wide uncertainty; do not treat an estimate as a fact about a learner.","Time is descriptive and is not used to score correctness.","Hint, timing and confidence summaries are omitted when the source did not measure them."]};
}
