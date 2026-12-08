import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as extension from '../devdash-extension/mr-jira-report.mjs';
import * as local from '../local-run/mr-jira-report.mjs';

const gitlabUrl = 'https://gitlab.example.test/gitlab';
const mrUrl = gitlabUrl + '/group/subgroup/project/-/merge_requests/42/diffs?view=parallel#file';
const commitsPath = '/gitlab/api/v4/projects/group%2Fsubgroup%2Fproject/merge_requests/42/commits';
const merge = message => ({ message, parent_ids: ['parent-one', 'parent-two'] });

for (const [edition, report] of Object.entries({ extension, local })) {
  test(edition + ' validates and resolves GitLab MR URLs', () => {
    assert.equal(report.mergeRequestCommitsUrl(gitlabUrl, mrUrl).href,
      'https://gitlab.example.test' + commitsPath);
    for (const invalid of [
      'not a URL',
      mrUrl.replace('gitlab.example.test', 'other.example.test'),
      mrUrl.replace('https:', 'http:'),
      mrUrl.replace('/gitlab/', '/gitlab-other/'),
      mrUrl.replace('/42/', '/0/'),
      mrUrl.replace('/42/', '/abc/'),
      mrUrl.replace('/42/', '/42extra/'),
      mrUrl.replace('https://', 'https://name@'),
      mrUrl.replace('/subgroup/', '/%FF/'),
      mrUrl.replace('/subgroup/', '/bad%2Fsegment/'),
    ]) {
      assert.throws(() => report.mergeRequestCommitsUrl(gitlabUrl, invalid), /reportInvalidUrl/);
    }
  });

  test(edition + ' collects unique source-branch keys across commit pages', async () => {
    const calls = [];
    const keys = await report.collectIssueKeys(report.mergeRequestCommitsUrl(gitlabUrl, mrUrl), async input => {
      const url = new URL(input);
      assert.equal(url.origin, 'https://gitlab.example.test');
      assert.equal(url.pathname, commitsPath);
      const page = url.searchParams.get('page');
      calls.push(page);
      if (page === '1') {
        return {
          data: [
            merge("Merge branch 'feature/NEO-123-payment' into 'NEO-999'\n\nSee NEO-888"),
            { message: "Merge branch 'NEO-222' into 'develop'", parent_ids: ['parent-one'] },
            merge("Merge branch 'feature/NEO-123x' into 'develop'"),
            merge("Merge branch 'feature/XNEO-333' into 'develop'"),
          ],
          headers: new Headers({ link: '<' + commitsPath + '?page=2>; rel="next"' }),
        };
      }
      if (page === '2') {
        return {
          data: [merge("Merge branch 'hotfix/neo-123-follow-up' into 'develop'")],
          headers: new Headers({ 'x-next-page': '3' }),
        };
      }
      return { data: [merge("Merge remote-tracking branch 'origin/bugfix/NEO-456'")], headers: new Headers() };
    });
    assert.deepEqual(calls, ['1', '2', '3']);
    assert.deepEqual(keys, ['NEO-123', 'NEO-456']);
  });

  test(edition + ' distinguishes no matches from a failed commit page', async () => {
    const url = report.mergeRequestCommitsUrl(gitlabUrl, mrUrl);
    assert.deepEqual(await report.collectIssueKeys(url, async () => ({
      data: [merge("Merge branch 'maintenance' into 'NEO-999'")],
      headers: new Headers(),
    })), []);
    await assert.rejects(report.collectIssueKeys(url, async input => {
      if (new URL(input).searchParams.get('page') === '2') throw new Error('GitLab unavailable');
      return {
        data: [merge("Merge branch 'NEO-123' into 'develop'")],
        headers: new Headers({ 'x-next-page': '2' }),
      };
    }), /GitLab unavailable/);
  });

  test(edition + ' reports issues named in commit subjects as well as merged branches', async () => {
    const cfg = {
      gitlab: { url: gitlabUrl, token: 'fixture' },
      jira: { url: 'https://jira.example.test', token: 'fixture' },
    };
    const rows = await report.generateJiraReport(cfg, mrUrl, async () => ({
      headers: new Headers(),
      data: [
        merge("Merge branch 'feature/update-profile' into 'NEO-777'\n\nSee NEO-888"),
        { title: 'Update profile NEO-101', parent_ids: ['parent-one'] },
        merge("Merge branch 'fix/NEO-202-profile' into 'develop'"),
        { message: 'Fix profile neo-202\n\nSee NEO-999', parent_ids: ['parent-one'] },
        merge("Merge branch 'updateSettingsNEO-303' into 'develop'"),
        { message: 'Update settings NEO-303', parent_ids: ['parent-one'] },
      ],
    }), async () => ({ fields: { summary: 'Example issue', status: { name: 'Done' } } }));
    assert.deepEqual(rows.map(row => [row.key, row.status]), [
      ['NEO-101', 'Done'], ['NEO-202', 'Done'], ['NEO-303', 'Done'],
    ]);
  });

  test(edition + ' reports all current Jira statuses and preserves unavailable rows', async () => {
    const cfg = {
      gitlab: { url: gitlabUrl, token: 'fixture' },
      jira: { url: 'https://jira.example.test/jira', api: '/rest/api/3', token: 'fixture' },
    };
    const readGitlab = async () => ({
      headers: new Headers(),
      data: ['123', '456', '789'].map(id => merge("Merge branch 'feature/NEO-" + id + "'")),
    });
    let firstStatus = 'In Progress';
    const readJira = async input => {
      const url = new URL(input);
      assert.equal(url.origin, 'https://jira.example.test');
      assert.equal(url.searchParams.get('fields'), 'summary,status');
      assert.match(url.pathname, /^\/jira\/rest\/api\/3\/issue\/NEO-\d+$/);
      if (url.pathname.endsWith('789')) throw new Error('Issue unavailable');
      return { fields: { summary: 'Example issue', status: { name: url.pathname.endsWith('123') ? firstStatus : 'Closed' } } };
    };
    const rows = await report.generateJiraReport(cfg, mrUrl, readGitlab, readJira);
    assert.deepEqual(rows.map(row => [row.key, row.status]), [
      ['NEO-123', 'In Progress'], ['NEO-456', 'Closed'], ['NEO-789', null],
    ]);
    assert.equal(rows[0].summary, 'Example issue');
    assert.equal(rows[2].url, 'https://jira.example.test/jira/browse/NEO-789');
    firstStatus = 'Done';
    assert.equal((await report.generateJiraReport(cfg, mrUrl, readGitlab, readJira))[0].status, 'Done');
  });

  test(edition + ' rejects missing configuration and invalid URLs before service reads', async () => {
    const cfg = {
      gitlab: { url: gitlabUrl, token: 'fixture' },
      jira: { url: 'https://jira.example.test', token: 'fixture' },
    };
    let requests = 0;
    const read = async () => { requests++; };
    await assert.rejects(report.generateJiraReport({}, mrUrl, read, read), /reportConfig/);
    await assert.rejects(report.generateJiraReport(cfg, 'https://other.example.test', read, read), /reportInvalidUrl/);
    assert.equal(requests, 0);
    await assert.rejects(report.generateJiraReport(cfg, mrUrl, read, read), /reportGitlabFailed/);
    assert.equal(requests, 1);
  });
}
