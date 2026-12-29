/**
 * Saturday and Sunday. Dashboards use it so a closed school is not told that
 * today's register is missing. Term holidays: see term-break.ts.
 */
export function isWeekend(date: Date = new Date()): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}
