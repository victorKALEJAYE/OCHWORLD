/** Weights for ranking assistants (proposal §8.4, plus the owner's areas, 14 Dec 2026). */
export const ASSIGNMENT_DEFAULTS = {
  /** Cost per minute of driving from the previous job (or home base). */
  travelWeight: 1,
  /** Cost per minute of waiting created between jobs. */
  idleWeight: 0.3,
  /** Cost per job above (or saving below) the team's average that day. */
  fairnessWeight: 5,
  /** Extra cost for an assistant with no fixed areas. */
  noAreaCost: 15,
  /** Extra cost for an assistant who covers other areas. */
  otherAreaCost: 45,
} as const;

export type AssignmentRules = { [K in keyof typeof ASSIGNMENT_DEFAULTS]: number };
