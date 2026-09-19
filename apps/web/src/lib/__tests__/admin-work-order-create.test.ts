import { describe, expect, it } from 'vitest';
import { validateAdminWorkOrderCreateInput } from '@/lib/admin-work-order-create';

const valid = {
  problemDescription: 'Charger not starting',
  requestorId: 'req-1',
  requestorName: 'Client User',
  companyId: 'co-1',
  priority: 'medium',
};

describe('validateAdminWorkOrderCreateInput', () => {
  it('accepts a complete on-behalf create', () => {
    expect(validateAdminWorkOrderCreateInput(valid)).toBeNull();
  });

  it('requires a problem description', () => {
    expect(validateAdminWorkOrderCreateInput({ ...valid, problemDescription: '  ' })).toBe(
      'Problem description is required'
    );
  });

  it('requires a requestor', () => {
    expect(validateAdminWorkOrderCreateInput({ ...valid, requestorId: '' })).toBe(
      'Requestor is required'
    );
    expect(validateAdminWorkOrderCreateInput({ ...valid, requestorName: '' })).toBe(
      'Requestor is required'
    );
  });

  it('requires a company', () => {
    expect(validateAdminWorkOrderCreateInput({ ...valid, companyId: ' ' })).toBe(
      'Company is required'
    );
  });

  it('requires a known priority', () => {
    expect(validateAdminWorkOrderCreateInput({ ...valid, priority: '' })).toBe(
      'Priority is required'
    );
    expect(validateAdminWorkOrderCreateInput({ ...valid, priority: 'extreme' })).toBe(
      'Invalid priority'
    );
  });
});
