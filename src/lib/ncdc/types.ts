/** Term 1, Term 2 and Term 3 topic lists. "Name|periods" where periods are stated. */
export type SubjectTerms = [string[], string[], string[]];

export interface NcdcTopic {
  subject: string;
  term: number;
  topic: string;
  periods: number | null;
}
