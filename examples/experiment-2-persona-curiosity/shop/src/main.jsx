import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { CartProvider } from './CartContext';
import { getRunCatalog, getRunSeed } from './runSeed';
import './styles.css';

// Read ?seed= and ?catalog= before any page renders.
getRunSeed();
getRunCatalog();

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <CartProvider>
        <App />
      </CartProvider>
    </BrowserRouter>
  </React.StrictMode>
);
