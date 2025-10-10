/**
 * Check if PR description contains closing keywords (fixes, closes, resolves) 
 * with issue references. Post reminder comment if missing, remove if present.
 * 
 * @param {object} params - Parameters passed from GitHub Actions
 * @param {object} params.github - GitHub API client (Octokit)
 * @param {object} params.context - GitHub Actions context
 */
module.exports = async ({ github, context, core }) => {
  if (!context || !context.payload) {
    core.setFailed('Context or context.payload is undefined');
    return;
  }
  
  const pr = context.payload.pull_request;
  
  if (!pr) {
    core.setFailed('pull_request data is missing from context.payload');
    return;
  }
  const body = pr.body || '';
  const closingReferencePattern = /\b(?:close[sd]?|fix(?:es|ed)?|resolve[sd]?)(?:\s*[:\-]?\s+)(?:#\d+|https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/issues\/\d+|[\w.-]+\/[\w.-]+#\d+)/i;
  const marker = '<!-- issue-reference-reminder -->';
  const { owner, repo } = context.repo;
  const issue_number = pr.number;

  // Fetch all comments on the PR
  const comments = await github.paginate(github.rest.issues.listComments, {
    owner,
    repo,
    issue_number,
    per_page: 100,
  });

  // Find existing bot reminder comment
  const existingReminder = comments.find(
    (comment) => comment.body && comment.body.includes(marker) && comment.user?.type === 'Bot'
  );

  // Check if PR body contains closing reference
  if (closingReferencePattern.test(body)) {
    // Remove reminder if it exists and PR now has reference
    if (existingReminder) {
      await github.rest.issues.deleteComment({
        owner,
        repo,
        comment_id: existingReminder.id,
      });
      console.log(`✓ Removed reminder comment from PR #${issue_number}`);
    } else {
      console.log(`✓ PR #${issue_number} has closing reference`);
    }
    return;
  }

  // Don't post duplicate reminders
  if (existingReminder) {
    console.log(`→ Reminder already exists on PR #${issue_number}`);
    return;
  }

  // Post reminder comment
  const reminderBody = `${marker}
Hi @${pr.user.login}, please add a closing issue reference (e.g. \`Fixes #123\`) to this pull request description so the linked issue closes automatically when merged.`;

  await github.rest.issues.createComment({
    owner,
    repo,
    issue_number,
    body: reminderBody,
  });

  console.log(`→ Posted reminder comment on PR #${issue_number}`);
};
