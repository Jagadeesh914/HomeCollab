import type { FactorKey } from "@homecollab/shared";

/** Display copy for the six factors on the home page. Weights are the paper's Table 2. */
export const PAPER_WEIGHTS_PREVIEW: Array<{ key: FactorKey; label: string; weight: number; note: string }> = [
  { key: "skill", label: "Skill compatibility", weight: 30, note: "Share of required skills they have" },
  { key: "capacity", label: "Capacity availability", weight: 25, note: "Free capacity vs. the overflow" },
  { key: "location", label: "Location suitability", weight: 15, note: "Closer is better" },
  { key: "availability", label: "Availability compatibility", weight: 15, note: "Overlap with the required time" },
  { key: "reliability", label: "Reliability / rating", weight: 10, note: "Smoothed past ratings" },
  { key: "experience", label: "Experience", weight: 5, note: "Completed orders" },
];
