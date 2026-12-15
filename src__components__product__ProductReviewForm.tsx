'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { BadgeCheck, Loader2, Star } from 'lucide-react';
import { supabaseBrowser } from '@/lib/supabase/client';
import { useAuth } from '@/lib/auth';
import { useToast } from '@/lib/toast';
import { friendlyError } from '@/lib/utils';

/** Only buyers with a completed order for this product can post (enforced by the submit_review RPC). */
export function ProductReviewForm({ productId }: { productId: string }) {
  const { user, loading } = useAuth();
  const toast = useToast();
  const [state, setState] = useState<{ purchased: boolean; already_reviewed: boolean } | null>(null);
  const [rating, setRating] = useState(5);
  const [hover, setHover] = useState(0);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);

  const check = useCallback(async () => {
    if (!user) return setState(null);
    const { data } = await supabaseBrowser().rpc('can_review_product', { p_product_id: productId });
    setState(data as { purchased: boolean; already_reviewed: boolean });
  }, [user, productId]);
  useEffect(() => { check(); }, [check]);

  if (loading) return null;
  if (!user) return <p className="rounded-xl border border-white/10 bg-canvas p-3 text-xs text-gray-400"><Link href="/auth" className="font-semibold text-brand">Sign in</Link> to review products you bought.</p>;
  if (!state) return null;
  if (state.already_reviewed) return <p className="flex items-center gap-2 rounded-xl border border-emerald/30 bg-emerald/10 p-3 text-xs text-emerald"><BadgeCheck className="h-4 w-4" />Thanks, you already reviewed this product.</p>;
  if (!state.purchased) return <p className="rounded-xl border border-white/10 bg-canvas p-3 text-xs text-gray-400">Reviews are unlocked after one of your orders for this product is completed.</p>;

  async function submit() {
    if (comment.trim().length < 5) return toast.error('Write at least a few words about your experience.');
    setBusy(true);
    const { error } = await supabaseBrowser().rpc('submit_review', { p_product_id: productId, p_rating: rating, p_comment: comment.trim() });
    setBusy(false);
    if (error) return toast.error(friendlyError(error));
    toast.success('Thanks! Your verified review is live.');
    setComment('');
    check();
  }

  return (
    <div className="space-y-3 rounded-xl border border-white/10 bg-canvas p-4">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-white"><BadgeCheck className="h-4 w-4 text-emerald" />Rate your purchase</p>
      <div className="flex gap-1" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} type="button" onMouseEnter={() => setHover(i)} onClick={() => setRating(i)} aria-label={`${i} star${i > 1 ? 's' : ''}`}>
            <Star className={`h-7 w-7 transition ${i <= (hover || rating) ? 'fill-brand text-brand' : 'text-zinc-700'}`} />
          </button>
        ))}
      </div>
      <textarea className="input min-h-[84px]" maxLength={600} placeholder="How was delivery and support?" value={comment} onChange={(e) => setComment(e.target.value)} />
      <button className="btn-primary" onClick={submit} disabled={busy}>{busy && <Loader2 className="h-4 w-4 animate-spin" />}Submit review</button>
    </div>
  );
}
