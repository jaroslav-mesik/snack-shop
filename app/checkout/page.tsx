import { existsSync } from "node:fs";
import { join } from "node:path";
import { connection } from "next/server";
import { db } from "@/prisma/db";
import Checkout, { type CheckoutProduct } from "./checkout";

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

export default async function CheckoutPage() {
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

  const checkoutProducts: CheckoutProduct[] = products
    .filter((product) => product.active)
    .map((product) => {
      const image = imageByProductId.get(product.id);
      return {
        id: product.id,
        name: product.name,
        slug: product.slug,
        priceCents: product.priceCents,
        currency: product.currency,
        stockQuantity: product.stockQuantity,
        imageSrc: getImageSrc(image?.url, product.slug),
        imageAlt: image?.alt || product.name,
        sku: product.sku,
      };
    });

  return (
    <Checkout
      products={checkoutProducts}
      packetaApiKey={
        process.env.PACKETA_API_KEY ||
        process.env.NEXT_PUBLIC_PACKETA_API_KEY ||
        ""
      }
    />
  );
}
