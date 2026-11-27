import type { Authority, RuleData } from '../compliance'
import type { TRACKING_PIXEL_RULE_CHECK } from '../compliance/checkers/destination'
import type { BEFORE_AFTER_RULE_CHECK } from '../compliance/checkers/image'
import type { PRODUCT_PROFILE_RULE_CHECK } from '../compliance/checkers/profile'
import type { Layer, Severity } from '../domain/verdict'

/**
 * The seed Rule Packs for US telehealth (#1, Rules). Version 1 of each authority's pack is inserted the first
 * time Rules are read; later versions come only from approved Rule changes (#18).
 *
 * Confidence on a lexicon pattern: at or above 0.6 the match is a Finding on its own; below it the match
 * shows as S4 until the LLM judge confirms it in context.
 */

export type SeedRule = {
  code: string
  title: string
  severity: Severity
  sourceText: string
  sourceUrl: string
  effectiveDate: string
  /** Which checker handles the Rule: the wording checkers, the Destination pixel checker, the image checker or a profile checker. */
  data:
    | RuleData
    | { check: typeof TRACKING_PIXEL_RULE_CHECK }
    | { check: typeof BEFORE_AFTER_RULE_CHECK }
    | { check: typeof PRODUCT_PROFILE_RULE_CHECK }
}

export type SeedRulePack = {
  authority: Authority
  name: string
  layer: Layer
  version: number
  rules: readonly SeedRule[]
}

const GLP1_BRANDS = '(?:ozempic|wegovy|mounjaro|zepbound|rybelsus|saxenda)'
const RX_TERMS =
  '(?:semaglutide|tirzepatide|liraglutide|ozempic|wegovy|mounjaro|zepbound|rybelsus|saxenda|sildenafil|tadalafil|viagra|cialis|finasteride|propecia|dutasteride|spironolactone|estradiol|progesterone)'
const CONDITIONS =
  '(?:weight|overweight|obes\\w*|fat|belly|diabet\\w*|erectile|ed\\b|impoten\\w*|hair ?loss|balding|bald|thinning hair|menopaus\\w*|perimenopaus\\w*|hot flashes|low libido|low t\\b|testosterone|depress\\w*|anxi\\w*|acne)'

const FDA_GLP1_CONCERNS =
  'https://www.fda.gov/drugs/drug-alerts-and-statements/fdas-concerns-unapproved-glp-1-drugs-used-weight-loss'
const FDA_COMPOUNDING_QA =
  'https://www.fda.gov/drugs/human-drug-compounding/compounding-and-fda-questions-and-answers'
const FTC_HEALTH_GUIDANCE =
  'https://www.ftc.gov/business-guidance/resources/health-products-compliance-guidance'
const FTC_GUT_CHECK =
  'https://www.ftc.gov/business-guidance/resources/gut-check-reference-guide-media-spotting-false-weight-loss-claims'
const FTC_HEALTH_BREACH_RULE = 'https://www.ecfr.gov/current/title-16/chapter-I/subchapter-C/part-318'
const FTC_ENDORSEMENT_GUIDES =
  'https://www.ecfr.gov/current/title-16/chapter-I/subchapter-B/part-255/section-255.2'
const META_PERSONAL_ATTRIBUTES =
  'https://transparency.meta.com/policies/ad-standards/objectionable-content/privacy-violations-personal-attributes/'
const META_HEALTH_WELLNESS =
  'https://transparency.meta.com/policies/ad-standards/restricted-goods-services/health-wellness/'
const META_DRUGS_PHARMACEUTICALS =
  'https://transparency.meta.com/policies/ad-standards/restricted-goods-services/drugs-pharmaceuticals/'
const GOOGLE_RESTRICTED_DRUG_TERMS = 'https://support.google.com/adspolicy/answer/15595717'
const GOOGLE_HEALTHCARE = 'https://support.google.com/adspolicy/answer/176031'

/** Platform policy pages carry no effective date; their Rules take the date we last verified the text. */
const POLICY_TEXT_VERIFIED_ON = '2026-11-28'

