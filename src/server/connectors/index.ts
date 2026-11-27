import { err, ok, type Result } from '../domain/result'
import { createExportBundle, type ApprovedAdVersion } from '../export'

/**
 * The seam for ad platforms (#2: Export / connectors). A connector links an Organization's ad accounts,
 * publishes an Approved Ad Version and reads its performance back. Only the export connector exists for
 * now: it "publishes" by producing a file the media buyer uploads, and every live-platform method says
 * `not_supported`, so a Meta or Google API connector can be added without touching callers.
 */

export type ConnectorReason = 'not_supported'

export type PlatformAccount = { id: string; name: string }

/** Where a published Ad Version went: a file to hand over, or a live ad on the platform. */
export type PublishReceipt = { kind: 'file'; storedPath: string } | { kind: 'live'; platformAdId: string }

export type PerformanceSnapshot = {
  impressions: number
  clicks: number
  spendCents: number
  from: Date
  to: Date
}

export interface AdPlatformConnector {
  readonly id: 'export'
  connect(organizationId: string): Promise<Result<{ accounts: readonly PlatformAccount[] }, ConnectorReason>>
  listAccounts(organizationId: string): Promise<Result<readonly PlatformAccount[], ConnectorReason>>
  publish(
    organizationId: string,
    approved: ApprovedAdVersion,
  ): Promise<Result<PublishReceipt, ConnectorReason>>
  fetchPerformance(
    organizationId: string,
    receipt: PublishReceipt,
  ): Promise<Result<PerformanceSnapshot, ConnectorReason>>
}

export const exportConnector: AdPlatformConnector = {
  id: 'export',
  connect: async () => err('not_supported'),
  listAccounts: async () => err('not_supported'),
  publish: async (organizationId, approved) =>
    ok({ kind: 'file', storedPath: await createExportBundle(approved, organizationId) }),
  fetchPerformance: async () => err('not_supported'),
}
