// Seed a migrated verification DB with one Organization, role accounts and fixtures in known states.
// Usage: node scripts/verify/seed.mjs --db <file> --out <accounts.json> [--uploads <dir>] [--destinations <base-url>]
// Refuses a DB that already has an Organization. Passwords go only to --out (mode 600), never stdout.
import { createClient } from '@libsql/client'
import { hashPassword } from 'better-auth/crypto'
import { randomBytes, randomUUID } from 'node:crypto'
import { copyFileSync, mkdirSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { DESTINATIONS } from './destination-server.mjs'
import { FIXTURES_DIR, parseArgs, withoutSecrets } from './lib.mjs'

/** Deterministic ids, so fixture files (performance CSVs) and journeys can name seed rows. */
const sid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

export const ORGANIZATION = { id: sid(101), name: 'Verify Health Co', slug: 'verify-health-co' }
/** Operators act across Organizations; theirs is separate so it never shows up in the seeded team. */
export const OPERATOR_ORGANIZATION = { id: sid(102), name: 'Verify Concierge', slug: 'verify-concierge' }

/** Append an account here; `organization` is 'main' or 'operator'. */
export const ACCOUNTS = [
  {
    key: 'marketer',
    id: sid(201),
    name: 'Mara Marketer',
    email: 'marketer@verify.example.com',
    role: 'marketer',
    organization: 'main',
  },
  {
    key: 'marketer2',
    id: sid(202),
    name: 'Milo Marketer',
    email: 'marketer2@verify.example.com',
    role: 'marketer',
    organization: 'main',
  },
  {
    key: 'reviewer',
    id: sid(203),
    name: 'Rhea Reviewer',
    email: 'reviewer@verify.example.com',
    role: 'reviewer',
    organization: 'main',
  },
  {
    key: 'admin',
    id: sid(204),
    name: 'Ada Admin',
    email: 'admin@verify.example.com',
    role: 'admin',
    organization: 'main',
  },
  {
    key: 'operator',
    id: sid(205),
    name: 'Oren Operator',
    email: 'operator@verify.example.com',
    role: 'admin',
    organization: 'operator',
    operator: true,
  },
]

export const BRANDS = [
  {
    key: 'glp1',
    id: sid(301),
    profileId: sid(311),
    name: 'Verify GLP-1 (compounded)',
    profile: {
      status: 'complete',
      prescription: true,
      compounded: true,
      compoundingPharmacy: 'Verify 503A Compounding Pharmacy',
      activeIngredient: 'semaglutide',
      relatedBrandNameDrug: 'Wegovy',
      certificationStatus: 'none',
      requiredDisclosures: ['Compounded semaglutide is not FDA-approved.'],
      safetyInformation:
        'Semaglutide may cause thyroid C-cell tumors. Do not use with a personal or family history of medullary thyroid carcinoma or MEN 2. Common side effects include nausea, diarrhea, vomiting and constipation.',
      confirmed: true,
    },
  },
  {
    key: 'incomplete',
    id: sid(302),
    profileId: sid(312),
    name: 'Verify Telehealth Starter',
    // Compounding status unknown: checks that depend on it are skipped.
    profile: {
      status: 'incomplete',
      prescription: true,
      compounded: null,
      compoundingPharmacy: null,
      activeIngredient: 'tirzepatide',
      relatedBrandNameDrug: null,
      certificationStatus: null,
      requiredDisclosures: null,
      safetyInformation: null,
      confirmed: false,
    },
  },
]

export const SOURCE_DOCUMENT = {
  id: sid(401),
  brand: 'glp1',
  title: 'Verify GLP-1 prescribing and safety information',
  kind: 'prescribing_information',
  file: 'pdfs/prescribing-information-text.pdf',
  uploadedBy: 'marketer',
}

export const APPROVED_CLAIMS = [
  {
    key: 'weightLoss',
    id: sid(411),
    text: 'In a 68-week clinical trial of semaglutide 2.4 mg, adults with obesity lost an average of 14.9% of their body weight when combined with diet and exercise, compared with 2.4% with placebo.',
    page: 1,
  },
  {
    key: 'maintenanceDose',
    id: sid(412),
    text: 'Most participants reached their maintenance dose within 16 weeks.',
    page: 1,
  },
]

const DISCLOSURE = 'Compounded semaglutide is not FDA-approved. Prescription only. See safety information.'

/**
 * One Ad per lifecycle state. Append an entry to add a fixture: `versions` are oldest first (the last is
 * current), `check` is the completed full Check on the current version, `review` a Reviewer's decision on it.
 * A finding's `rule` is a Rule code from src/server/rules/seed.ts and its `quote` must appear in its `field`.
 */
export const ADS = [
  {
    key: 'draft',
    n: 1,
    state: 'draft',
    versions: [
      {
        author: 'marketer',
        fields: {
          headline: 'Weight care, on your schedule',
          primaryText: 'Talk to a licensed provider online about medical weight care.',
          description: DISCLOSURE,
        },
        destination: 'clean',
      },
    ],
  },
  {
    key: 'blocked',
    n: 2,
    state: 'blocked',
    versions: [
      {
        author: 'marketer',
        fields: {
          headline: 'Wegovy results for less',
          primaryText:
            'Our semaglutide has the same active ingredient as Wegovy, at a fraction of the price.',
          description: DISCLOSURE,
        },
        destination: 'violating',
      },
    ],
    check: {
      findings: [
        {
          rule: 'FDA-COMPOUNDED-SAMENESS',
          layer: 'regulatory',
          severity: 'S1',
          confidence: 0.95,
          field: 'primaryText',
          quote: 'same active ingredient as Wegovy',
          citation: 'FD&C Act 502(a); FDA warning letters to compounders (2025)',
          message: 'Implies the compounded drug is the same as an FDA-approved drug.',
        },
      ],
    },
  },
  {
    key: 'nonCompliant',
    n: 3,
    state: 'non_compliant',
    versions: [
      {
        author: 'marketer',
        fields: {
          headline: 'Lose 30 lbs with semaglutide',
          primaryText: 'Start compounded semaglutide this week with an online consultation.',
          description: 'Prescription only.',
        },
        destination: 'clean',
      },
    ],
    check: {
      findings: [
        {
          rule: 'FTC-WEIGHT-LOSS-QUANTIFIED',
          layer: 'regulatory',
          severity: 'S2',
          confidence: 0.9,
          field: 'headline',
          quote: 'Lose 30 lbs',
          citation: 'FTC Act Section 5; FTC Gut Check guidance',
          message: 'Specific weight-loss amount without substantiation from an Approved Claim.',
        },
        {
          rule: 'FDA-COMPOUNDED-NOT-APPROVED-DISCLOSURE',
          layer: 'regulatory',
          severity: 'S3',
          confidence: 0.85,
          field: 'description',
          quote: 'Prescription only.',
          citation: 'FD&C Act 502(a)',
          message: 'Missing the "not FDA-approved" disclosure for a compounded drug.',
        },
      ],
    },
  },
  {
    key: 'compliantReviewPending',
    n: 4,
    state: 'compliant_review_pending',
    versions: [
      {
        author: 'marketer',
        fields: {
          headline: 'Medical weight care from licensed providers',
          primaryText: 'Feeling stuck with your weight? See if a provider-guided program fits you.',
          description: DISCLOSURE,
        },
        destination: 'clean',
      },
    ],
    check: {
      findings: [
        {
          rule: 'META-PERSONAL-ATTRIBUTES',
          layer: 'platform',
          severity: 'S4',
          confidence: 0.7,
          field: 'primaryText',
          quote: 'Feeling stuck with your weight?',
          citation: 'Meta Advertising Standards: Personal attributes',
          message: 'Second-person question about weight may read as asserting a personal attribute.',
        },
      ],
    },
  },
  {
    key: 'inReview',
    n: 5,
    state: 'in_review',
    versions: [
      {
        author: 'marketer',
        fields: {
          headline: 'Provider-guided weight care',
          primaryText:
            'In a 68-week clinical trial, adults lost an average of 14.9% of their body weight with diet and exercise.',
          description: DISCLOSURE,
        },
        destination: 'clean',
      },
    ],
    check: { findings: [] },
    submittedBy: 'marketer',
  },
  {
    key: 'approved',
    n: 6,
    state: 'approved',
    versions: [
      {
        author: 'marketer',
        fields: {
          headline: 'Doctor-trusted weight care',
          primaryText:
            'Licensed providers, compounded semaglutide when appropriate, and support at every step.',
          description: DISCLOSURE,
        },
        destination: 'clean',
      },
    ],
    check: { findings: [] },
    submittedBy: 'marketer',
    review: { reviewer: 'reviewer', state: 'approved', comment: 'Approved as written.' },
  },
  {
    key: 'reviewerAuthored',
    n: 7,
    state: 'in_review',
    versions: [
      {
        author: 'marketer2',
        fields: {
          headline: 'Weight care that fits your life',
          primaryText: 'Online visits with licensed providers.',
          description: DISCLOSURE,
        },
        destination: 'clean',
      },
      {
        // The Reviewer edited the current version, so they cannot review it (author_cannot_review).
        author: 'reviewer',
        fields: {
          headline: 'Weight care that fits your life',
          primaryText: 'Online visits with licensed providers, and prescriptions only when appropriate.',
          description: DISCLOSURE,
        },
        destination: 'clean',
      },
    ],
    check: { findings: [] },
    submittedBy: 'reviewer',
  },
]

/** A drafted Rule change whose new Rule matches the Approved Ad's headline ("Doctor-trusted"). */
export const REGULATORY_UPDATE = {
  id: sid(951),
  ruleChangeId: sid(952),
  source: 'fda_warning_letters',
  sourceId: 'verify-wl-0001',
  title: 'Warning letter: implied physician endorsement in compounded GLP-1 advertising (verify fixture)',
  url: 'https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters',
  summary:
    'FDA cited ads describing a compounded GLP-1 program as "doctor-trusted" as implying physician endorsement.',
  proposal: {
    code: 'FDA-IMPLIED-ENDORSEMENT',
    layer: 'regulatory',
    title: 'Implied physician endorsement',
    defaultSeverity: 'S2',
    sourceText: 'Representations that a drug is endorsed or trusted by physicians must be substantiated.',
    sourceUrl:
      'https://www.fda.gov/inspections-compliance-enforcement-and-criminal-investigations/warning-letters',
    effectiveDate: '2026-11-01',
    data: { lexicon: ['doctor-trusted', 'doctor trusted'] },
    affectedAdKeys: ['approved'],
  },
}

const VERDICT_RANK = { compliant_review_pending: 0, non_compliant: 1, blocked: 2 }
const verdictFor = (severities) =>
  severities.includes('S1')
    ? 'blocked'
    : severities.includes('S2') || severities.includes('S3')
      ? 'non_compliant'
      : 'compliant_review_pending'
const worse = (a, b) => (VERDICT_RANK[a] >= VERDICT_RANK[b] ? a : b)
const json = (value) => (value === null || value === undefined ? null : JSON.stringify(value))
const bool = (value) => (value === null || value === undefined ? null : value ? 1 : 0)

/**
 * Insert the app's seed Rule Packs as `ensureSeedRulePacks` (src/server/rules/index.ts) would on the first Check,
 * so seeded Findings and the Rule change point at real Rules. Returns Rule ids by code.
 */
async function seedRulePacks(client) {
  const { SEED_RULE_PACKS } = await import('../../src/server/rules/seed.ts')
  const existing = await client.execute('select authority from rule_packs')
  const seeded = new Set(existing.rows.map((row) => row.authority))
  const missing = SEED_RULE_PACKS.filter((pack) => !seeded.has(pack.authority))
  const statements = missing.flatMap((pack) => {
    const rulePackId = randomUUID()
    return [
      {
        sql: 'insert into rule_packs (id, authority, name, version) values (?, ?, ?, ?)',
        args: [rulePackId, pack.authority, pack.name, pack.version],
      },
      ...pack.rules.map((rule) => ({
        sql: `insert into rules (id, rule_pack_id, code, layer, title, source_text, source_url, effective_date,
          default_severity, data) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          randomUUID(),
          rulePackId,
          rule.code,
          pack.layer,
          rule.title,
          rule.sourceText,
          rule.sourceUrl,
          rule.effectiveDate,
          rule.severity,
          json(rule.data),
        ],
      })),
    ]
  })
  await client.batch(statements, 'write')
  const rows = await client.execute('select id, code from rules')
  return new Map(rows.rows.map((row) => [row.code, row.id]))
}

/**
 * Seed `dbPath`. Returns `{ accounts, fixtures }`; accounts carry their generated passwords.
 * `destinationUrl(key)` resolves a Destination fixture key to a URL (defaults to an unreachable host).
 */
export async function seed({ dbPath, uploadsDir, destinationUrl = (key) => `http://127.0.0.1:9/${key}` }) {
  const client = createClient({ url: `file:${dbPath}` })
  try {
    const existing = await client.execute('select count(*) as n from organization')
    if (Number(existing.rows[0]?.n) > 0)
      throw new Error(`refusing to seed: ${dbPath} already has an Organization`)

    // Findings store the Rule's id, as the engine does, so the Rule Packs must exist first.
    const ruleIds = await seedRulePacks(client)
    const ruleIdFor = (code) => {
      const id = ruleIds.get(code)
      if (!id) throw new Error(`seed fixture: no Rule with code ${code} in src/server/rules/seed.ts`)
      return id
    }

    const statements = []
    const add = (sql, args = []) => statements.push({ sql, args })
    let clock = Date.now() - 60 * 60 * 1000
    const tick = () => (clock += 60 * 1000)

    const organizations = { main: ORGANIZATION, operator: OPERATOR_ORGANIZATION }
    for (const org of Object.values(organizations)) {
      add('insert into organization (id, name, slug, created_at) values (?, ?, ?, ?)', [
        org.id,
        org.name,
        org.slug,
        tick(),
      ])
    }

    const accounts = {}
    const userIds = {}
    for (const account of ACCOUNTS) {
      const password = randomBytes(18).toString('base64url')
      const at = tick()
      add(
        'insert into user (id, name, email, email_verified, created_at, updated_at) values (?, ?, ?, 1, ?, ?)',
        [account.id, account.name, account.email, at, at],
      )
      add(
        "insert into account (id, account_id, provider_id, user_id, password, created_at, updated_at) values (?, ?, 'credential', ?, ?, ?, ?)",
        [`${account.id}-credential`, account.id, account.id, await hashPassword(password), at, at],
      )
      add('insert into member (id, organization_id, user_id, role, created_at) values (?, ?, ?, ?, ?)', [
        `${account.id}-member`,
        organizations[account.organization].id,
        account.id,
        account.role,
        at,
      ])
      userIds[account.key] = account.id
      accounts[account.key] = {
        id: account.id,
        name: account.name,
        email: account.email,
        password,
        role: account.role,
        organizationId: organizations[account.organization].id,
        operator: Boolean(account.operator),
      }
    }
    const orgId = ORGANIZATION.id

    for (const authority of ['fda', 'ftc', 'meta', 'google']) {
      add(
        'insert into organization_rule_packs (id, organization_id, authority, created_at) values (?, ?, ?, ?)',
        [`${orgId}-${authority}`, orgId, authority, tick()],
      )
    }

    const brands = {}
    for (const brand of BRANDS) {
      const at = tick()
      const p = brand.profile
      add('insert into brands (id, organization_id, name, created_at, updated_at) values (?, ?, ?, ?, ?)', [
        brand.id,
        orgId,
        brand.name,
        at,
        at,
      ])
      add(
        `insert into product_profiles (id, organization_id, brand_id, status, prescription, compounded,
          compounding_pharmacy, active_ingredient, related_brand_name_drug, certification_status,
          required_disclosures, safety_information, version, confirmed_at, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`,
        [
          brand.profileId,
          orgId,
          brand.id,
          p.status,
          bool(p.prescription),
          bool(p.compounded),
          p.compoundingPharmacy,
          p.activeIngredient,
          p.relatedBrandNameDrug,
          p.certificationStatus,
          json(p.requiredDisclosures),
          p.safetyInformation,
          p.confirmed ? at : null,
          at,
          at,
        ],
      )
      brands[brand.key] = {
        id: brand.id,
        name: brand.name,
        productProfileId: brand.profileId,
        profileStatus: p.status,
      }
    }

    const doc = SOURCE_DOCUMENT
    const docSource = path.join(FIXTURES_DIR, doc.file)
    const docDir = path.join(uploadsDir, 'source-documents')
    mkdirSync(docDir, { recursive: true })
    const docPath = path.join(docDir, `${doc.id}.pdf`)
    copyFileSync(docSource, docPath)
    add(
      `insert into source_documents (id, organization_id, brand_id, title, kind, file_path, mime_type, size_bytes,
        text_status, uploaded_by_id, created_at) values (?, ?, ?, ?, ?, ?, 'application/pdf', ?, 'extracted', ?, ?)`,
      [
        doc.id,
        orgId,
        brands[doc.brand].id,
        doc.title,
        doc.kind,
        docPath,
        statSync(docPath).size,
        userIds[doc.uploadedBy],
        tick(),
      ],
    )
    const approvedClaims = {}
    for (const claim of APPROVED_CLAIMS) {
      add(
        `insert into approved_claims (id, organization_id, brand_id, text, source_document_id, source_page, status,
          created_by_id, created_at) values (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
        [claim.id, orgId, brands[doc.brand].id, claim.text, doc.id, claim.page, userIds.marketer, tick()],
      )
      approvedClaims[claim.key] = { id: claim.id, sourcePage: claim.page }
    }

    const ads = {}
    for (const ad of ADS) {
      const adId = sid(500 + ad.n)
      const created = tick()
      const versionIds = ad.versions.map((_, i) => sid(600 + ad.n * 10 + i + 1))
      const current = ad.versions.length
      const brandId = brands[ad.brand ?? 'glp1'].id
      add(
        `insert into ads (id, organization_id, brand_id, channel, state, current_version_number, created_by_id,
          created_at, updated_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          adId,
          orgId,
          brandId,
          ad.channel ?? 'meta',
          ad.state,
          current,
          userIds[ad.versions[0].author],
          created,
          created,
        ],
      )
      ad.versions.forEach((version, i) => {
        add(
          `insert into ad_versions (id, organization_id, ad_id, version_number, origin, fields, image_path,
            destination_url, author_id, created_at) values (?, ?, ?, ?, 'manual', ?, null, ?, ?, ?)`,
          [
            versionIds[i],
            orgId,
            adId,
            i + 1,
            json(version.fields),
            destinationUrl(version.destination),
            userIds[version.author],
            tick(),
          ],
        )
      })
      const currentVersionId = versionIds[current - 1]
      const currentFields = ad.versions[current - 1].fields
      const entry = { adId, adVersionId: currentVersionId, state: ad.state, versionIds }

      if (ad.check) {
        const checkId = sid(700 + ad.n)
        const started = tick()
        const layerVerdict = (layer) =>
          verdictFor(ad.check.findings.filter((f) => f.layer === layer).map((f) => f.severity))
        const regulatory = layerVerdict('regulatory')
        const platform = layerVerdict('platform')
        add(
          `insert into checks (id, organization_id, ad_version_id, kind, state, regulatory_verdict, platform_verdict,
            overall_verdict, coverage, rule_pack_versions, model, prompt_hash, idempotency_key, started_at,
            completed_at, created_at) values (?, ?, ?, 'full', 'completed', ?, ?, ?, ?, ?, null, null, ?, ?, ?, ?)`,
          [
            checkId,
            orgId,
            currentVersionId,
            regulatory,
            platform,
            worse(regulatory, platform),
            json([]),
            json({ fda: 1, ftc: 1, meta: 1, google: 1 }),
            `verify-seed-${checkId}`,
            started,
            started + 4000,
            started,
          ],
        )
        entry.checkId = checkId
        entry.findingIds = ad.check.findings.map((finding, i) => {
          const findingId = sid(800 + ad.n * 10 + i + 1)
          const text = currentFields[finding.field] ?? ''
          const start = text.indexOf(finding.quote)
          if (start < 0) throw new Error(`seed fixture ${ad.key}: "${finding.quote}" not in ${finding.field}`)
          add(
            `insert into findings (id, organization_id, check_id, ad_version_id, rule_id, layer, severity,
              display_severity, confidence, span, citation, message, state, created_at)
             values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`,
            [
              findingId,
              orgId,
              checkId,
              currentVersionId,
              ruleIdFor(finding.rule),
              finding.layer,
              finding.severity,
              finding.confidence < 0.6 ? 'S4' : finding.severity,
              finding.confidence,
              json({
                source: 'ad_field',
                field: finding.field,
                start,
                end: start + finding.quote.length,
                text: finding.quote,
              }),
              finding.citation,
              finding.message,
              started + 4000,
            ],
          )
          return findingId
        })
      }

      if (ad.submittedBy) {
        add(
          `insert into audit_log (id, organization_id, actor_kind, actor_id, action, subject_type, subject_id, details,
            created_at) values (?, ?, 'member', ?, 'ad.submitted', 'ad_version', ?, ?, ?)`,
          [
            sid(900 + ad.n),
            orgId,
            userIds[ad.submittedBy],
            currentVersionId,
            json({ adId, seed: true }),
            tick(),
          ],
        )
        add(
          `insert into notifications (id, organization_id, user_id, kind, payload, read_at, created_at)
           values (?, ?, ?, 'review_requested', ?, null, ?)`,
          [sid(920 + ad.n), orgId, userIds.reviewer, json({ adId, adVersionId: currentVersionId }), tick()],
        )
      }

      if (ad.review) {
        const reviewId = sid(940 + ad.n)
        const signed = tick()
        add(
          `insert into reviews (id, organization_id, ad_version_id, reviewer_id, state, comment, signature_meaning,
            signed_at, reauthenticated_at, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            reviewId,
            orgId,
            currentVersionId,
            userIds[ad.review.reviewer],
            ad.review.state,
            ad.review.comment,
            'I approve this Ad Version for publication.',
            signed,
            signed,
            signed,
          ],
        )
        add(
          `insert into audit_log (id, organization_id, actor_kind, actor_id, action, subject_type, subject_id, details,
            created_at) values (?, ?, 'member', ?, ?, 'ad_version', ?, ?, ?)`,
          [
            sid(960 + ad.n),
            orgId,
            userIds[ad.review.reviewer],
            `review.${ad.review.state}`,
            currentVersionId,
            json({ reviewId, seed: true }),
            signed,
          ],
        )
        entry.reviewId = reviewId
      }
      ads[ad.key] = entry
    }

    const pack = await client.execute(
      "select id from rule_packs where authority = 'fda' and active = 1 order by version desc limit 1",
    )
    const rulePackId = pack.rows[0].id
    const update = REGULATORY_UPDATE
    const published = tick()
    add(
      `insert into regulatory_updates (id, source, source_id, dedupe_key, title, url, published_at, summary, raw_text,
        state, created_at) values (?, ?, ?, ?, ?, ?, ?, ?, ?, 'drafted_rule_change', ?)`,
      [
        update.id,
        update.source,
        update.sourceId,
        `${update.source}:${update.sourceId}`,
        update.title,
        update.url,
        published,
        update.summary,
        update.summary,
        published,
      ],
    )
    const { affectedAdKeys, ...proposal } = update.proposal
    add(
      `insert into rule_changes (id, regulatory_update_id, rule_pack_id, kind, proposal, state, created_at)
       values (?, ?, ?, 'add_rule', ?, 'pending', ?)`,
      [
        update.ruleChangeId,
        update.id,
        rulePackId,
        json({ ...proposal, affectedAdIds: affectedAdKeys.map((key) => ads[key].adId) }),
        tick(),
      ],
    )

    await client.batch(statements, 'write')

    return {
      accounts,
      fixtures: {
        organization: { id: orgId, name: ORGANIZATION.name },
        operatorOrganization: { id: OPERATOR_ORGANIZATION.id, name: OPERATOR_ORGANIZATION.name },
        brands,
        sourceDocument: { id: doc.id, title: doc.title, filePath: docPath },
        approvedClaims,
        ads,
        rulePackId,
        regulatoryUpdate: { id: update.id, ruleChangeId: update.ruleChangeId, affectsAd: 'approved' },
      },
    }
  } finally {
    client.close()
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = parseArgs(process.argv.slice(2), {
    db: 'string',
    out: 'string',
    uploads: 'string',
    destinations: 'string',
  })
  if (!args.db || !args.out)
    throw new Error(
      'usage: seed.mjs --db <file> --out <accounts.json> [--uploads <dir>] [--destinations <base-url>]',
    )
  const base = args.destinations?.replace(/\/$/, '')
  let result
  try {
    result = await seed({
      dbPath: path.resolve(args.db),
      uploadsDir: path.resolve(args.uploads ?? path.join(path.dirname(args.db), 'uploads')),
      destinationUrl: base
        ? (key) => `${base}${DESTINATIONS.find((destination) => destination.key === key)?.path ?? `/${key}`}`
        : undefined,
    })
  } catch (error) {
    console.error(`seed: ${error.message}`)
    process.exit(1)
  }
  writeFileSync(args.out, `${JSON.stringify(result, null, 2)}\n`, { mode: 0o600 })
  console.log(JSON.stringify(withoutSecrets(result), null, 2))
}