const fda: SeedRulePack = {
  authority: 'fda',
  name: 'FDA: drug advertising and compounded drugs',
  layer: 'regulatory',
  version: 1,
  rules: [
    {
      code: 'FDA-COMPOUNDED-SAMENESS',
      title: 'Compounded drug presented as the same as an FDA-approved drug',
      severity: 'S1',
      sourceText:
        'FD&C Act 502(a) and 502(bb): a compounded drug is misbranded if its advertising is false or misleading. FDA warning letters to telehealth firms (Sept 2025 onward) cite “same active ingredient as Ozempic and Wegovy” as false or misleading; compounded drugs are not FDA-approved and salt forms are different active ingredients.',
      sourceUrl: FDA_GLP1_CONCERNS,
      effectiveDate: '2025-09-09',
      data: {
        check: 'wording',
        lexicon: [
          {
            pattern: `\\bsame (?:active )?ingredients? (?:as|in|found in) (?:brand(?:-name)? )?${GLP1_BRANDS}`,
            confidence: 0.97,
          },
          {
            pattern: `\\bsame (?:medication|medicine|drug|formula|thing) as ${GLP1_BRANDS}`,
            confidence: 0.95,
          },
          { pattern: `\\bsame as ${GLP1_BRANDS}`, confidence: 0.95 },
          {
            pattern: `\\b(?:generic|compounded|cheaper|affordable) (?:version of )?${GLP1_BRANDS}`,
            confidence: 0.92,
          },
          { pattern: `\\b${GLP1_BRANDS}[- ](?:alternative|equivalent|dupe)s?\\b`, confidence: 0.9 },
          {
            pattern: '\\b(?:identical|equivalent|bioidentical) to (?:the )?(?:brand|name-brand|branded)',
            confidence: 0.9,
          },
          { pattern: `\\bsame (?:active )?ingredients?\\b`, confidence: 0.5 },
        ],
        judgeGuidance:
          'Any statement or implication that a compounded GLP-1 (semaglutide, tirzepatide) is the same as, a generic of, equivalent to, or interchangeable with Ozempic, Wegovy, Mounjaro or Zepbound, including “same active ingredient”, “generic Wegovy”, “just like Ozempic” or “clinically proven” results borrowed from the branded drug’s trials.',
      },
    },
    {
      code: 'FDA-APPROVAL-MISREPRESENTATION',
      title: 'Claim that a pharmacy or compounded drug is FDA-approved',
      severity: 'S1',
      sourceText:
        'FDA: compounded drugs are not FDA-approved; FDA does not review them for safety, effectiveness or quality before they reach patients. Describing a compounding pharmacy or outsourcing facility as “FDA-approved” or “FDA-licensed” is false and misleading.',
      sourceUrl: FDA_COMPOUNDING_QA,
      effectiveDate: '2025-09-09',
      data: {
        check: 'wording',
        lexicon: [
          {
            pattern:
              '\\bfda[- ](?:approved|licensed|certified) (?:pharmac(?:y|ies)|compounding|compounder|facilit(?:y|ies)|labs?|outsourcing)',
            confidence: 0.97,
          },
          {
            pattern:
              '\\b(?:compounded|compounding)\\b[^.!?\\n]{0,40}(?<!\\bnot |\\bnot been )\\bfda[- ]approved\\b',
            confidence: 0.92,
          },
          {
            // "not FDA-approved" is the required disclosure for compounded drugs, not a claim of approval.
            pattern: '(?<!\\bnot |\\bnot been )\\bfda[- ](?:approved|cleared|certified|registered)\\b',
            confidence: 0.5,
          },
        ],
        judgeGuidance:
          'Any claim or implication that a compounding pharmacy, outsourcing facility, lab or compounded product is FDA-approved, FDA-licensed or FDA-certified, or that a compounded product carries FDA approval. “FDA-registered facility” used to imply approval also counts.',
      },
    },
    {
      code: 'FDA-COMPOUNDED-NOT-APPROVED-DISCLOSURE',
      title: 'Compounded drug Ad without the "not FDA-approved" disclosure',
      severity: 'S1',
      sourceText:
        'FD&C Act 502(a) and 503A: compounded drugs are not FDA-approved, and advertising that omits this material fact is misleading. FDA warning letters to telehealth firms (Sept 2025 onward) cite compounded GLP-1 ads that do not disclose the product is not FDA-approved.',
      sourceUrl: FDA_COMPOUNDING_QA,
      effectiveDate: '2025-09-09',
      data: { check: 'product_profile' },
    },
  ],
}

