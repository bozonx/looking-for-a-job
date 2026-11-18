import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseStrider, striderDetail } from '../providers/strider.ts';

test('Strider: карточки дедуплицируются, описание не подменяется краткой карточкой', async () => {
  const card = `<li class="relative group/job-listing-item"><h2>Senior TS Engineer</h2><span class="!leading-none pt-px">TypeScript</span><a href="/jobs/senior-engineer-997a5b03"></a></li>`;
  const jobs = parseStrider(card + card);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0]!.extId, '997a5b03');
  assert.deepEqual(jobs[0]!.tags, ['TypeScript']);
  const html = `<script type="application/ld+json">${JSON.stringify({ '@type': 'JobPosting', title: 'Senior TS Engineer', description: '<p>Build systems</p>', datePosted: '2026-10-01', employmentType: 'FULL_TIME', hiringOrganization: { name: 'Strider' } })}</script>
    <h1>Senior TS Engineer</h1><p>Argentina, Brazil (100% remote)</p><p>English level C1</p><h2>Requirements</h2><p>Build systems</p><h3>What makes you stand out</h3><p>Production experience</p><a href="https://app.onstrider.com/join?job_listing=997a5b03-uuid&amp;utm_source=jobs">Apply</a><h2>Interested in this job?</h2><p>Other jobs</p>`;
  const built = await striderDetail(html, 'https://www.onstrider.com/jobs/senior-engineer-997a5b03', jobs[0]!.extId);
  assert.equal(built.data.posted_at, '2026-10-01');
  assert.match(built.data.location!, /Argentina/);
  assert.equal(built.data.real_url, null);
  assert.match(built.body, /Production experience/);
  assert.match(built.body, /English level C1/);
  assert.match(built.body, /job_listing=997a5b03-uuid&/);
  assert.doesNotMatch(built.body, /Other jobs/);
  await assert.rejects(striderDetail('<h1>Login</h1>', 'https://www.onstrider.com/jobs/x', 'x'), /нет полного описания/);
});
