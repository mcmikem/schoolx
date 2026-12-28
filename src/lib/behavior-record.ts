/**
 * The behaviour log asks for a severity; `behavior_logs` stores a positive or
 * negative incident type and a points value (the same ones Conduct & Merits
 * uses). These two functions translate between them.
 */
const POINTS: Record<string, number> = { Positive: 5, Minor: -1, Moderate: -3, Serious: -5, Critical: -10 };

export function severityToRow(severity: string) {
  const points = POINTS[severity] ?? POINTS.Minor;
  return { incident_type: points > 0 ? "positive" : "negative", points };
}

export function rowToSeverity(row: { incident_type?: string | null; points?: number | null }): string {
  if (row.incident_type === "positive") return "Positive";
  const weight = Math.abs(row.points ?? 0);
  if (weight >= 10) return "Critical";
  if (weight >= 5) return "Serious";
  if (weight >= 3) return "Moderate";
  return "Minor";
}
