import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { jobPosting } from './jsonld.ts';
import { extractDjinniMeta } from '../providers/feed.ts';

describe('jobPosting', () => {
  it('извлекает applicantLocationRequirements вместе с TELECOMMUTE', () => {
    const html = `
      <script type="application/ld+json">
      {
        "@context": "https://schema.org/",
        "@type": "JobPosting",
        "title": "Senior Full-Stack Developer",
        "description": "Remote work",
        "jobLocationType": "TELECOMMUTE",
        "applicantLocationRequirements": {
          "@type": "AdministrativeArea",
          "address": {
            "@type": "PostalAddress",
            "addressRegion": "Europe"
          }
        },
        "hiringOrganization": { "@type": "Organization", "name": "Acme" }
      }
      </script>
    `;
    const jp = jobPosting(html);
    assert.ok(jp);
    assert.equal(jp.remote, true);
    assert.equal(jp.location, 'Remote; Europe');
  });

  it('поддерживает массив стран в applicantLocationRequirements без дублей', () => {
    const html = `
      <script type="application/ld+json">
      {
        "@type": "JobPosting",
        "title": "Engineer",
        "description": "Desc",
        "jobLocationType": "TELECOMMUTE",
        "applicantLocationRequirements": [
          { "@type": "Country", "name": "USA" },
          { "@type": "Country", "name": "Canada" },
          { "@type": "Country", "name": "USA" }
        ]
      }
      </script>
    `;
    const jp = jobPosting(html);
    assert.ok(jp);
    assert.equal(jp.location, 'Remote; USA; Canada');
  });
});

describe('extractDjinniMeta', () => {
  it('вытаскивает страны кандидатов и только блок Required languages (без Required domains)', () => {
    const html = `
      <div>
        <h2 class="fs-4">Required domains</h2>
        <div class="detail-rows">
          <div class="detail-rows__line">
            <span class="detail-rows__name">Fintech</span>
            <span class="detail-rows__rule"></span>
            <span class="detail-rows__value">3 years</span>
          </div>
        </div>
      </div>
      <div>
        <h2 class="fs-4">Required languages</h2>
        <div class="detail-rows">
          <div class="detail-rows__line">
            <span class="detail-rows__name">English</span>
            <span class="detail-rows__rule"></span>
            <span class="detail-rows__value">B1 - Intermediate</span>
          </div>
          <div class="detail-rows__line">
            <span class="detail-rows__name">Ukrainian</span>
            <span class="detail-rows__rule"></span>
            <span class="detail-rows__value">Native</span>
          </div>
        </div>
      </div>
      <div>
        <h2 class="fs-4">About company</h2>
      </div>
      <li>
        <strong class="d-block"><span class="location-text">Countries of Europe or Ukraine</span></strong>
        <div class="font-size-extra-small">Countries where we consider candidates</div>
      </li>
    `;
    const meta = extractDjinniMeta(html);
    assert.equal(meta.countries, 'Countries of Europe or Ukraine');
    assert.deepEqual(meta.languages, ['English: B1 - Intermediate', 'Ukrainian: Native']);
  });
});
