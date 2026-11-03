'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { LoadingSpinner } from '@/components/ui/PageStates';
import { formatAgo } from '@/lib/format';
import { fetchCompanies, fetchUsers, setSuperAdminFlag } from '@/lib/queries';
import { companyLookup } from '@/lib/tracking';

export default function UsersPage() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['super-admin-users'],
    queryFn: async () => {
      const [users, companies] = await Promise.all([fetchUsers(), fetchCompanies()]);
      return { users, companies: companyLookup(companies) };
    },
  });

  async function grant(enabled: boolean) {
    setMessage('');
    try {
      await setSuperAdminFlag(email, enabled);
      setMessage(enabled ? 'Super Admin granted.' : 'Super Admin revoked.');
      void queryClient.invalidateQueries({ queryKey: ['super-admin-users'] });
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Update failed');
    }
  }

  if (isLoading) return <LoadingSpinner label="Loading users" />;
  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;

  return (
    <div className="space-y-8">
      <PageHeader
        title="Users"
        description="Read-only directory. Only Super Admins can grant or revoke Super Admin."
      />
      <Card>
        <p className="mb-3 text-sm font-medium text-foreground">Grant or revoke Super Admin</p>
        <div className="flex flex-wrap gap-2">
          <input
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@company.com"
            className="min-w-[220px] flex-1 rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
          />
          <Button type="button" onClick={() => void grant(true)}>
            Grant
          </Button>
          <Button type="button" variant="outline" onClick={() => void grant(false)}>
            Revoke
          </Button>
        </div>
        {message ? <p className="mt-2 text-sm text-muted-foreground">{message}</p> : null}
      </Card>
      <SimpleTable
        columns={['Name', 'Email', 'Role', 'Department', 'Company', 'Active', 'Last login']}
        empty="No users."
        rows={(data?.users ?? []).map((user) => [
          user.name,
          user.email,
          user.role,
          user.department || '—',
          (user.companyId && data?.companies[user.companyId]) || user.companyId || '—',
          user.isActive ? 'Yes' : 'No',
          formatAgo(user.lastLoginAt),
        ])}
      />
    </div>
  );
}
