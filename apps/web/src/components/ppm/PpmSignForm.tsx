'use client';

import { useState } from 'react';
import { CheckCircle2, Undo2 } from 'lucide-react';
import type { PpmSignaturePayload } from '@beelectric/supabase';
import { Button } from '@/components/ui/Button';
import { SignaturePad } from '@/components/ppm/SignaturePad';

const inputClass =
  'w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary';

/**
 * Name, title, comment and drawn signature, with approve (and optionally
 * return) actions. The server re-checks every rule; this only guides input.
 */
export function PpmSignForm({
  defaultName = '',
  approveLabel,
  allowReturn,
  busy,
  error,
  statement,
  onSubmit,
}: {
  defaultName?: string;
  approveLabel: string;
  allowReturn: boolean;
  busy: boolean;
  error: string | null;
  statement: string;
  onSubmit: (decision: 'approved' | 'returned', payload: PpmSignaturePayload) => void;
}) {
  const [name, setName] = useState(defaultName);
  const [title, setTitle] = useState('');
  const [comment, setComment] = useState('');
  const [signature, setSignature] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  function submit(decision: 'approved' | 'returned') {
    setLocalError(null);
    if (!name.trim()) return setLocalError('Enter your full name.');
    if (decision === 'approved' && !signature) return setLocalError('Draw your signature to approve.');
    if (decision === 'returned' && !comment.trim()) {
      return setLocalError('Explain what needs to be corrected before returning the report.');
    }
    onSubmit(decision, {
      signerName: name.trim(),
      signerTitle: title.trim() || undefined,
      comment: comment.trim() || undefined,
      signature: signature ?? undefined,
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{statement}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1">
          <span className="text-sm font-medium text-foreground">Full name</span>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="space-y-1">
          <span className="text-sm font-medium text-foreground">Job title</span>
          <input
            className={inputClass}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Facilities Manager"
            autoComplete="organization-title"
          />
        </label>
      </div>
      <label className="block space-y-1">
        <span className="text-sm font-medium text-foreground">
          Comment {allowReturn ? <span className="font-normal text-muted-foreground">(required to return)</span> : null}
        </span>
        <textarea className={inputClass} rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
      </label>
      <SignaturePad onChange={setSignature} />
      {localError || error ? (
        <p className="text-sm text-destructive" role="alert">
          {localError ?? error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="button" onClick={() => submit('approved')} disabled={busy} className="gap-1.5">
          <CheckCircle2 className="h-4 w-4" aria-hidden />
          {busy ? 'Saving…' : approveLabel}
        </Button>
        {allowReturn ? (
          <Button type="button" variant="outline" onClick={() => submit('returned')} disabled={busy} className="gap-1.5">
            <Undo2 className="h-4 w-4" aria-hidden />
            Return for correction
          </Button>
        ) : null}
      </div>
    </div>
  );
}
