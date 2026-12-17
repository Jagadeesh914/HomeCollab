/** Thrown when inputs or configuration are invalid. `issues` lists every problem found. */
export class ValidationError extends Error {
  readonly issues: string[];
  constructor(issues: string[]) {
    super(`Invalid input: ${issues.join("; ")}`);
    this.name = "ValidationError";
    this.issues = issues;
  }
}
