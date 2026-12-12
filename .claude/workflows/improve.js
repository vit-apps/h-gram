export const meta = {
  name: 'improve',
  description: 'h-gram improvement cycle: shape → record → build → test/fix loop → review → publish to preview (never live)',
  whenToUse: 'Any change to the h-gram game (new feature, fix, content, art, tuning). Pass the request text as args.',
  phases: [
    { title: 'Shape', detail: 'game-designer + hebrew-expert turn the request into a change brief' },
    { title: 'Record', detail: 'writer adds a decision record' },
    { title: 'Build', detail: 'owning agents implement in parallel' },
    { title: 'Test', detail: 'tester runs verify; owners fix; loop until green (max 6)' },
    { title: 'Review', detail: 'reviewer checks against spec, plan, constraints' },
    { title: 'Publish preview', detail: 'build into docs/preview; stops before live' },
  ],
}

// args: { request: string } or a plain string.
const request = typeof args === 'string' ? args : (args && args.request) || ''
if (!request) throw new Error('improve: pass the change request as args')

const BRIEF = 'Read .claude/team-brief.md first and follow it.'
const OWNERS = ['game-designer', 'hebrew-expert', 'world-dev', 'screens-dev', 'phone-dev', 'block-artist', 'sound-designer', 'writer']

const BRIEF_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    rationale: { type: 'string' },
    tasks: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          owner: { type: 'string', enum: OWNERS },
          what: { type: 'string' },
          paths: { type: 'array', items: { type: 'string' } },
          tests: { type: 'string' },
        },
        required: ['owner', 'what', 'paths', 'tests'],
      },
    },
    decisions: { type: 'array', items: { type: 'string' } },
    contractChange: { type: 'boolean' },
  },
  required: ['summary', 'rationale', 'tasks', 'decisions', 'contractChange'],
}

const TEST_SCHEMA = {
  type: 'object',
  properties: {
    green: { type: 'boolean' },
    failures: {
      type: 'array',
      items: {
        type: 'object',
        properties: { owner: { type: 'string', enum: OWNERS.concat(['lead']) }, problem: { type: 'string' }, repro: { type: 'string' } },
        required: ['owner', 'problem', 'repro'],
      },
    },
  },
  required: ['green', 'failures'],
}

const REVIEW_SCHEMA = {
  type: 'object',
  properties: {
    findings: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['blocker', 'major', 'minor'] },
          owner: { type: 'string', enum: OWNERS.concat(['lead']) },
          where: { type: 'string' },
          problem: { type: 'string' },
        },
        required: ['severity', 'owner', 'where', 'problem'],
      },
    },
  },
  required: ['findings'],
}

// ── Shape ──
phase('Shape')
const design = await agent(
  `${BRIEF}\nChange request from the user:\n"""${request}"""\n\nShape it into a change brief: what to change and why (fun first, then learning), split into tasks per owning agent using the ownership table in design/plans/2026-12-13-h-gram-build-plan.md, each with the paths and the tests that prove it. List every decision being made. Set contractChange=true if src/core/types.ts, src/app/contracts.ts or src/art/types.ts must change.`,
  { agentType: 'game-designer', phase: 'Shape', schema: BRIEF_SCHEMA, label: 'design brief' })

const hebrewCheck = await agent(
  `${BRIEF}\nReview this change brief for anything touching Hebrew content, spelling pedagogy or wording, and return an improved brief (same schema). If nothing Hebrew-related, return it unchanged.\n${JSON.stringify(design)}`,
  { agentType: 'hebrew-expert', phase: 'Shape', schema: BRIEF_SCHEMA, label: 'hebrew check' })
const brief = hebrewCheck || design
if (brief.contractChange) log('Contract change required: the lead must approve it before the build. The brief flags it in the decision record.')

