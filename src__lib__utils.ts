import clsx, { type ClassValue } from 'clsx';

export const cn = (...v: ClassValue[]) => clsx(v);

export const RIOT_ID_REGEX = /^[a-zA-Z0-9 ]{3,16}#[a-zA-Z0-9]{3,5}$/;
export const RIOT_REGIONS = ['EUW', 'MENA', 'TR', 'NA'];
export const PLATFORM_REGIONS = ['Global', 'USD', 'EUR', 'TR'];

const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmtTND = (n: number | string | null | undefined) => `${nf.format(Number(n ?? 0))} TND`;
/** Marketplace price text: "79,9 DT" style (trailing zero trimmed, comma decimal). */
export const fmtDT = (n: number | string | null | undefined) => `${String(Number(Number(n ?? 0).toFixed(2))).replace('.', ',')} DT`;
export const fmtNum = (n: number | string | null | undefined) => nf.format(Number(n ?? 0));

export function timeAgo(iso: string): string {
  const s = Math.max(1, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-GB');
}

export const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

export const PAYMENT_LABELS: Record<string, string> = {
  wallet: 'Site Wallet',
  d17: 'D17',
  flouci: 'Flouci',
  sobflous: 'Sobflous',
  bank: 'Bank Transfer (RIB)',
};

export const STATUS_LABELS: Record<string, string> = {
  pending_payment: 'Awaiting payment',
  verifying: 'Verifying payment',
  processing: 'Processing',
  completed: 'Completed',
  rejected: 'Rejected',
  refunded: 'Refunded',
};

const ERRORS: Record<string, string> = {
  INSUFFICIENT_BALANCE: 'Your wallet balance is too low for this order.',
  OUT_OF_STOCK: 'One of the items is out of stock right now.',
  INVALID_RIOT_ID: 'Riot ID must look like Name#TAG (3-16 characters, then # and a 3-5 character tag).',
  INVALID_REGION: 'Please choose a valid region.',
  INVALID_USD_AMOUNT: 'USD amount must be between $1 and $500.',
  INVALID_CUSTOM_TARGET: 'Please fill in the target platform / account link.',
  INVALID_QUANTITY: 'Quantity must be between 1 and 10.',
  PROMO_INVALID: 'This promo or creator code does not exist.',
  PROMO_EXHAUSTED: 'This promo code has reached its usage limit.',
  PROMO_OWN_CODE: 'You cannot use your own referral code.',
  DUPLICATE_REFERENCE: 'This transaction reference was already used. Please check your payment receipt.',
  INVALID_REFERENCE: 'Please enter a valid transaction reference (at least 4 characters).',
  INVALID_PROOF: 'Upload your payment screenshot first.',
  ORDER_NOT_PAYABLE: 'This order can no longer accept a payment.',
  STORE_MAINTENANCE: 'The store is in maintenance mode. Please try again soon.',
  NOT_AUTHENTICATED: 'Please sign in first.',
  EMPTY_CART: 'Your cart is empty.',
  INVALID_AMOUNT: 'Top-up amount must be between 10 and 5,000 TND.',
  NOT_DELIVERED: 'This item has not been delivered yet.',
  DISCORD_ALREADY_LINKED: 'That Discord account is already linked to another Dinar Pay account.',
  PAYMENT_NOT_SUBMITTED: 'The customer has not submitted a payment yet.',
  ORDER_FINAL: 'This order is already finalised.',
  ORDER_NOT_REFUNDABLE: 'This order cannot be refunded.',
  FORBIDDEN: 'You are not allowed to do that.',
  USER_NOT_FOUND: 'No user found with that email.',
  CANNOT_DEMOTE_SELF: 'You cannot remove your own admin role.',
  VARIANT_NOT_INSTANT: 'Keys can only be imported for instant-key variants.',
  TOPUP_ALREADY_REVIEWED: 'This top-up was already reviewed.',
  NOT_VERIFIED_BUYER: 'Only customers with a completed order for this product can review it.',
  ALREADY_REVIEWED: 'You already reviewed this product.',
  INVALID_RATING: 'Pick a rating from 1 to 5 stars.',
  INVALID_COMMENT: 'Write at least a few words about your experience.',
};

/** Turns a Supabase/Postgres error into a friendly message. */
export function friendlyError(e: unknown): string {
  const msg = typeof e === 'string' ? e : (e as { message?: string })?.message ?? 'Something went wrong';
  const hit = Object.keys(ERRORS).find((k) => msg.includes(k));
  if (hit) return ERRORS[hit];
  if (msg.includes('duplicate key') && msg.includes('payment_reference')) return ERRORS.DUPLICATE_REFERENCE;
  return msg;
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

export const VIP_TIERS = [
  { name: 'Iron', min: 0, cashback: 0 },
  { name: 'Gold', min: 250, cashback: 1.5 },
  { name: 'Ascendant', min: 750, cashback: 3 },
  { name: 'Radiant', min: 2000, cashback: 5 },
] as const;

export function vipProgress(totalSpent: number) {
  const idx = [...VIP_TIERS].reverse().findIndex((t) => totalSpent >= t.min);
  const current = VIP_TIERS[VIP_TIERS.length - 1 - idx];
  const next = VIP_TIERS[VIP_TIERS.indexOf(current) + 1] ?? null;
  const pct = next ? Math.min(100, ((totalSpent - current.min) / (next.min - current.min)) * 100) : 100;
  return { current, next, pct, remaining: next ? Math.max(0, next.min - totalSpent) : 0 };
}

/** Columns of order_items the browser may read (delivered_code is deliberately excluded). */
export const ORDER_ITEM_COLS =
  'id, order_id, variant_id, custom_payload, quantity, unit_price_tnd, target_account_info, fulfillment_status, revealed_at, product_variants(name, delivery_type, products(title, game_tag))';

export const GAME_GRADIENTS: Record<string, string> = {
  valorant: 'from-rose-600/40 via-rose-900/20 to-transparent',
  lol: 'from-amber-500/30 via-sky-900/20 to-transparent',
  steam: 'from-sky-500/30 via-slate-800/30 to-transparent',
  discord: 'from-indigo-500/40 via-indigo-900/20 to-transparent',
  psn: 'from-blue-600/40 via-blue-900/20 to-transparent',
  usd: 'from-emerald-500/30 via-emerald-900/20 to-transparent',
};
