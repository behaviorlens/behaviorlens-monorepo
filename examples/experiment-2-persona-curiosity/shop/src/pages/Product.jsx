import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../CartContext';
import { formatBattery, formatPrice } from '../catalog.js';
import { getRunCatalog } from '../runSeed';

// One product page for both catalogs. v1 keeps water resistance and ambient
// awareness inside "Full specifications"; v3 shows them up top and adds a
// feature term with "What's this?", reviews and (for one pair) a comparison link.
const Product = () => {
  const { id } = useParams();
  const catalog = getRunCatalog();
  const { features } = catalog;
  const product = catalog.PRODUCTS.find(item => item.id === id) || null;
  const { add } = useCart();
  const [added, setAdded] = useState(false);
  const [specsOpen, setSpecsOpen] = useState(false);
  const [termOpen, setTermOpen] = useState(false);
  const [reviewsOpen, setReviewsOpen] = useState(false);

  useEffect(() => {
    setAdded(false);
    setSpecsOpen(false);
    setTermOpen(false);
    setReviewsOpen(false);
  }, [id]);

  if (!product) {
    return <p data-testid="not-found">This product does not exist.</p>;
  }
  const category = catalog.CATEGORIES.find(item => item.id === product.category);
  const twin = product.compareWith ? catalog.PRODUCTS.find(item => item.id === product.compareWith) : null;
  const specEntries = Object.entries(product.specs);

  return (
    <article className="product-detail" data-testid="product-detail" data-product-id={product.id}>
      <span className="product-swatch large" style={{ background: product.color }} aria-hidden="true" />
      <div>
        <p className="product-meta" data-testid="product-category">{category?.name}</p>
        <h1 data-testid="product-name">{product.name}</h1>
        <p className="product-price" data-testid="product-price">{formatPrice(product.price)}</p>
        <p data-testid="product-battery">Battery life: {formatBattery(product.batteryHours)}</p>
        {features.requirementsOnPage && (
          <>
            <p data-testid="product-water">Water resistance: {product.waterResistance}</p>
            <p data-testid="product-awareness">Ambient awareness: {product.ambientAwareness}</p>
          </>
        )}
        <p data-testid="product-description">{product.description}</p>

        {features.terms && product.term && (
          <div className="product-term" data-testid="product-term">
            <span>Feature: <strong data-testid="term-name">{product.term.name}</strong></span>{' '}
            <button
              type="button"
              className="link-button"
              aria-expanded={termOpen}
              data-testid="explain-term"
              onClick={() => setTermOpen(open => !open)}
            >
              What&apos;s this?
            </button>
            {termOpen && <p className="term-explanation" data-testid="term-explanation">{product.term.explanation}</p>}
          </div>
        )}

        {features.compare && twin && (
          <p>
            <Link to={`/compare/${product.id}/${twin.id}`} data-testid="compare-link" data-compare-with={twin.id}>
              Compare with {twin.name}
            </Link>
          </p>
        )}

        <button
          type="button"
          className="specs-toggle"
          aria-expanded={specsOpen}
          data-testid="expand-specs"
          onClick={() => setSpecsOpen(open => !open)}
        >
          {specsOpen ? 'Hide full specifications' : 'Full specifications'}
        </button>
        {specsOpen && (
          <table className="specs-table" data-testid="specs-table">
            <tbody>
              {specEntries.map(([key, value]) => (
                <tr key={key} data-testid={`spec-${key}`}>
                  <th scope="row">{catalog.SPEC_LABELS[key]}</th>
                  <td>{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {features.reviews && product.reviews && (
          <div className="product-reviews">
            <button
              type="button"
              className="specs-toggle"
              aria-expanded={reviewsOpen}
              data-testid="open-reviews"
              onClick={() => setReviewsOpen(open => !open)}
            >
              {reviewsOpen ? 'Hide reviews' : `Reviews (${product.reviews.length})`}
            </button>
            {reviewsOpen && (
              <ul className="reviews-list" data-testid="reviews-list">
                {product.reviews.map((item, index) => (
                  <li key={index} data-testid="review">
                    <span data-testid="review-rating">{item.rating}/5</span>: <span data-testid="review-text">{item.text}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="product-actions">
          <button
            type="button"
            className="button"
            data-testid="add-to-cart"
            onClick={() => {
              add(product.id);
              setAdded(true);
            }}
          >
            Add to cart
          </button>
        </div>
        {added && (
          <p className="notice" role="status" data-testid="added-notice">
            Added to your cart. <Link to="/cart" data-testid="go-to-cart">View cart</Link>
          </p>
        )}
      </div>
    </article>
  );
};

export default Product;
