import { AuditTrailScreen } from '@/features/reviews/audit-trail-screen'
import { auditTrailState } from '@/features/reviews/view-state'

export default async function Page(props: { params: Promise<{ adId: string }> }) {
  const { adId } = await props.params
  return <AuditTrailScreen adId={adId} state={await auditTrailState(adId)} />
}
