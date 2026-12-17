'use client';

import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { PageHeader } from '@/components/PageHeader';
import { SimpleTable } from '@/components/SimpleTable';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { ErrorState, LoadingSpinner } from '@/components/ui/PageStates';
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
  if (error) return <ErrorState message={(error as Error).message} />;

  return (
    <div className="space-y-6">
      <PageHeader
        className="mb-0 lg:mb-0"
        title="Users"
        description="Read-only directory. Only Super Admins can grant or revoke Super Admin."
      />
      <Card>
        <label htmlFor="super-admin-email" className="mb-1 block text-sm font-medium text-foreground">
          Grant or revoke Super Admin
        </label>
        <p className="mb-3 text-sm text-muted-foreground">Enter the email of an existing admin account.</p>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="super-admin-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="admin@company.com"
            className="h-10 w-full min-w-0 rounded-lg border border-input bg-background px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 sm:max-w-sm"
          />
          <div className="flex gap-2">
            <Button type="button" size="lg" className="flex-1 sm:flex-none" onClick={() => void grant(true)}>
              Grant
            </Button>
            <Button type="button" size="lg" variant="outline" className="flex-1 sm:flex-none" onClick={() => void grant(false)}>
              Revoke
            </Button>
          </div>
        </div>
        {message ? <p className="mt-2 text-sm text-muted-foreground">{message}</p> : null}
      </Card>
      <SimpleTable
        columns={['Name', 'Email', 'Role', 'Department', { label: 'Company', truncate: true }, 'Active', 'Last login']}
        empty="No users."
        rows={(data?.users ?? []).map((user) => [
          user.name,
          user.email,
          <span key={`${user.id}-role`} className="capitalize">{user.role}</span>,
          user.department || '—',
          (user.companyId && data?.companies[user.companyId]) || user.companyId || '—',
          user.isActive ? 'Yes' : 'No',
          formatAgo(user.lastLoginAt),
        ])}
      />
    </div>
  );
}
