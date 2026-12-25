"use client";

import Image from "next/image";
import Link from "next/link";
import Script from "next/script";
import { useMemo, useState, useSyncExternalStore } from "react";
import type { FormEvent } from "react";

export type CheckoutProduct = {
  id: number;
  name: string;
  slug: string;
  priceCents: number;
  currency: string;
  stockQuantity: number;
  imageSrc: string | null;
  imageAlt: string;
  sku: string;
};

type CartItem = {
  productId: number;
  quantity: number;
};

type PacketaPoint = {
  id?: string;
  name?: string;
  place?: string;
  street?: string;
  city?: string;
  zip?: string;
  country?: string;
  carrierId?: string;
  carrierPickupPointId?: string;
};

declare global {
  interface Window {
    Packeta?: {
      Widget: {
        pick: (
          apiKey: string,
          callback: (point: PacketaPoint | null) => void,
          options?: Record<string, unknown>,
        ) => void;
        close: () => void;
      };
    };
  }
}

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

export default function Checkout({
  products,
  packetaApiKey,
}: {
  products: CheckoutProduct[];
  packetaApiKey: string;
}) {
  const [submitting, setSubmitting] = useState(false);
  const [complete, setComplete] = useState(false);
  const [delivery, setDelivery] = useState("home");
  const [payment, setPayment] = useState("card");
  const [packetaScriptReady, setPacketaScriptReady] = useState(false);
  const [packetaPoint, setPacketaPoint] = useState<PacketaPoint | null>(null);
  const [packetaError, setPacketaError] = useState("");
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

  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products],
  );

  const cartItems = cart
    .map((item) => ({ ...item, product: productById.get(item.productId) }))
    .filter(
      (item): item is CartItem & { product: CheckoutProduct } =>
        item.product !== undefined,
    );

  const subtotal = cartItems.reduce(
    (total, item) => total + item.product.priceCents * item.quantity,
    0,
  );
  const currency = cartItems[0]?.product.currency ?? "EUR";
  const deliveryCost =
    !cartItems.length || subtotal >= 5000
      ? 0
      : delivery === "pickup"
        ? 290
        : 490;
  const total = subtotal + deliveryCost;

  const updateQuantity = (productId: number, quantity: number) => {
    const product = productById.get(productId);
    if (!product) return;

    const nextCart =
      quantity <= 0
        ? cart.filter((item) => item.productId !== productId)
        : cart.map((item) =>
            item.productId === productId
              ? { ...item, quantity: Math.min(quantity, product.stockQuantity) }
              : item,
          );
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(nextCart));
    window.dispatchEvent(new Event(CART_CHANGE_EVENT));
  };

  const openPacketaWidget = () => {
    if (!packetaApiKey) {
      setPacketaError("Add your Packeta API key to NEXT_PUBLIC_PACKETA_API_KEY.");
      return;
    }
    if (!window.Packeta?.Widget) {
      setPacketaError("The Packeta widget could not be loaded.");
      return;
    }

    window.Packeta.Widget.pick(
      packetaApiKey,
      (point) => {
        if (!point) return;

        const validatedPoint =
          point.id ? { id: point.id } : point.carrierId
            ? {
                carrierId: point.carrierId,
                carrierPickupPointId: point.carrierPickupPointId,
              }
            : null;

        if (!validatedPoint) {
          setPacketaError("The selected Packeta point could not be identified.");
          return;
        }

        fetch("/api/packeta/validate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            point: validatedPoint,
            options: { country: "sk", carriers: "packeta" },
          }),
        })
          .then(async (response) => {
            const result = await response.json();
            if (!response.ok || result.isValid === false) {
              throw new Error(
                result.error ||
                  result.errors?.[0]?.description ||
                  "The selected point is not available.",
              );
            }
            setPacketaPoint(point);
            setPacketaError("");
          })
          .catch((error: Error) => {
            setPacketaError(error.message);
          });
      },
      {
        country: "sk",
        language: "sk",
        appIdentity: "snack-shop-checkout",
        webUrl: typeof window !== "undefined" ? window.location.origin : undefined,
      },
    );
  };

  const submitOrder = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (delivery === "pickup" && !packetaPoint) {
      setPacketaError("Select a Packeta pickup point before placing your order.");
      return;
    }
    setSubmitting(true);

    window.setTimeout(() => {
      window.localStorage.removeItem(CART_STORAGE_KEY);
      window.dispatchEvent(new Event(CART_CHANGE_EVENT));
      setSubmitting(false);
      setComplete(true);
    }, 700);
  };

  if (complete) {
    return (
      <main className="checkout-page">
        <Script
          src="https://widget.packeta.com/v6/www/js/library.js"
          strategy="afterInteractive"
          onLoad={() => setPacketaScriptReady(true)}
          onError={() => setPacketaError("The Packeta widget could not be loaded.")}
        />
        <header className="checkout-header">
          <Link className="wordmark" href="/" aria-label="Snack Shop home">
            snack<span>shop</span>
          </Link>
        </header>
        <section className="order-success" aria-live="polite">
          <p className="eyebrow">ORDER CONFIRMED</p>
          <h1>Thanks for your order.</h1>
          <p>Your snacks will be on their way soon.</p>
          <Link className="primary-action" href="/">
            Back to the shop
          </Link>
        </section>
      </main>
    );
  }

  return (
    <main className="checkout-page">
      <Script
        src="https://widget.packeta.com/v6/www/js/library.js"
        strategy="afterInteractive"
        onLoad={() => setPacketaScriptReady(true)}
        onError={() => setPacketaError("The Packeta widget could not be loaded.")}
      />
      <header className="checkout-header">
        <Link className="wordmark" href="/" aria-label="Snack Shop home">
          snack<span>shop</span>
        </Link>
        <div className="secure-note">
          <span aria-hidden="true">◆</span> Secure checkout
        </div>
      </header>

      <div className="checkout-progress" aria-label="Checkout progress">
        <Link href="/">Cart</Link>
        <span>—</span>
        <strong>Checkout</strong>
        <span>—</span>
        <span>Confirmation</span>
      </div>

      {cartItems.length === 0 ? (
        <section className="checkout-empty">
          <p className="eyebrow">NOTHING HERE YET</p>
          <h1>Your bag is empty.</h1>
          <Link className="primary-action" href="/">
            Browse snacks
          </Link>
        </section>
      ) : (
        <div className="checkout-layout">
          <form className="checkout-form" onSubmit={submitOrder}>
            <section className="checkout-section">
              <div className="section-heading">
                <span>01</span>
                <h2>Contact</h2>
              </div>
              <div className="field-grid">
                <label className="field field--wide">
                  <span>Email address</span>
                  <input name="email" type="email" autoComplete="email" required />
                </label>
                <label className="field field--wide checkbox-field">
                  <input name="offers" type="checkbox" />
                  <span>Email me about new treats and offers</span>
                </label>
              </div>
            </section>

            <section className="checkout-section">
              <div className="section-heading">
                <span>02</span>
                <h2>Delivery</h2>
              </div>
              <div className="delivery-options">
                <label className={delivery === "home" ? "choice choice--active" : "choice"}>
                  <input
                    type="radio"
                    name="delivery"
                    value="home"
                    checked={delivery === "home"}
                    onChange={() => setDelivery("home")}
                  />
                  <span>
                    <strong>Home delivery</strong>
                    <small>Courier delivery · 2–4 working days</small>
                  </span>
                  <b>{subtotal >= 5000 ? "Free" : formatPrice(490, currency)}</b>
                </label>
                <label className={delivery === "pickup" ? "choice choice--active" : "choice"}>
                  <input
                    type="radio"
                    name="delivery"
                    value="pickup"
                    checked={delivery === "pickup"}
                    onChange={() => {
                      setDelivery("pickup");
                      setPacketaError("");
                    }}
                  />
                  <span>
                    <strong>Packeta pickup point</strong>
                    <small>PUDO point or Z-BOX</small>
                  </span>
                  <b>{subtotal >= 5000 ? "Free" : formatPrice(290, currency)}</b>
                </label>
              </div>

              {delivery === "home" && (
                <div className="field-grid address-grid">
                  <label className="field">
                    <span>Full name</span>
                    <input name="name" autoComplete="name" required />
                  </label>
                  <label className="field">
                    <span>Phone</span>
                    <input name="phone" type="tel" autoComplete="tel" required />
                  </label>
                  <label className="field field--wide">
                    <span>Address</span>
                    <input name="address" autoComplete="street-address" required />
                  </label>
                  <label className="field">
                    <span>City</span>
                    <input name="city" autoComplete="address-level2" required />
                  </label>
                  <label className="field">
                    <span>Postal code</span>
                    <input name="postalCode" autoComplete="postal-code" required />
                  </label>
                </div>
              )}

              {delivery === "pickup" && (
                <div className="packeta-picker field--wide">
                  <div className="packeta-picker-copy">
                    <span className="packeta-logo" aria-hidden="true">PACKETA</span>
                    {packetaPoint ? (
                      <div>
                        <strong>{packetaPoint.name || packetaPoint.place}</strong>
                        <span>
                          {[packetaPoint.street, packetaPoint.city, packetaPoint.zip]
                            .filter(Boolean)
                            .join(", ")}
                        </span>
                      </div>
                    ) : (
                      <div>
                        <strong>No pickup point selected</strong>
                        <span>Choose a PUDO point or Z-BOX</span>
                      </div>
                    )}
                  </div>
                  <button
                    className="packeta-picker-button"
                    type="button"
                    onClick={openPacketaWidget}
                    disabled={!packetaScriptReady || !packetaApiKey}
                  >
                    {packetaPoint ? "Change point" : "Choose point"}
                  </button>
                  {packetaError && (
                    <p className="packeta-error" role="alert">
                      {packetaError}
                    </p>
                  )}
                  {!packetaApiKey && (
                    <p className="packeta-error">
                      Add your Packeta API key to PACKETA_API_KEY or NEXT_PUBLIC_PACKETA_API_KEY.
                    </p>
                  )}
                </div>
              )}
            </section>

            <section className="checkout-section">
              <div className="section-heading">
                <span>03</span>
                <h2>Payment</h2>
              </div>
              <div className="payment-options">
                <label className={payment === "card" ? "choice choice--active" : "choice"}>
                  <input
                    type="radio"
                    name="payment"
                    value="card"
                    checked={payment === "card"}
                    onChange={() => setPayment("card")}
                  />
                  <span>
                    <strong>Credit or debit card</strong>
                    <small>Visa, Mastercard</small>
                  </span>
                </label>
                <label className={payment === "cash" ? "choice choice--active" : "choice"}>
                  <input
                    type="radio"
                    name="payment"
                    value="cash"
                    checked={payment === "cash"}
                    onChange={() => setPayment("cash")}
                  />
                  <span>
                    <strong>Cash on delivery</strong>
                    <small>Pay when it arrives</small>
                  </span>
                </label>
              </div>
            </section>

            <button className="place-order" type="submit" disabled={submitting}>
              {submitting ? "Placing order…" : `Place order · ${formatPrice(total, currency)}`}
            </button>
          </form>

          <aside className="order-summary">
            <div className="summary-heading">
              <p className="eyebrow">YOUR PICKS</p>
              <h2>Order summary</h2>
            </div>
            <div className="summary-items">
              {cartItems.map((item) => (
                <article className="summary-item" key={item.productId}>
                  <div className="summary-image">
                    {item.product.imageSrc && (
                      <Image
                        src={item.product.imageSrc}
                        alt={item.product.imageAlt}
                        fill
                        sizes="72px"
                        unoptimized
                      />
                    )}
                  </div>
                  <div className="summary-copy">
                    <h3>{item.product.name}</h3>
                    <div className="checkout-quantity" aria-label="Quantity">
                      <button type="button" onClick={() => updateQuantity(item.productId, item.quantity - 1)} aria-label={`Decrease ${item.product.name} quantity`}>
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button type="button" onClick={() => updateQuantity(item.productId, item.quantity + 1)} disabled={item.quantity >= item.product.stockQuantity} aria-label={`Increase ${item.product.name} quantity`}>
                        +
                      </button>
                    </div>
                  </div>
                  <strong>{formatPrice(item.product.priceCents * item.quantity, item.product.currency)}</strong>
                </article>
              ))}
            </div>
            <div className="summary-totals">
              <div>
                <span>Subtotal</span>
                <strong>{formatPrice(subtotal, currency)}</strong>
              </div>
              <div>
                <span>Delivery</span>
                <strong>{deliveryCost === 0 ? "Free" : formatPrice(deliveryCost, currency)}</strong>
              </div>
              <div className="summary-total">
                <span>Total</span>
                <strong>{formatPrice(total, currency)}</strong>
              </div>
            </div>
          </aside>
        </div>
      )}
    </main>
  );
}