// ── Record ──
phase('Record')
await agent(
  `${BRIEF}\nWrite a decision record (next free ADR number in design/decisions/) for this change. Decided by: USER for the request itself, CALL for each design decision listed.\n${JSON.stringify(brief)}`,
  { agentType: 'writer', phase: 'Record', label: 'ADR' })

// ── Build ──
phase('Build')
const byOwner = {}
for (const t of brief.tasks) (byOwner[t.owner] = byOwner[t.owner] || []).push(t)
await parallel(Object.entries(byOwner).map(([owner, tasks]) => () =>
  agent(`${BRIEF}\nImplement your part of this change (test first). Full brief for context:\n${JSON.stringify(brief)}\n\nYour tasks:\n${JSON.stringify(tasks, null, 2)}`,
    { agentType: owner, phase: 'Build', label: `build:${owner}` })))

// ── Test / fix loop ──
phase('Test')
let green = false
for (let round = 1; round <= 6 && !green; round++) {
  const res = await agent(
    `${BRIEF}\nRun \`npm run verify\` (typecheck, unit tests, build, e2e). Also add or extend e2e tests covering this change:\n${brief.summary}\nTake screenshots of the affected screens and look at them for layout, RTL and Latin text. Report every failure with its owning agent.`,
    { agentType: 'tester', phase: 'Test', schema: TEST_SCHEMA, label: `verify #${round}` })
  if (!res) break
  green = res.green && res.failures.length === 0
  log(`verify round ${round}: ${green ? 'green' : res.failures.length + ' failures'}`)
  if (green) break
  const groups = {}
  for (const f of res.failures) (groups[f.owner] = groups[f.owner] || []).push(f)
  await parallel(Object.entries(groups).map(([owner, fs]) => () =>
    agent(`${BRIEF}\nFix these failures (then rerun the relevant tests):\n${JSON.stringify(fs, null, 2)}`,
      { agentType: owner === 'lead' ? 'general-purpose' : owner, phase: 'Test', label: `fix:${owner}` })))
}
if (!green) log('Still failing after 6 rounds; the lead must take over before publishing.')

// ── Review ──
phase('Review')
const review = await agent(
  `${BRIEF}\nReview the working-tree changes (git diff) for this change:\n${brief.summary}\nVerify each finding before reporting.`,
  { agentType: 'reviewer', phase: 'Review', schema: REVIEW_SCHEMA, label: 'review' })
const serious = (review ? review.findings : []).filter(f => f.severity !== 'minor')
if (serious.length) {
  const g = {}
  for (const f of serious) (g[f.owner] = g[f.owner] || []).push(f)
  await parallel(Object.entries(g).map(([owner, fs]) => () =>
    agent(`${BRIEF}\nFix these review findings and rerun the relevant tests:\n${JSON.stringify(fs, null, 2)}`,
      { agentType: owner === 'lead' ? 'general-purpose' : owner, phase: 'Review', label: `review-fix:${owner}` })))
  const recheck = await agent(`${BRIEF}\nRun \`npm run verify\` once more and report.`,
    { agentType: 'tester', phase: 'Review', schema: TEST_SCHEMA, label: 'verify after review' })
  green = !!recheck && recheck.green
}

// ── Publish preview ──
phase('Publish preview')
if (green) {
  await agent(
    `${BRIEF}\nYou act for the lead. Run \`npm run build:preview\`, then \`git add -A\` and commit with a message summarizing: ${brief.summary}. Push to origin main. Do NOT run \`npm run promote\`; going live needs the user's explicit approval.`,
    { agentType: 'general-purpose', phase: 'Publish preview', label: 'publish preview' })
}

return {
  summary: brief.summary,
  decisions: brief.decisions,
  green,
  reviewFindings: review ? review.findings : [],
  next: green
    ? 'Preview is published at https://vit-apps.github.io/h-gram/preview/. Ask the user to try it (design/real-phone-checklist.md) and approve; then run /promote.'
    : 'Not published: verification is not green. The lead must fix it first.',
}
