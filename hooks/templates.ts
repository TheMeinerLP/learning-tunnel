// Default files, written only when they are missing. English for now; Task 3 moves them into the string tables.

export const RULES_TEMPLATE = [
  '---',
  'type: note',
  '---',
  '',
  '# Teaching rules',
  '',
  'Edit this list to change how the tutor teaches. The tutor reads it at the start of each block.',
  '',
  '- One task per message, short.',
  '- Do not mention unrelated projects.',
  '- Every new explanation gets an analogy from the learner\'s world (from "About me") and its link to the previous concept, and says where the analogy breaks.',
  '- Show a small diagram when structure matters.',
  '- Every step ends in something concrete the learner can run or see.',
  '- The learner types, the tutor reviews; the tutor does not do the work for them.',
  '- Compiler and runtime errors are teaching moments: read them together.',
  '',
].join('\n');

export const PROFILE_TEMPLATE = [
  '---',
  'type: note',
  'last_checked: never',
  '---',
  '',
  '# Learner profile',
  '',
  '<!-- summary:start -->',
  '<!-- summary:end -->',
  '',
  '## Summary',
  '',
  'Filled in by the analysis after each block.',
  '',
  '## About me',
  '',
  '## What works',
  '',
  '## Recurring problems',
  '',
].join('\n');

export const PARKING_TEMPLATE = [
  '---',
  'type: note',
  '---',
  '',
  '# Parking lot',
  '',
  'Thoughts parked with `park: …` during a block. Append-only.',
  '',
].join('\n');
