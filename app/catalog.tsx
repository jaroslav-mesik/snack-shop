"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

export type CatalogProduct = {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  currency: string;
  stockQuantity: number;
  imageSrc: string | null;
  imageAlt: string;
};

type CartItem = {
  productId: number;
  quantity: number;
};

const CART_STORAGE_KEY = "snack-shop-cart";
const CART_CHANGE_EVENT = "snack-shop-cart-change";

function getStoredCartSnapshot() {
  if (typeof window === "undefined") return "[]";
  return window.localStorage.getItem(CART_STORAGE_KEY) ?? "[]";
}

function subscribeToCart(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(CART_CHANGE_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(CART_CHANGE_EVENT, onStoreChange);
  };
}

function formatPrice(priceCents: number, currency: string) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(priceCents / 100);
}

export default function Catalog({ products }: { products: CatalogProduct[] }) {
  const [cartOpen, setCartOpen] = useState(false);
  const cartSnapshot = useSyncExternalStore(
    subscribeToCart,
    getStoredCartSnapshot,
    () => "[]",
  );
  const cart = useMemo(() => {
    try {
      const parsed = JSON.parse(cartSnapshot) as CartItem[];
      return Array.isArray(parsed)
        ? parsed.filter(
            (item) =>
              Number.isInteger(item.productId) &&
              Number.isInteger(item.quantity) &&
              item.quantity > 0,
          )
        : [];
    } catch {
      return [];
    }
  }, [cartSnapshot]);

  const updateCart = (updater: (current: CartItem[]) => CartItem[]) => {
    const nextCart = updater(cart);
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(nextCart));
    window.dispatchEvent(new Event(CART_CHANGE_EVENT));
  };

  useEffect(() => {
    if (!cartOpen) return;

    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setCartOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    document.body.classList.add("cart-is-open");

    return () => {
      document.removeEventListener("keydown", closeOnEscape);
      document.body.classList.remove("cart-is-open");
    };
  }, [cartOpen]);

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const cartItems = cart
    .map((item) => ({
      ...item,
      product: productById.get(item.productId),
    }))
    .filter(
      (item): item is CartItem & { product: CatalogProduct } =>
        item.product !== undefined,
    );

  const cartCount = cartItems.reduce(
    (count, item) => count + item.quantity,
    0,
  );
  const cartCurrency = cartItems[0]?.product.currency ?? "USD";
  const cartTotal = cartItems.reduce(
    (total, item) => total + item.product.priceCents * item.quantity,
    0,
  );

  const addToCart = (product: CatalogProduct) => {
    updateCart((current) => {
      const existing = current.find((item) => item.productId === product.id);
      const quantity = existing?.quantity ?? 0;
      if (quantity >= product.stockQuantity) return current;

      if (existing) {
        return current.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }

      return [...current, { productId: product.id, quantity: 1 }];
    });
  };

  const changeQuantity = (productId: number, quantity: number) => {
    const product = productById.get(productId);
    if (!product) return;

    updateCart((current) =>
      quantity <= 0
        ? current.filter((item) => item.productId !== productId)
        : current.map((item) =>
            item.productId === productId
              ? { ...item, quantity: Math.min(quantity, product.stockQuantity) }
              : item,
          ),
    );
  };

  return (
    <main className="shop-shell">
      <header className="shop-header">
        <Link className="wordmark" href="/" aria-label="Snack Shop home">
          snack<span>shop</span>
        </Link>
        <div className="header-actions">
          <p className="header-note">A little something for every craving.</p>
          <button
            className="cart-button"
            type="button"
            onClick={() => setCartOpen(true)}
            aria-label={`Open shopping cart with ${cartCount} ${
              cartCount === 1 ? "item" : "items"
            }`}
          >
            <span>Cart</span>
            <span className="cart-count">{cartCount}</span>
          </button>
        </div>
      </header>

      <section className="catalog" aria-labelledby="catalog-title">
        <div className="catalog-heading">
          <div>
            <p className="eyebrow">THE SNACK AISLE</p>
            <h1 id="catalog-title">Good things to nibble.</h1>
          </div>
          <p className="product-count">
            {products.length} {products.length === 1 ? "treat" : "treats"}
          </p>
        </div>

        {products.length > 0 ? (
          <div className="product-grid">
            {products.map((product, index) => {
              const cartQuantity =
                cart.find((item) => item.productId === product.id)?.quantity ?? 0;
              const atStockLimit =
                product.stockQuantity <= 0 ||
                cartQuantity >= product.stockQuantity;

              return (
                <article className="product-tile" key={product.id}>
                  <div className={`product-image product-image--${index % 4}`}>
                    {product.imageSrc ? (
                      <Image
                        src={product.imageSrc}
                        alt={product.imageAlt}
                        fill
                        sizes="(max-width: 600px) 100vw, (max-width: 960px) 50vw, 25vw"
                        loading={index === 0 ? "eager" : "lazy"}
                        unoptimized
                      />
                    ) : (
                      <span className="image-empty">Image coming soon</span>
                    )}
                  </div>
                  <div className="product-details">
                    <div className="product-copy">
                      <h2>{product.name}</h2>
                      {product.description && <p>{product.description}</p>}
                    </div>
                    <div className="product-meta">
                      <span className="product-price">
                        {formatPrice(product.priceCents, product.currency)}
                      </span>
                      <span
                        className={
                          product.stockQuantity > 0
                            ? "stock-status"
                            : "stock-status stock-status--out"
                        }
                      >
                        {product.stockQuantity > 0 ? "In stock" : "Sold out"}
                      </span>
                    </div>
                    <button
                      className="add-button"
                      type="button"
                      onClick={() => addToCart(product)}
                      disabled={atStockLimit}
                    >
                      {product.stockQuantity <= 0
                        ? "Sold out"
                        : cartQuantity > 0
                          ? atStockLimit
                            ? "Stock limit reached"
                            : `Add another (${cartQuantity})`
                          : "Add to cart"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-catalog">
            <p>Nothing on the shelf just yet.</p>
          </div>
        )}
      </section>

      <footer className="shop-footer">
        <span>SNACK SHOP</span>
        <span>Small bites, big joy.</span>
      </footer>

      {cartOpen && (
        <div className="cart-overlay" role="presentation" onMouseDown={() => setCartOpen(false)}>
          <aside
            className="cart-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="cart-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="cart-heading">
              <div>
                <p className="eyebrow">YOUR PICKS</p>
                <h2 id="cart-title">Shopping cart</h2>
              </div>
              <button
                className="cart-close"
                type="button"
                onClick={() => setCartOpen(false)}
                aria-label="Close shopping cart"
              >
                Close
              </button>
            </div>

            {cartItems.length === 0 ? (
              <div className="cart-empty">
                <p>Your cart is ready for a snack.</p>
                <button type="button" onClick={() => setCartOpen(false)}>
                  Keep browsing
                </button>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cartItems.map((item) => (
                    <article className="cart-item" key={item.productId}>
                      <div className="cart-item-image">
                        {item.product.imageSrc ? (
                          <Image
                            src={item.product.imageSrc}
                            alt={item.product.imageAlt}
                            fill
                            sizes="72px"
                            unoptimized
                          />
                        ) : null}
                      </div>
                      <div className="cart-item-copy">
                        <h3>{item.product.name}</h3>
                        <p>
                          {formatPrice(item.product.priceCents, item.product.currency)}
                        </p>
                        <div className="quantity-control" aria-label="Quantity">
                          <button
                            type="button"
                            onClick={() =>
                              changeQuantity(item.productId, item.quantity - 1)
                            }
                            aria-label={`Decrease ${item.product.name} quantity`}
                          >
                            -
                          </button>
                          <span aria-live="polite">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() =>
                              changeQuantity(item.productId, item.quantity + 1)
                            }
                            disabled={item.quantity >= item.product.stockQuantity}
                            aria-label={`Increase ${item.product.name} quantity`}
                          >
                            +
                          </button>
                        </div>
                      </div>
                      <button
                        className="remove-button"
                        type="button"
                        onClick={() => changeQuantity(item.productId, 0)}
                        aria-label={`Remove ${item.product.name}`}
                      >
                        Remove
                      </button>
                    </article>
                  ))}
                </div>

                <div className="cart-summary">
                  <div>
                    <span>Subtotal</span>
                    <strong>{formatPrice(cartTotal, cartCurrency)}</strong>
                  </div>
                  <Link className="checkout-button" href="/checkout" onClick={() => setCartOpen(false)}>
                    Checkout
                  </Link>
                </div>
              </>
            )}
          </aside>
        </div>
      )}
    </main>
  );
}
