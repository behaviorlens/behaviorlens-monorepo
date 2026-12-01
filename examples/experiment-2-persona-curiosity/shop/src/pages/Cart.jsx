import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../CartContext';
import { formatPrice } from '../catalog.js';

const Cart = () => {
  const navigate = useNavigate();
  const { items, remove, total } = useCart();

  if (items.length === 0) {
    return (
      <>
        <h1>Your cart</h1>
        <p className="empty" data-testid="cart-empty">
          Your cart is empty. <Link to="/products" data-testid="cart-browse">Browse headphones</Link>
        </p>
      </>
    );
  }

  return (
    <>
      <h1>Your cart</h1>
      <table className="cart-table" data-testid="cart-items">
        <thead>
          <tr><th>Product</th><th>Price</th><th aria-label="Actions" /></tr>
        </thead>
        <tbody>
          {items.map(product => (
            <tr key={product.id} data-testid={`cart-line-${product.id}`}>
              <td>{product.name}</td>
              <td>{formatPrice(product.price)}</td>
              <td>
                <button type="button" data-testid={`remove-${product.id}`} onClick={() => remove(product.id)}>
                  Remove
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cart-total">
        Total: <strong data-testid="cart-total">{formatPrice(total)}</strong>
      </p>
      <button type="button" className="button" data-testid="checkout-button" onClick={() => navigate('/checkout')}>
        Go to checkout
      </button>
    </>
  );
};

export default Cart;
