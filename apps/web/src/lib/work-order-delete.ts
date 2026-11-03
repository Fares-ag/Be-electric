export async function deleteWorkOrderViaApi(
  workOrderId: string,
  accessToken: string | null | undefined
): Promise<{ ticketNumber?: string }> {
  if (!accessToken) {
    throw new Error('You must be signed in to delete a work order.');
  }

  const res = await fetch('/api/work-orders/delete', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ id: workOrderId }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    ticketNumber?: string;
  };

  if (!res.ok) {
    throw new Error(data.error ?? 'Failed to delete work order');
  }

  return { ticketNumber: data.ticketNumber };
}
