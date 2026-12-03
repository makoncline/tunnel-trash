import type { Metadata } from "next";
import Image from "next/image";
import { Analytics } from "@vercel/analytics/next";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import inventory from "@/lib/inventory.json";
import SizeSelector from "@/components/SizeSelector";
import ProductGallery from "@/components/ProductGallery";
import { env } from "@/env";
import { SITE_ORIGIN } from "@/lib/agent-ready";

const productTitle = "Eisenhower Tee - Tunnel Trash";
const productDescription =
  "The original Tunnel Trash tee from a Front Range skier. Screen printed on a Comfort Colors 100% cotton pocket tee.";
const backImage = "/assets/back_large.png";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_ORIGIN),
  title: productTitle,
  description: productDescription,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    url: "/",
    title: productTitle,
    description: productDescription,
    images: [backImage],
  },
  twitter: {
    card: "summary_large_image",
    title: productTitle,
    description: productDescription,
    images: [backImage],
  },
};

export default function HomePage() {
  const {
    NEXT_PUBLIC_EISENHOWER_PRICE: eisenhowerPrice,
    NEXT_PUBLIC_SHIPPING_PRICE: shippingPrice,
    NEXT_PUBLIC_STRIPE_PAYMENT_LINK: stripePaymentLink,
  } = env;
  const stockTotal = Object.values(inventory).reduce(
    (sum, count) => sum + count,
    0,
  );
  const productImages: Array<{
    src: string;
    alt: string;
    fit?: "contain" | "cover";
  }> = [
    {
      src: backImage,
      alt: "Eisenhower Tee - Back graphic",
      fit: "cover",
    },
    {
      src: "/assets/2.jpeg",
      alt: "Two people wearing Eisenhower Tees, with the back prints visible",
    },
    {
      src: "/assets/1.jpg",
      alt: "One person wearing an Eisenhower Tee, showing the back print",
    },
    {
      src: "/assets/front_large.png",
      alt: "Eisenhower Tee - Front view",
      fit: "cover",
    },
    {
      src: "/assets/female_0.png",
      alt: "Eisenhower Tee - Female model",
      fit: "contain",
    },
    {
      src: "/assets/close_0.png",
      alt: "Eisenhower Tee - Close up",
      fit: "contain",
    },
    {
      src: "/assets/b_0.png",
      alt: "Eisenhower Tee - Back view",
      fit: "contain",
    },
    {
      src: "/assets/w_0.png",
      alt: "Eisenhower Tee - Worn view",
      fit: "contain",
    },
  ];

  const productJsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: productTitle,
    description: productDescription,
    image: productImages.map((image) => `${SITE_ORIGIN}${image.src}`),
    brand: {
      "@type": "Brand",
      name: "Tunnel Trash",
    },
    offers: {
      "@type": "Offer",
      price: eisenhowerPrice,
      priceCurrency: "USD",
      availability:
        stockTotal > 0
          ? "https://schema.org/InStock"
          : "https://schema.org/OutOfStock",
      url: SITE_ORIGIN,
    },
  };

  return (
    <main className="min-h-screen bg-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd).replace(/</g, "\\u003c"),
        }}
      />

      {/* Header */}
      <header className="flex justify-center py-8">
        <Image
          src="/assets/logo-text.png"
          alt="Tunnel Trash Logo"
          width={300}
          height={100}
          priority
        />
      </header>

      <div className="container mx-auto max-w-5xl px-4 py-10">
        <div className="grid gap-10 md:grid-cols-2 md:items-start">
          {/* Product Images */}
          <div>
            <ProductGallery
              images={productImages}
              badgeText={stockTotal > 0 ? `Only ${stockTotal} left` : "Sold out"}
            />
            <p className="mt-3 text-xs text-gray-500">
              Photos 2–3 show real shirts. The other images are renders.
            </p>
          </div>

          {/* Product Details */}
          <div className="text-left">
            <h1 className="mb-2 text-3xl font-semibold">Eisenhower Tee</h1>
            <p className="mb-4 text-sm text-gray-500">
              The original tee from a Front Range skier. It started with an{" "}
              <a
                href="https://www.reddit.com/r/COsnow/comments/1k3o2up/overheard_a_vail_local_brag_about_good_friday_was/"
                target="_blank"
                rel="noopener noreferrer"
                className="text-gray-900 underline"
              >
                r/COsnow post with 1.1k upvotes
              </a>
              .
            </p>
            <div className="mb-4 flex items-baseline gap-2">
              <p className="text-2xl font-semibold">${eisenhowerPrice}</p>
              <p className="text-sm text-gray-500">
                + ${shippingPrice} shipping
              </p>
            </div>

            <SizeSelector
              inventory={inventory}
              paymentLink={stripePaymentLink}
              price={eisenhowerPrice}
            />

            <p className="mb-3 text-xs text-gray-500">
              A gift for the I-70 skier in your life. Ships in 3 business days.
            </p>
            <p className="text-xs text-gray-500">
              Need multiple quantities? Email{" "}
              <a
                href="mailto:makon@hey.com"
                className="text-gray-900 underline"
              >
                makon@hey.com
              </a>
              .
            </p>

            <Accordion
              type="single"
              collapsible
              defaultValue="story"
              className="mt-8 w-full text-left"
            >
              <AccordionItem value="story">
                <AccordionTrigger>The Story</AccordionTrigger>
                <AccordionContent>
                  <p className="mb-2">
                  If you’ve driven from Denver up to the ski resorts, you’ve met the Eisenhower Tunnel — usually at a dead stop. Some locals call the weekend traffic warriors “Tunnel Trash.”
                  </p>
                  <p>
                  The first time I heard it, I laughed and owned it. This shirt is for the Front Range skier who shows up anyway: early alarm, I-70 crawl, and all. If that’s you, you’re in good company.
                  </p>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="product-details">
                <AccordionTrigger>Product Details</AccordionTrigger>
                <AccordionContent>
                  <ul className="space-y-2">
                    <li>
                      • Screen printed on a Comfort Colors 100% cotton pocket
                      tee, 6.1 oz
                    </li>
                    <li>
                      • Pre-shrunk cotton with a soft, broken-in feel
                    </li>
                    <li>
                      •{" "}
                      <a
                        href="https://www.customink.com/items/sizing/175800_lineup/standard.htm"
                        className="text-blue-600 underline"
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Size Guide
                      </a>
                    </li>
                  </ul>
                  <div className="mt-4 border-t pt-4">
                    <h4 className="mb-2 font-medium">Care Instructions</h4>
                    <p>
                      Machine wash cold; hang dry recommended.
                    </p>
                  </div>
                </AccordionContent>
              </AccordionItem>

              <AccordionItem value="shipping-returns">
                <AccordionTrigger>Shipping & Returns</AccordionTrigger>
                <AccordionContent>
                  <h4 className="mb-2 font-medium">In Stock</h4>
                  <p className="mb-3">
                    Shirts are on hand and ship within 3 business days.
                  </p>

                  <div className="mt-4 border-t pt-4">
                    <h4 className="mb-2 font-medium">Shipping Details</h4>
                    <p className="mb-2">
                      Shipping is ${shippingPrice} within the United States.
                    </p>
                    <p className="mb-3">
                      You&apos;ll receive a shipping confirmation and tracking
                      information once your order ships.
                    </p>
                  </div>

                  <div className="mt-4 border-t pt-4">
                    <h4 className="mb-2 font-medium">Returns</h4>
                    <p>
                      We can&apos;t offer returns, but if there&apos;s an issue
                      please email{" "}
                      <a
                        href="mailto:makon@hey.com"
                        className="text-blue-600 underline"
                      >
                        makon@hey.com
                      </a>
                      .
                    </p>
                  </div>
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          </div>
        </div>
      </div>
      <Analytics />
    </main>
  );
}
