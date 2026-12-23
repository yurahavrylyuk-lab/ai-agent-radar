/** Share the existing Batch admission key across a scheduler cutover.
 * Only an acknowledged insert for the database's current UTC date confers fresh execution authority.
 */
export async function acquireScheduledDay(db: D1Database, logicalDate: string): Promise<boolean> {
  const admission = await db.prepare(`INSERT INTO controlled_execution_locks (name, created_at)
    SELECT ?1, strftime('%Y-%m-%dT%H:%M:%fZ','now')
    WHERE ?2 = date('now') ON CONFLICT(name) DO NOTHING`)
    .bind(`github-batch:admit:${logicalDate}`, logicalDate).run();
  if (!admission.success || (admission.meta.changes !== 0 && admission.meta.changes !== 1)) {
    throw new Error("Daily monitoring admission could not be confirmed.");
  }
  return admission.meta.changes === 1;
}

export { acquireOwnedScheduledDay } from "./analyzerOwnership.js";
