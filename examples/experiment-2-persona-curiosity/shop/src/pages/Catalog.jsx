import { useSearchParams } from 'react-router-dom';
import { orderedProducts, searchProducts } from '../order.js';
import { getRunCatalog, getRunSeed } from '../runSeed';
import ProductCard from './ProductCard';

const Catalog = () => {
  const [params] = useSearchParams();
  const query = params.get('q') || '';
  const categoryId = params.get('category') || '';
  const catalog = getRunCatalog();
  const category = catalog.CATEGORIES.find(item => item.id === categoryId);
  const seed = getRunSeed();
  const base = query ? searchProducts(query, seed, catalog) : orderedProducts(seed, catalog);
  const results = base.filter(product => !category || product.category === category.id);

  let heading = category ? category.name : 'All headphones';
  if (query) {
    heading = `Results for "${query}"`;
  }

  return (
    <>
      <h1 data-testid="catalog-heading">{heading}</h1>
      <p className="product-meta" data-testid="result-count">
        {results.length} {results.length === 1 ? 'product' : 'products'}
      </p>
      {results.length > 0 && (
        <ul className="product-grid" data-testid="product-results">
          {results.map(product => (
            <ProductCard key={product.id} product={product} cardAddToCart={catalog.features.cardAddToCart} />
          ))}
        </ul>
      )}
      {results.length === 0 && (
        <p className="empty" data-testid="no-results">
          No products match your search. Try another word or browse a category.
        </p>
      )}
    </>
  );
};

export default Catalog;
