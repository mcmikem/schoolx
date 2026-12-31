type WriteResult = { data?: unknown; error?: unknown; status?: number } | null | undefined;

/**
 * A save only counts when the database accepted it. A timeout comes back with no
 * error (status 408), and an update blocked by access rules changes no rows.
 */
export function assertSaved(result: WriteResult, options: { expectRows?: boolean } = {}): void {
  if (result?.error) throw result.error;
  if (!result || result.status === 408) {
    throw new Error("Not saved: the connection timed out. Please try again.");
  }
  if (options.expectRows && (!Array.isArray(result.data) || result.data.length === 0)) {
    throw new Error("Not saved: you may not have permission to change this.");
  }
}

/** Without a weekly timeline a topic is either finished or it is not. */
export function topicPercentage(status: string | null | undefined, weeksDone: number, weeksTotal: number): number {
  if (weeksTotal > 0) return Math.round((weeksDone / weeksTotal) * 100);
  return status === "completed" ? 100 : 0;
}
