/** One block of a policy page, in reading order. */
export type LegalBlock =
  | { p: string }
  | { sub: string }
  | { list: "letter" | "number" | "bullet"; items: { text: string; more?: string[] }[] }
  /** Company details as [label, value]; a blank value isn't shown. */
  | { details: [string, string][] };

export type LegalDocumentText = {
  title: string;
  subtitle?: string;
  updated: string;
  sections: { title: string; blocks: LegalBlock[] }[];
};
