export const ADMIN_WORK_ORDER_PRIORITIES = [
  'low',
  'medium',
  'high',
  'urgent',
  'critical',
] as const;

export type AdminWorkOrderPriority = (typeof ADMIN_WORK_ORDER_PRIORITIES)[number];

export type AdminWorkOrderCreateInput = {
  problemDescription: string;
  requestorId: string;
  requestorName: string;
  companyId: string;
  priority: string;
};

export function validateAdminWorkOrderCreateInput(
  input: AdminWorkOrderCreateInput
): string | null {
  if (!input.problemDescription.trim()) return 'Problem description is required';
  if (!input.requestorId.trim()) return 'Requestor is required';
  if (!input.requestorName.trim()) return 'Requestor is required';
  if (!input.companyId.trim()) return 'Company is required';
  if (!input.priority.trim()) return 'Priority is required';
  if (!ADMIN_WORK_ORDER_PRIORITIES.includes(input.priority as AdminWorkOrderPriority)) {
    return 'Invalid priority';
  }
  return null;
}
