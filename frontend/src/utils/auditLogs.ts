import type { AuditLog } from '../types';

/** Filter the loaded page without changing cached event order or contents. */
export function filterAuditLogs(logs: readonly AuditLog[], query: string): AuditLog[] {
  const term = query.trim().toLowerCase();
  return logs.filter((log) => !term ||
    [log.actor, log.action, log.entity_type, log.entity_id]
      .some((value) => value?.toLowerCase().includes(term))
  );
}