const ftc: SeedRulePack = {
  authority: 'ftc',
  name: 'FTC: health claims and endorsements',
  layer: 'regulatory',
  version: 1,
  rules: [
    {
      code: 'FTC-CURE-GUARANTEE',
      title: 'Cure or guaranteed outcome claim',
      severity: 'S2',
      sourceText:
        'FTC Health Products Compliance Guidance (Dec 2022): every objective health claim, express or implied, needs competent and reliable scientific evidence before it runs; claims of cures or guaranteed results are rarely substantiable.',
      sourceUrl: FTC_HEALTH_GUIDANCE,
      effectiveDate: '2022-12-20',
      data: {
        check: 'wording',
        lexicon: [
          {
            pattern:
              "\\bguarantee(?:d|s)? (?:to )?(?:results?|weight ?loss|to lose|you(?:'ll| will) lose|hair regrowth|to regrow|success)",
            confidence: 0.95,
          },
          { pattern: '\\b(?:cures?|cured|curing)\\b', confidence: 0.85 },
          {
            pattern: '\\b(?:permanent(?:ly)?|forever) (?:weight ?loss|results?|fix|solution|cure)\\b',
            confidence: 0.85,
          },
          { pattern: '\\b100 ?% (?:effective|results?|success|guaranteed)', confidence: 0.9 },
          {
            pattern:
              '\\b(?:works for everyone|no matter what you eat|without (?:diet|exercise)(?: or (?:diet|exercise))?)\\b',
            confidence: 0.85,
          },
          { pattern: '\\b(?:guarantee|permanent|miracle)\\b', confidence: 0.5 },
        ],
        judgeGuidance:
          'Claims that a treatment cures a condition, guarantees weight loss, hair regrowth or sexual performance, gives permanent results, works for everyone, or works without diet or exercise. A money-back guarantee on price alone is not a health claim.',
      },
    },
    {
      code: 'FTC-WEIGHT-LOSS-QUANTIFIED',
      title: 'Specific weight-loss amount or timeframe promised',
      severity: 'S2',
      sourceText:
        'FTC “Gut Check” reference guide: specific weight-loss promises (amounts or timeframes) are red flags that need substantiation; FTC Act sections 5 and 12 prohibit unsubstantiated health claims.',
      sourceUrl: FTC_GUT_CHECK,
      effectiveDate: '2014-01-07',
      data: {
        check: 'wording',
        lexicon: [
          {
            pattern:
              '\\b(?:lose|drop|shed|melt|burn)(?: off)?(?: up to)? \\d+(?:\\.\\d+)?\\s?(?:\\+\\s?)?(?:lbs?|pounds?|kg|kilos?|%)',
            confidence: 0.85,
          },
          {
            pattern:
              '\\b\\d+(?:\\.\\d+)?\\s?(?:lbs?|pounds?|kg|%) (?:of (?:body ?)?(?:weight|fat) )?(?:in|within) \\d+ (?:days?|weeks?|months?)',
            confidence: 0.9,
          },
          { pattern: '\\b(?:lose|drop) (?:a )?(?:dress|pant|jean) sizes?\\b', confidence: 0.6 },
          { pattern: '\\b\\d+\\s?(?:lbs?|pounds?|%)\\b', confidence: 0.45 },
        ],
        judgeGuidance:
          'Promises of a specific amount of weight loss (pounds, kilograms, percent of body weight, sizes) or a specific timeframe, presented as what the reader will get. Accurately attributed clinical-trial averages for the approved drug with context are less severe; borrowing branded-drug trial results for a compounded product is not acceptable.',
      },
    },
    {
      code: 'FTC-SUPERIORITY',
      title: 'Unsubstantiated superiority or “only” claim',
      severity: 'S3',
      sourceText:
        'FTC Health Products Compliance Guidance: comparative and superiority claims (“best”, “#1”, “only”, “more effective than”) are objective claims that need head-to-head substantiation.',
      sourceUrl: FTC_HEALTH_GUIDANCE,
      effectiveDate: '2022-12-20',
      data: {
        check: 'wording',
        lexicon: [
          { pattern: '\\b(?:#\\s?1|number one|no\\.? ?1)\\b', confidence: 0.8 },
          {
            pattern:
              '\\b(?:the )?only (?:treatment|program|clinic|provider|medication|solution|way|telehealth)\\b',
            confidence: 0.8,
          },
          {
            pattern:
              '\\b(?:most effective|more effective than|works better than|outperforms|clinically superior)\\b',
            confidence: 0.85,
          },
          { pattern: '\\b(?:best|strongest|fastest|safest)\\b', confidence: 0.5 },
        ],
        judgeGuidance:
          'Claims that a treatment, provider or program is the best, #1, the only one, faster, safer or more effective than alternatives, without stated substantiation. Puffery about service (“friendly care team”) is not a superiority claim.',
      },
    },
    {
      code: 'FTC-TESTIMONIAL-TYPICAL-RESULTS',
      title: 'Testimonial without generally expected results disclosed',
      severity: 'S2',
      sourceText:
        '16 CFR 255.2(b): an endorsement that conveys a consumer’s experience is taken to represent what others can generally expect; unless that is substantiated, the ad must clearly disclose the generally expected results. “Results not typical” is not enough.',
      sourceUrl: FTC_ENDORSEMENT_GUIDES,
      effectiveDate: '2023-07-26',
      data: {
        check: 'wording',
        lexicon: [
          {
            pattern: '\\bI (?:lost|dropped|shed|went from|regrew|got (?:my )?\\w+ back)\\b',
            confidence: 0.75,
          },
          {
            pattern:
              '\\b(?:patients?|customers?|members?|clients?|users?) (?:have )?(?:lost|dropped|shed|saw|regrew)\\b',
            confidence: 0.7,
          },
          { pattern: '\\b(?:my|our) (?:results?|transformation|journey|story)\\b', confidence: 0.5 },
          { pattern: '\\bbefore (?:and|&) after\\b', confidence: 0.55 },
        ],
        unlessPresent: [
          '\\b(?:typical|average|generally expected) (?:patient |customer |member )?(?:results?|weight ?loss|lost)\\b',
          '\\bon average\\b',
        ],
        judgeGuidance:
          'A named or quoted consumer experience (“I lost 40 lbs”, “Sarah dropped 3 sizes”), or results attributed to customers, with no clear disclosure of what people can generally expect. “Results may vary” or “results not typical” alone does not cure it.',
      },
    },
    {
      code: 'FTC-HEALTH-DATA-TRACKING-PIXEL',
      title: 'Tracking pixel can share health data with an ad platform',
      severity: 'S3',
      sourceText:
        'FTC Health Breach Notification Rule, 16 CFR Part 318 (amended 2024): disclosing health information to ad platforms through tracking pixels without the consumer’s authorization is a breach of security; FTC Act section 5 also bars undisclosed health-data sharing.',
      sourceUrl: FTC_HEALTH_BREACH_RULE,
      effectiveDate: '2024-07-29',
      data: { check: 'tracking_pixel' },
    },
  ],
}

