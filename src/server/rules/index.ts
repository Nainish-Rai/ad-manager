import { and, eq, inArray } from 'drizzle-orm'

import { generateStructured } from '../ai'
import { TASK_MODELS } from '../ai/models'
import type { Authority, CheckInput, CheckRule, StructuredModel } from '../compliance'
import { db } from '../db/client'
import { AUTHORITIES, organizationRulePacks, policyFlags, rulePacks, rules } from '../db/schema'
import { SEED_RULE_PACKS, type SeedRulePack } from './seed'

/**
 * Rules and Rule Packs as a Check needs them. Rule Packs are global; an Organization's Admin picks which
 * authorities apply. The services that run a Check (#5) spread `getCheckRuleSet` into the CheckInput and
 * pass `checkModel` as the engine's model.
 */

export type CheckRuleSet = Pick<CheckInput, 'rules' | 'rulePacks' | 'policyFlags'>

type RulePackRow = typeof rulePacks.$inferSelect

/**
 * The active Rules for an Organization: the newest active version of each selected authority's Rule Pack,
 * with its Policy Flags. An Organization with no selection yet gets every authority, so a Check never runs
 * against zero Rules.
 */
export async function getCheckRuleSet(organizationId: string): Promise<CheckRuleSet> {
  await ensureSeedRulePacks()
  const packs = await getActiveRulePacks(await getSelectedAuthorities(organizationId))
  if (packs.length === 0) throw new Error('No active Rule Pack for the selected authorities')
  const packIds = packs.map((pack) => pack.id)
  const [ruleRows, flagRows] = await Promise.all([
    db.select().from(rules).where(inArray(rules.rulePackId, packIds)),
    db.select().from(policyFlags).where(inArray(policyFlags.rulePackId, packIds)),
  ])
  return {
    rules: packs.flatMap((pack) =>
      ruleRows.filter((row) => row.rulePackId === pack.id).map((row) => checkRuleFor(row, pack.authority)),
    ),
    rulePacks: packs.map((pack) => ({ id: pack.id, authority: pack.authority, version: pack.version })),
    policyFlags: Object.fromEntries(flagRows.map((flag) => [flag.key, flag.enabled])),
  }
}

/** The engine's model access, backed by the AI module, so the engine itself stays free of I/O. */
export const checkModel: StructuredModel = {
  generateStructured: (task, schema, input) => generateStructured(task, schema, input),
  modelIdFor: (task) => TASK_MODELS[task],
}

async function getSelectedAuthorities(organizationId: string): Promise<readonly Authority[]> {
  const selected = await db
    .select({ authority: organizationRulePacks.authority })
    .from(organizationRulePacks)
    .where(eq(organizationRulePacks.organizationId, organizationId))
  return selected.length > 0 ? selected.map((row) => row.authority) : AUTHORITIES
}

async function getActiveRulePacks(authorities: readonly Authority[]): Promise<RulePackRow[]> {
  const rows = await db
    .select()
    .from(rulePacks)
    .where(and(eq(rulePacks.active, true), inArray(rulePacks.authority, [...authorities])))
  return authorities.flatMap((authority) => {
    const newest = rows.filter((row) => row.authority === authority).sort((a, b) => b.version - a.version)[0]
    return newest ? [newest] : []
  })
}

function checkRuleFor(row: typeof rules.$inferSelect, authority: Authority): CheckRule {
  return {
    id: row.id,
    code: row.code,
    rulePackId: row.rulePackId,
    authority,
    title: row.title,
    layer: row.layer,
    severity: row.defaultSeverity,
    citation: { sourceText: row.sourceText, sourceUrl: row.sourceUrl, effectiveDate: row.effectiveDate },
    data: row.data,
  }
}

let seeding: Promise<void> | undefined

/** Insert the seed Rule Packs once per process; a pack that already exists for an authority is left alone. */
export function ensureSeedRulePacks(): Promise<void> {
  seeding ??= seedRulePacks().catch((error: unknown) => {
    seeding = undefined
    throw new Error('Could not seed the Rule Packs', { cause: error })
  })
  return seeding
}

async function seedRulePacks(): Promise<void> {
  const existing = await db.select({ authority: rulePacks.authority }).from(rulePacks)
  const seeded = new Set(existing.map((row) => row.authority))
  for (const pack of SEED_RULE_PACKS) {
    if (!seeded.has(pack.authority)) await insertSeedRulePack(pack)
  }
}

async function insertSeedRulePack(pack: SeedRulePack): Promise<void> {
  await db.transaction(async (tx) => {
    const [inserted] = await tx
      .insert(rulePacks)
      .values({ authority: pack.authority, name: pack.name, version: pack.version })
      .onConflictDoNothing()
      .returning({ id: rulePacks.id })
    if (!inserted) return
    await tx.insert(rules).values(
      pack.rules.map((rule) => ({
        rulePackId: inserted.id,
        code: rule.code,
        layer: pack.layer,
        title: rule.title,
        sourceText: rule.sourceText,
        sourceUrl: rule.sourceUrl,
        effectiveDate: rule.effectiveDate,
        defaultSeverity: rule.severity,
        data: rule.data,
      })),
    )
  })
}
