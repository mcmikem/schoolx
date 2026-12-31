export interface PlanTopic {
  topic: string;
  subtopics?: string | null;
  objectives?: string | null;
  periods?: number | null;
}

export interface PlannedWeek {
  week: number;
  topic: string;
  subtopics: string;
  objectives: string;
}

/**
 * Spreads a term's topics over its teaching weeks, in syllabus order. A topic
 * with more periods gets more weeks; with more topics than weeks, some share.
 */
export function planWeeks(topics: PlanTopic[], weekCount = 12): PlannedWeek[] {
  if (topics.length === 0 || weekCount <= 0) return [];
  const slots: PlanTopic[][] = Array.from({ length: weekCount }, () => []);

  if (topics.length >= weekCount) {
    topics.forEach((t, i) => slots[Math.floor((i * weekCount) / topics.length)].push(t));
  } else {
    const known = topics.map((t) => t.periods || 0).filter(Boolean);
    const typical = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
    const weights = topics.map((t) => t.periods || typical);
    const counts = topics.map(() => 1);
    for (let spare = weekCount - topics.length; spare > 0; spare--) {
      let next = 0;
      for (let i = 1; i < topics.length; i++) {
        if (weights[i] / counts[i] > weights[next] / counts[next]) next = i;
      }
      counts[next] += 1;
    }
    let week = 0;
    topics.forEach((t, i) => {
      for (let n = 0; n < counts[i]; n++) slots[week++].push(t);
    });
  }

  const join = (values: (string | null | undefined)[]) => values.filter(Boolean).join("; ");
  return slots.map((slot, i) => ({
    week: i + 1,
    topic: join(slot.map((t) => t.topic)),
    subtopics: join(slot.map((t) => t.subtopics)),
    objectives: join(slot.map((t) => t.objectives)),
  }));
}
