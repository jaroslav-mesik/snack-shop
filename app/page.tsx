import { existsSync } from "node:fs";
import { join } from "node:path";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/prisma/db";

function getImageSrc(url: string | undefined, slug: string) {
  if (url?.startsWith("/") || url?.startsWith("http://") || url?.startsWith("https://")) {
    return url;
  }

  if (url) {
    return `/products/${url.replace(/^products\//, "")}`;
  }

  if (!/^[a-z0-9-]+$/.test(slug)) {
    return null;
  }

  const extension = [".webp", ".jpg", ".jpeg", ".png", ".avif"].find((suffix) =>
    existsSync(join(process.cwd(), "public", "products", `${slug}${suffix}`)),
  );

  return extension ? `/products/${slug}${extension}` : null;
}

export default async function Home() {
  await connection();

  const [products, images] = await Promise.all([
    db.orm.public.Product.all(),
    db.orm.public.ProductImage.all(),
  ]);

  const preferredImages = [...images].sort(
    (first, second) =>
      Number(second.isPrimary) - Number(first.isPrimary) ||
      first.sortOrder - second.sortOrder,
  );
  const imageByProductId = new Map<number, (typeof preferredImages)[number]>();

  for (const image of preferredImages) {
    if (!imageByProductId.has(image.productId)) {
      imageByProductId.set(image.productId, image);
    }
  }

  const activeProducts = products.filter((product) => product.active);

  return (
    <main className="shop-shell">
      <header className="shop-header">
        <Link className="wordmark" href="/" aria-label="Snack Shop home">
          snack<span>shop</span>
        </Link>
        <p className="header-note">A little something for every craving.</p>
      </header>

      <section className="catalog" aria-labelledby="catalog-title">
        <div className="catalog-heading">
          <div>
            <p className="eyebrow">THE SNACK AISLE</p>
            <h1 id="catalog-title">Good things to nibble.</h1>
          </div>
          <p className="product-count">
            {activeProducts.length} {activeProducts.length === 1 ? "treat" : "treats"}
          </p>
        </div>

        {activeProducts.length > 0 ? (
          <div className="product-grid">
            {activeProducts.map((product, index) => {
              const productImage = imageByProductId.get(product.id);
              const imageSrc = getImageSrc(productImage?.url, product.slug);

              return (
                <article className="product-tile" key={product.id}>
                  <div className={`product-image product-image--${index % 4}`}>
                    {imageSrc ? (
                      <Image
                        src={imageSrc}
                        alt={productImage?.alt || product.name}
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
                        {new Intl.NumberFormat("en-US", {
                          style: "currency",
                          currency: product.currency,
                        }).format(product.priceCents / 100)}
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
    </main>
  );
}
