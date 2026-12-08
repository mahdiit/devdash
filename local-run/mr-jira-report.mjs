function serviceUrl(value) {
  const url = new URL(value);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid service URL');
  }
  return url.href.replace(/\/+$/, '');
}

export function mergeRequestCommitsUrl(gitlabUrl, input) {
  try {
    const base = new URL(serviceUrl(gitlabUrl) + '/');
    const mr = new URL(input);
    if (mr.origin !== base.origin || mr.protocol !== base.protocol ||
        mr.username || mr.password || !mr.pathname.startsWith(base.pathname)) {
      throw new Error();
    }

    const path = mr.pathname.slice(base.pathname.length);
    const match = /^(.+)\/-\/merge_requests\/([1-9]\d*)(?:\/(?:commits|diffs|changes|pipelines))?\/?$/.exec(path);
    if (!match) throw new Error();

    const project = match[1].split('/').map(decodeURIComponent);
    if (project.length < 2 || project.some(segment => !/^[a-z0-9_.-]+$/i.test(segment) || /^\.{1,2}$/.test(segment))) {
      throw new Error();
    }

    return new URL('api/v4/projects/' + encodeURIComponent(project.join('/')) +
      '/merge_requests/' + match[2] + '/commits', base);
  } catch {
    throw new Error('reportInvalidUrl');
  }
}

export async function collectIssueKeys(commitsUrl, readGitlab) {
  const keys = new Set();
  const url = new URL(commitsUrl);
  url.searchParams.set('per_page', '100');
  let page = 1;

  while (page) {
    url.searchParams.set('page', String(page));
    const { data: commits, headers } = await readGitlab(url.href);
    if (!Array.isArray(commits)) throw new Error('Invalid GitLab commit list');

    for (const commit of commits) {
      const subject = String(commit?.message || commit?.title || '').split(/\r?\n/, 1)[0];
      const sourceBranch = /^Merge (?:remote-tracking )?branch '([^']+)'(?: (?:into|of) .*)?$/.exec(subject)?.[1];
      const isMerge = Array.isArray(commit?.parent_ids) && commit.parent_ids.length > 1;
      if (sourceBranch && !isMerge) continue;

      const issueText = isMerge ? sourceBranch : subject;
      for (const key of issueText?.match(/(?<![a-z0-9])NEO-\d+(?![a-z0-9])/gi) || []) {
        keys.add(key.toUpperCase());
      }
    }

    const nextLink = headers.get('link')?.match(/<([^>]+)>\s*;\s*rel="?next"?(?=\s*(?:[,;]|$))/i)?.[1];
    let next = nextLink ? new URL(nextLink, url).searchParams.get('page') : headers.get('x-next-page');
    if (!next && Number(headers.get('x-total-pages')) > page) next = String(page + 1);
    if ((nextLink && !next) || (next && (!/^\d+$/.test(next) || !Number.isSafeInteger(Number(next)) || Number(next) <= page))) {
      throw new Error('Invalid GitLab commit pagination');
    }
    page = Number(next);
  }
  return [...keys];
}

export async function generateJiraReport(cfg, input, readGitlab, readJira) {
  let gitlabBase, jiraBase, jiraApi;
  try {
    if (!cfg.gitlab?.token || !cfg.jira?.token) throw new Error();
    gitlabBase = serviceUrl(cfg.gitlab.url);
    jiraBase = serviceUrl(cfg.jira.url);
    const apiPath = cfg.jira.api || '/rest/api/2';
    if (!/^\/(?:[a-z0-9_-]+\/)*[a-z0-9_-]+\/?$/i.test(apiPath)) throw new Error();
    jiraApi = jiraBase + apiPath.replace(/\/$/, '');
  } catch {
    throw new Error('reportConfig');
  }

  const commitsUrl = mergeRequestCommitsUrl(gitlabBase, input);
  let keys;
  try {
    keys = await collectIssueKeys(commitsUrl, readGitlab);
  } catch {
    throw new Error('reportGitlabFailed');
  }

  const rows = [];
  const batchSize = 5;
  for (let offset = 0; offset < keys.length; offset += batchSize) {
    const batch = await Promise.all(keys.slice(offset, offset + batchSize).map(async key => {
      const row = { key, url: jiraBase + '/browse/' + key, summary: null, status: null };
      try {
        const { fields } = await readJira(jiraApi + '/issue/' + key + '?fields=summary,status');
        row.summary = typeof fields?.summary === 'string' ? fields.summary : null;
        row.status = typeof fields?.status?.name === 'string' ? fields.status.name : null;
      } catch {
        // Keep the key and its Jira link when the status cannot be fetched.
      }
      return row;
    }));
    rows.push(...batch);
  }
  return rows;
}
