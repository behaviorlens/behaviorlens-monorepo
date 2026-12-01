import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useCart } from '../CartContext';
import { formatBattery, formatPrice } from '../catalog.js';
import { getRunCatalog } from '../runSeed';

// v3: side-by-side comparison of a price-gap pair, with what differs between
// them and an "Add to cart" button for each product, as comparison tables in
// real shops have.
const Compare = () => {
  const { a, b } = useParams();
  const { PRODUCTS } = getRunCatalog();
  const { add } = useCart();
  const [added, setAdded] = useState([]);
  const products = [a, b].map(id => PRODUCTS.find(product => product.id === id)).filter(Boolean);
  if (products.length !== 2) {
    return <p data-testid="not-found">These products cannot be compared.</p>;
  }
  const explained = products.find(product => product.differences)?.differences || 'No differences listed.';
  const rows = [
    ['price', 'Price', product => formatPrice(product.price)],
    ['battery', 'Battery life', product => formatBattery(product.batteryHours)],
    ['waterResistance', 'Water resistance', product => product.waterResistance],
    ['ambientAwareness', 'Ambient awareness', product => product.ambientAwareness],
    ['term', 'Feature', product => product.term?.name || '']
  ];
  return (
    <section data-testid="comparison" data-products={products.map(product => product.id).join(',')}>
      <h1>Compare</h1>
      <table className="specs-table" data-testid="comparison-table">
        <thead>
          <tr>
            <th aria-label="Attribute" />
            {products.map(product => (
              <th key={product.id} data-testid={`compare-head-${product.id}`}>
                <Link to={`/products/${product.id}`} data-testid={`product-link-${product.id}`}>{product.name}</Link>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([key, label, value]) => (
            <tr key={key} data-testid={`compare-row-${key}`}>
              <th scope="row">{label}</th>
              {products.map(product => <td key={product.id}>{value(product)}</td>)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">Buy</th>
            {products.map(product => (
              <td key={product.id}>
                <button
                  type="button"
                  className="card-add"
                  data-testid={`compare-add-to-cart-${product.id}`}
                  onClick={() => {
                    add(product.id);
                    setAdded(current => [...current, product.id]);
                  }}
                >
                  Add to cart
                </button>
                {added.includes(product.id) && (
                  <span className="card-added" role="status" data-testid={`compare-added-${product.id}`}> Added</span>
                )}
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p data-testid="comparison-differences"><strong>What is different:</strong> {explained}</p>
    </section>
  );
};

export default Compare;
