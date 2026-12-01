import { Navigate, useNavigate } from 'react-router-dom';
import { useCart } from '../CartContext';
import { formatPrice } from '../catalog.js';

// No address or payment fields: the experiment measures which product is
// chosen, and nothing in this shop is charged.
let orderCounter = 2000;

const Checkout = () => {
  const navigate = useNavigate();
  const { items, total, clear } = useCart();

  if (items.length === 0) {
    return <Navigate to="/cart" replace />;
  }

  return (
    <>
      <h1>Checkout</h1>
      <ul data-testid="checkout-items">
        {items.map(product => (
          <li key={product.id} data-testid={`checkout-line-${product.id}`}>{product.name}</li>
        ))}
      </ul>
      <p>Order total: <strong data-testid="checkout-total">{formatPrice(total)}</strong></p>
      <button
        type="button"
        className="button"
        data-testid="place-order"
        onClick={() => {
          orderCounter += 1;
          const ids = items.map(product => product.id).join(',');
          clear();
          navigate(`/order/${orderCounter}?items=${ids}`);
        }}
      >
        Place order
      </button>
    </>
  );
};

export default Checkout;
