// Run by the repo's pre-commit hook (../.husky/pre-commit) for staged files in mobile/,
// from this folder, so Prettier and ESLint use this app's own config. The only test-related
// step is the test-plan check (also `npm test`'s pretest, which CI runs): a test ID missing
// from TEST-PLAN.md stops the commit instead of turning CI red.
module.exports = {
  '*.{ts,tsx,js,jsx}': ['prettier --write --ignore-unknown', 'eslint --fix'],
  '*.{json,md,yml,yaml}': 'prettier --write --ignore-unknown',
  // Runs once (no file list): the check reads every test file and the plan.
  '{__tests__/**,TEST-PLAN.md}': () => 'node scripts/check-test-plan.mjs',
};
