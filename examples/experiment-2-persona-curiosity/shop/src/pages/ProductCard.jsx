import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useCart } from '../CartContext';
import { formatPrice } from '../catalog.js';

// cardAddToCart (v3): an "Add to cart" button on the card itself, outside the link.
const ProductCard = ({ product, cardAddToCart = false }) => {
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  return (
    <li className="product-card" data-testid="product-card" data-product-id={product.id}>
      <Link to={`/products/${product.id}`} data-testid={`product-link-${product.id}`}>
        <span className="product-swatch" style={{ background: product.color }} aria-hidden="true" />
        <span className="product-name" data-testid="card-name">{product.name}</span>
        <span className="product-price" data-testid="card-price">{formatPrice(product.price)}</span>
      </Link>
      {cardAddToCart && (
        <div className="card-actions">
          <button
            type="button"
            className="card-add"
            data-testid={`card-add-to-cart-${product.id}`}
            onClick={() => {
              add(product.id);
              setAdded(true);
            }}
          >
            Add to cart
          </button>
          {added && <span className="card-added" role="status" data-testid={`card-added-${product.id}`}>Added</span>}
        </div>
      )}
    </li>
  );
};

export default ProductCard;