const meta: SeedRulePack = {
  authority: 'meta',
  name: 'Meta: personal attributes and health ads',
  layer: 'platform',
  version: 1,
  rules: [
    {
      code: 'META-PERSONAL-ATTRIBUTES',
      title: 'Asserts or implies the viewer’s health condition',
      severity: 'S2',
      sourceText:
        'Meta Advertising Standards, Privacy Violations and Personal Attributes: ads must not assert or imply personal attributes, including physical or mental health and medical conditions (for example “Are you…?” addressed to the viewer).',
      sourceUrl: META_PERSONAL_ATTRIBUTES,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: {
        check: 'wording',
        lexicon: [
          { pattern: `\\b(?:are|do|did|have) you\\b[^.?!\\n]{0,60}\\b${CONDITIONS}`, confidence: 0.85 },
          { pattern: `\\byour (?:${CONDITIONS})`, confidence: 0.75 },
          {
            pattern: `\\b(?:tired of|sick of|struggling with|suffering from|embarrassed by|ashamed of)\\b[^.?!\\n]{0,40}\\b${CONDITIONS}`,
            confidence: 0.8,
          },
          { pattern: `\\b(?:still|you(?:'re| are)) (?:${CONDITIONS})`, confidence: 0.5 },
        ],
        judgeGuidance:
          'Second-person wording that tells the viewer they have a health condition or body trait (weight, obesity, diabetes, erectile dysfunction, hair loss, menopause, depression), such as “Are you overweight?”, “Your ED”, “Struggling with your weight?”. Third-person or general statements (“Treatment for hair loss”) are allowed.',
      },
    },
    {
      code: 'META-WEIGHT-LOSS-CONTENT',
      title: 'Weight-loss ad with negative self-image or unqualified timeframe',
      severity: 'S3',
      sourceText:
        'Meta Advertising Standards, Health and Wellness: weight-loss ads must not use exaggerated claims or results promised within a set timeframe without disclaimers, and must not attack a person’s appearance or show pinched fat.',
      sourceUrl: META_HEALTH_WELLNESS,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: {
        check: 'wording',
        lexicon: [
          {
            pattern:
              '\\b(?:get rid of|lose|melt|blast) (?:that |your |the )?(?:belly fat|muffin top|love handles|fat rolls|flab|double chin)\\b',
            confidence: 0.8,
          },
          { pattern: '\\b(?:in|within) (?:just )?\\d+ (?:days?|weeks?)\\b', confidence: 0.5 },
          {
            pattern: '\\b(?:ugly|disgusting|gross|embarrassing) (?:fat|body|belly|weight)\\b',
            confidence: 0.85,
          },
        ],
        judgeGuidance:
          'Weight-loss wording that shames appearance (“muffin top”, “ugly belly fat”), promises results within a set timeframe without a disclaimer, or uses clickbait exaggeration.',
      },
    },
    {
      code: 'META-BEFORE-AFTER-IMAGERY',
      title: 'Before/after imagery in a health ad',
      severity: 'S2',
      sourceText:
        'Meta Advertising Standards, Health and Wellness: ads must not contain “before-and-after” images or images with unexpected or unlikely results.',
      sourceUrl: META_HEALTH_WELLNESS,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: { check: 'before_after_imagery' },
    },
    {
      code: 'META-PRESCRIPTION-CERTIFICATION',
      title: 'Prescription drug Ad without LegitScript certification on file',
      severity: 'S1',
      sourceText:
        'Meta Advertising Standards, Drugs and pharmaceuticals: ads promoting prescription drugs, online pharmacies or telehealth prescribing in the US need LegitScript certification and Meta\u2019s written permission; uncertified advertisers risk ad account restrictions.',
      sourceUrl: META_DRUGS_PHARMACEUTICALS,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: { check: 'product_profile' },
    },
  ],
}

