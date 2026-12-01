import { Link, useParams, useSearchParams } from 'react-router-dom';

const OrderConfirmation = () => {
  const { orderId } = useParams();
  const [params] = useSearchParams();
  return (
    <section className="confirmation" data-testid="order-confirmation" data-items={params.get('items') || ''}>
      <h1>Thank you for your order</h1>
      <p>
        Your order number is <strong data-testid="order-number">{orderId}</strong>. This is an
        experiment shop, so nothing will be charged or shipped.
      </p>
      <Link to="/" className="button" data-testid="back-home">Back to the shop</Link>
    </section>
  );
};

export default OrderConfirmation;
