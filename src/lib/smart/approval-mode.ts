export type ApprovalMode = "single" | "dual";

// Unknown or missing values preserve the original independent-review rule.
export function approvalMode(value = process.env.SMART_POLICY_APPROVAL_MODE): ApprovalMode {
  return value === "single" ? "single" : "dual";
}

export function mayReview(mode: ApprovalMode, actor: string, author: string | null, status: string) {
  return Boolean(author && actor && status === "PENDING" && (mode === "single" || author !== actor));
}