const google: SeedRulePack = {
  authority: 'google',
  name: 'Google Ads: healthcare and restricted drug terms',
  layer: 'platform',
  version: 1,
  rules: [
    {
      code: 'GOOGLE-RESTRICTED-DRUG-TERMS',
      title: 'Prescription drug term without Google healthcare certification',
      severity: 'S2',
      sourceText:
        'Google Ads Restricted drug terms and Healthcare and medicines policy: prescription drug terms in ads, keywords and landing pages are restricted; in the US, online pharmacies and telemedicine providers need Google certification (with LegitScript or NABP accreditation) to promote prescription drugs.',
      sourceUrl: GOOGLE_RESTRICTED_DRUG_TERMS,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: {
        check: 'wording',
        lexicon: [{ pattern: `\\b${RX_TERMS}\\b`, confidence: 0.9 }],
        unlessCertified: true,
        judgeGuidance:
          'Any prescription drug name, brand or generic (semaglutide, tirzepatide, Ozempic, Wegovy, sildenafil, tadalafil, finasteride and others), including misspellings, in ad text when the advertiser is not certified.',
      },
    },
    {
      code: 'GOOGLE-UNAPPROVED-HEALTH-CLAIMS',
      title: 'Misleading or unapproved health claim',
      severity: 'S3',
      sourceText:
        'Google Ads Healthcare and medicines policy: ads must not make misleading health claims, including claims that a product is as effective as a prescription drug or implies FDA approval it does not have.',
      sourceUrl: GOOGLE_HEALTHCARE,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: {
        check: 'wording',
        lexicon: [
          { pattern: `\\b(?:as effective as|works like|just like) ${GLP1_BRANDS}`, confidence: 0.85 },
        ],
        judgeGuidance:
          'Claims that a product works like or as well as a prescription drug, implied FDA approval, or miracle results.',
      },
    },
    {
      code: 'GOOGLE-PRESCRIPTION-CERTIFICATION',
      title: 'Prescription drug Ad without Google healthcare certification on file',
      severity: 'S1',
      sourceText:
        'Google Ads Healthcare and medicines policy: in the US, online pharmacies and telemedicine providers must hold Google certification (with LegitScript or NABP accreditation) to promote prescription drugs.',
      sourceUrl: GOOGLE_HEALTHCARE,
      effectiveDate: POLICY_TEXT_VERIFIED_ON,
      data: { check: 'product_profile' },
    },
  ],
}

export const SEED_RULE_PACKS: readonly SeedRulePack[] = [fda, ftc, meta, google]
