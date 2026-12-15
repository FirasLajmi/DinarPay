import { CheckoutView } from '@/components/cart/CheckoutView';

export const metadata = { title: 'Order' };

export default function CheckoutPage({ params }: { params: { orderId: string } }) {
  return <CheckoutView orderId={params.orderId} />;
}
