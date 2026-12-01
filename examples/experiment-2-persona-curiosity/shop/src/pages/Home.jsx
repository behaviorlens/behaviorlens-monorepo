import { Link } from 'react-router-dom';
import { getRunCatalog } from '../runSeed';

const Home = () => {
  const { CATEGORIES } = getRunCatalog();
  return (
    <>
      <section className="hero" data-testid="home">
        <h1>Headphones for every day and every run.</h1>
        <p>Browse by category or search the catalog.</p>
        <Link to="/products" className="button" data-testid="hero-shop-all">Shop all headphones</Link>
      </section>
      <h2>Categories</h2>
      <ul data-testid="home-categories">
        {CATEGORIES.map(category => (
          <li key={category.id}>
            <Link to={`/products?category=${category.id}`} data-testid={`home-category-${category.id}`}>
              {category.name}
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
};

export default Home;
