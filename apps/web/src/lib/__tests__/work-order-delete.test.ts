import { afterEach, describe, expect, it, vi } from 'vitest';
import { deleteWorkOrderViaApi } from '@/lib/work-order-delete';

describe('deleteWorkOrderViaApi', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requires a session token', async () => {
    await expect(deleteWorkOrderViaApi('wo-1', null)).rejects.toThrow(/signed in/i);
  });

  it('throws API error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        json: async () => ({ error: 'Work order not found' }),
      })
    );

    await expect(deleteWorkOrderViaApi('wo-1', 'token')).rejects.toThrow('Work order not found');
  });

  it('returns ticket number on success', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ ok: true, ticketNumber: 'WO-2026-1' }),
      })
    );

    await expect(deleteWorkOrderViaApi('wo-1', 'token')).resolves.toEqual({
      ticketNumber: 'WO-2026-1',
    });
  });
});
