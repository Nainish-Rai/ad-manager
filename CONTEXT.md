# Ad Manager

A workspace where healthcare marketers create ads and compliance reviewers sign off on them, with AI checking every ad against current US regulatory and platform rules.

## Language

### People and workspace

**Organization**:
The customer company using the product. One per account for now.
_Avoid_: Tenant, account, company

**Brand**:
A product or line inside an Organization with its own Approved Claims and safety information.
_Avoid_: Product, client

**Marketer**:
A person who writes Briefs and Ads.
_Avoid_: Creator, copywriter, user

**Reviewer**:
A person who decides on Ads. Never the author of the Ad version they decide on.
_Avoid_: Approver, compliance officer, MLR reviewer

**Admin**:
A person who manages the Organization, Brands, members and Rule Pack selection.

### Making ads

**Product Profile**:
The facts about a Brand that Rules depend on: prescription or not, compounded or not, compounding pharmacy, active ingredient, related brand-name drug, certification status, required disclosures and safety information.
_Avoid_: Brand settings, metadata

**Brief**:
A Marketer's request for ads: Brand, audience, angle and channel.
_Avoid_: Prompt, request, campaign

**Ad**:
The unit that is checked and reviewed: copy plus creative for one channel. It changes through versions.
_Avoid_: Creative, asset, post

**Ad Version**:
An immutable snapshot of an Ad. Any edit creates a new Ad Version.

**Variant**:
One Ad among the siblings generated from the same Brief.

**Destination**:
The landing page an Ad links to. A Check covers it along with the Ad's copy and creative.
_Avoid_: Landing page URL, link

**Claim**:
A statement in an Ad that requires substantiation.

**Approved Claim**:
A Claim in a Brand's library, with the evidence that supports it.
_Avoid_: Approved copy, safe phrase

### Rules and checking

**Rule**:
One regulatory or platform requirement, with its source and effective date.
_Avoid_: Policy, guideline

**Rule Pack**:
A versioned bundle of Rules from one authority (FDA, FTC, Meta, Google).

**Layer**:
Which kind of authority a Rule comes from: Regulatory (FDA, FTC) or Platform (Meta, Google).

**Policy Flag**:
A switch on a Rule Pack that reflects a pending or final rule change, such as whether adequate provision is allowed. Changed only by our team.

**Precedent**:
A published enforcement action (warning letter, untitled letter, FTC action) that cited wording a Rule targets.
_Avoid_: Example, case

**Check**:
One run of the Rules against one Ad Version and its Destination. It produces Findings and a Verdict per Layer.
_Avoid_: Scan, audit, review

**Quick Check**:
An advisory Check while a Marketer edits. Never counts as the Verdict.

**Finding**:
One Rule that a specific span of an Ad Version or its Destination breaks, with Severity, confidence and citation.
_Avoid_: Issue, flag, violation

**Severity**:
S1 Blocker, S2 High, S3 Medium, S4 Info. Low-confidence Findings show as S4.

**Dismissal**:
A Reviewer marking a Finding as wrong, with a reason. Removes it from the Verdict and feeds the eval set.
_Avoid_: Override, waiver

**Justification**:
A Marketer's written reason why a Finding doesn't apply, attached when submitting a Non-compliant Ad.

**Verdict**:
The outcome of a Check for one Layer: Compliant (pending review), Non-compliant or Blocked. The Ad's overall Verdict is the worse of the two Layers.
_Avoid_: Score, status

**Rewrite**:
A suggested replacement for the span behind a Finding, already re-checked to add no new Findings. Applying it creates a new Ad Version.

**Review**:
A Reviewer's decision on exactly one Ad Version.
_Avoid_: Approval, sign-off, MLR (accepted as alias in the UI for pharma teams)

**Regulatory Update**:
A new FDA, FTC or platform publication that can add or change Rules.
_Avoid_: Circular, alert, notification

## Relationships

- An **Organization** has one or more **Brands**
- A **Brief** produces one or more **Variants**, each an **Ad**
- An **Ad** has one or more **Ad Versions**
- A **Check** runs one **Ad Version** against the active **Rule Packs** and yields **Findings** and one **Verdict**
- A **Review** belongs to exactly one **Ad Version**; editing the Ad needs a new Review
- A **Regulatory Update** can change **Rules** or **Policy Flags**, which can trigger new **Checks** on already-approved Ads
- A **Rule** has zero or more **Precedents**
- Any S1 **Finding** makes the **Verdict** Blocked; any S2 or S3 makes it Non-compliant
- A Blocked **Ad** can't be submitted; an S1 Finding can be Dismissed as wrong but never accepted as a risk

## Example dialogue

> **Marketer:** "The Check says Compliant, so can I export it?"
> **Reviewer:** "Not yet. Compliant only means no Findings against today's Rule Packs. It's pending my Review of this Ad Version."

## Flagged ambiguities

- "Compliant" in the UI always reads "Compliant — review pending" until a Review approves that Ad Version.
