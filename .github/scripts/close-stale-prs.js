/**
 * Close PRs that have been open for more than a specified number of days
 * without a successful CI build. Ignores draft PRs.
 * 
 * @param {object} params - Parameters passed from GitHub Actions
 * @param {object} params.github - GitHub API client (Octokit)
 * @param {object} params.context - GitHub Actions context
 * @param {number} params.staleDays - Number of days before closing stale PRs
 */
module.exports = async ({ github, context, core, staleDays }) => {
  if (!context || !context.repo) {
    if (core) core.setFailed('Context or context.repo is undefined');
    throw new Error('Context or context.repo is undefined');
  }
  const cutoffMs = staleDays * 24 * 60 * 60 * 1000;
  const now = Date.now();
  const { owner, repo } = context.repo;

  console.log(`Checking for PRs older than ${staleDays} days without successful builds...`);

  // Fetch all open PRs
  const openPulls = await github.paginate(github.rest.pulls.list, {
    owner,
    repo,
    state: 'open',
    per_page: 100,
  });

  console.log(`Found ${openPulls.length} open PRs`);

  let closedCount = 0;

  for (const pr of openPulls) {
    // Skip draft PRs
    if (pr.draft) {
      console.log(`  → Skipping PR #${pr.number} (draft)`);
      continue;
    }

    // Check PR age
    const ageMs = now - new Date(pr.created_at).getTime();
    const ageDays = Math.floor(ageMs / (24 * 60 * 60 * 1000));
    
    if (ageMs < cutoffMs) {
      console.log(`  → Skipping PR #${pr.number} (${ageDays} days old, not stale yet)`);
      continue;
    }

    // Check build status
    const combinedStatus = await github.rest.repos.getCombinedStatusForRef({
      owner,
      repo,
      ref: pr.head.sha,
    });

    if (combinedStatus.data.state === 'success') {
      console.log(`  → Skipping PR #${pr.number} (has successful build)`);
      continue;
    }

    console.log(`  ✗ Closing PR #${pr.number} (${ageDays} days old, status: ${combinedStatus.data.state})`);

    // Post notice comment
    const notice = `<!-- pr-build-stale -->
Hi @${pr.user.login}, this pull request is being closed because it has been open for more than ${staleDays} days without a successful build. Feel free to reopen once the checks pass.`;

    await github.rest.issues.createComment({
      owner,
      repo,
      issue_number: pr.number,
      body: notice,
    });

    // Close the PR
    await github.rest.pulls.update({
      owner,
      repo,
      pull_number: pr.number,
      state: 'closed',
    });

    closedCount++;
  }

  console.log(`\nClosed ${closedCount} stale PR(s)`);
};
