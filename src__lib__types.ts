export type Role = 'user' | 'staff' | 'admin';
export type VipTier = 'Iron' | 'Gold' | 'Ascendant' | 'Radiant';
export type DeliveryType = 'instant_key' | 'manual_topup';
export type PaymentMethod = 'wallet' | 'd17' | 'flouci' | 'sobflous' | 'bank';
export type OrderStatus = 'pending_payment' | 'verifying' | 'processing' | 'completed' | 'rejected' | 'refunded';

export interface Profile {
  id: string;
  email: string | null;
  username: string | null;
  discord_id: string | null;
  discord_username: string | null;
  discord_avatar: string | null;
  wallet_balance_tnd: number;
  total_spent_tnd: number;
  vip_tier: VipTier;
  referral_code: string | null;
  referred_by: string | null;
  role: Role;
  created_at: string;
}

export interface StoreSettings {
  id: number;
  usd_to_tnd_rate: number;
  custom_fee_percent: number;
  default_margin_percent: number;
  default_referral_discount_percent: number;
  default_referral_commission_percent: number;
  d17_number: string | null;
  flouci_id: string | null;
  sobflous_id: string | null;
  bank_rib: string | null;
  support_online: boolean;
  show_tickets?: boolean;
  sla_response_minutes: number;
  maintenance_mode: boolean;
  announcement_banner: string | null;
  store_name: string;
  tagline: string | null;
  footer_text: string | null;
  support_email: string | null;
  whatsapp: string | null;
  discord_invite: string | null;
  instagram: string | null;
  tiktok: string | null;
  facebook: string | null;
}

export interface PublicStoreInfo {
  support_online: boolean;
  show_tickets?: boolean;
  sla_minutes: number;
  usd_to_tnd_rate: number;
  custom_fee_percent: number;
  maintenance_mode: boolean;
  announcement_banner: string | null;
  orders_completed: number;
  store_name?: string;
  tagline?: string | null;
  footer_text?: string | null;
  support_email?: string | null;
  whatsapp?: string | null;
  discord_invite?: string | null;
  instagram?: string | null;
  tiktok?: string | null;
  facebook?: string | null;
}

export interface InputSchema {
  requires_riot_id?: boolean;
  regions?: string[];
  optional_email?: boolean;
  optional_profile_link?: boolean;
  requires_target?: boolean;
  target_label?: string;
}

export interface Variant {
  id: string;
  product_id: string;
  name: string;
  price_tnd: number;
  supplier_cost_usd: number;
  use_dynamic_rate: boolean;
  delivery_type: DeliveryType;
  is_active: boolean;
  stock_count?: number | null;
  low_stock_at?: number;
  supplier_out?: boolean;
  supplier_url?: string | null;
  supplier_in_stock?: boolean | null;
  supplier_price_usd?: number | null;
  supplier_checked_at?: string | null;
  supplier_note?: string | null;
}

export interface Product {
  id: string;
  image_fit?: 'cover' | 'logo';
  sort_order?: number;
  title: string;
  slug: string;
  description: string | null;
  category: string;
  game_tag: string | null;
  image_url: string | null;
  input_schema: InputSchema;
  is_active: boolean;
  created_at: string;
  badge_text: 'Instant' | 'Best seller' | 'Trending' | 'New product' | null;
  is_trending: boolean;
  rating_avg: number;
  review_count: number;
  product_variants: Variant[];
}

export interface TargetInfo {
  riot_id?: string;
  region?: string;
  email?: string;
  profile_link?: string;
  target?: string;
}

export interface CustomRequest {
  usd_amount: number;
  platform: string;
  target: string;
  credentials?: string;
}

export type CartItem =
  | {
      kind: 'variant';
      key: string;
      productId: string;
      productTitle: string;
      productSlug: string;
      gameTag: string | null;
      variantId: string;
      variantName: string;
      unitPrice: number;
      deliveryType: DeliveryType;
      quantity: number;
      target: TargetInfo;
    }
  | {
      kind: 'custom';
      key: string;
      custom: CustomRequest;
      baseTnd: number;
      feeTnd: number;
      unitPrice: number;
      quantity: 1;
    };

export interface OrderItem {
  id: string;
  order_id: string;
  variant_id: string | null;
  custom_payload: { usd_amount: number; platform: string; target: string; base_tnd: number; fee_tnd: number } | null;
  quantity: number;
  unit_price_tnd: number;
  target_account_info: TargetInfo & { credentials?: string };
  fulfillment_status: 'pending' | 'delivered';
  revealed_at: string | null;
  product_variants?: { name: string; delivery_type: DeliveryType; products: { title: string; game_tag: string | null } | null } | null;
}

export interface Order {
  id: string;
  order_number: number;
  user_id: string;
  subtotal_tnd: number;
  discount_tnd: number;
  total_tnd: number;
  profit_tnd: number;
  promo_code_text: string | null;
  payment_method: PaymentMethod;
  payment_reference: string | null;
  payment_proof_url: string | null;
  payment_submitted_at: string | null;
  status: OrderStatus;
  reject_reason: string | null;
  ticket_id: string | null;
  created_at: string;
  order_items?: OrderItem[];
}

export interface WalletTx {
  id: string;
  user_id: string;
  amount_tnd: number;
  type: 'topup' | 'purchase' | 'cashback' | 'affiliate_commission' | 'refund' | 'adjustment';
  reference: string | null;
  status: 'pending' | 'completed' | 'rejected';
  proof_url: string | null;
  payment_method: string | null;
  payment_reference: string | null;
  created_at: string;
}

export interface Ticket {
  id: string;
  ticket_number: number;
  user_id: string | null;
  discord_user_id: string | null;
  order_id: string | null;
  discord_channel_id: string | null;
  subject: string;
  category: 'order' | 'custom_usd' | 'general' | 'custom_help';
  priority?: 'low' | 'normal' | 'high' | 'urgent';
  assigned_to?: string | null;
  status: 'open' | 'closed';
  transcript_url: string | null;
  last_message_at: string;
  created_at: string;
}

export interface TicketMessage {
  id: string;
  ticket_id: string;
  sender_type: 'user' | 'admin' | 'discord' | 'system';
  sender_name: string;
  sender_avatar: string | null;
  content: string;
  attachment_url: string | null;
  discord_message_id: string | null;
  created_at: string;
}

export interface PromoCode {
  id: string;
  code: string;
  discount_percent: number;
  affiliate_user_id: string | null;
  affiliate_commission_percent: number;
  max_uses: number | null;
  used_count: number;
  is_active: boolean;
}

export interface HeroSlide {
  id: string;
  sort_order: number;
  headline: string;
  highlight_badge: string | null;
  subtitle: string;
  price_sticker_text: string | null;
  product_id: string | null;
  cta_text: string;
  cta_href: string;
  gradient_from: string;
  gradient_to: string;
  artwork_url: string | null;
  feature_pills: { icon: string; label: string }[];
  is_active: boolean;
}

export interface PublicReview {
  id: string;
  rating: number;
  comment: string;
  created_at: string;
  buyer_name: string;
  is_featured: boolean;
  product_title: string;
  product_slug: string;
}
