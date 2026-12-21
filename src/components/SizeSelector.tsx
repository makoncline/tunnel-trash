"use client";

import { createBrowserAnalyticsTracker } from "@/lib/closed-snow-analytics";
import { CLOSED_SNOW_ORIGIN, denverDateString } from "@/lib/closed-snow-display";
import { useEffect, useRef, useState } from "react";
import BuyButton from "@/components/BuyButton";

const sizeLabels = { S: "S", M: "M", L: "L", XL: "XL", XXL: "2XL" } as const;
const sizes = Object.keys(sizeLabels) as (keyof typeof sizeLabels)[];
type SizeKey = keyof typeof sizeLabels;

interface SizeSelectorProps {
  inventory: Record<SizeKey, number>;
  paymentLink: string;
  price: string;
}

export default function SizeSelector({
  inventory,
  paymentLink,
  price,
}: SizeSelectorProps) {
  const [selectedSize, setSelectedSize] = useState<SizeKey | null>(null);
  const [sizeError, setSizeError] = useState(false);
  const analytics = useRef<ReturnType<typeof createBrowserAnalyticsTracker>>(null);
  useEffect(() => {
    analytics.current ??= createBrowserAnalyticsTracker(
      CLOSED_SNOW_ORIGIN,
      denverDateString(Date.now()),
    );
    return analytics.current?.start();
  }, []);

  const sizeGroup = useRef<HTMLDivElement>(null);

  return (
    <div className="mb-4">
      <div className="mb-2 text-xs font-medium tracking-wide text-gray-500 uppercase">
        Select size
      </div>
      <div
        ref={sizeGroup}
        role="group"
        aria-label="Select size"
        tabIndex={-1}
        className="grid grid-cols-5 gap-2"
      >
        {sizes.map((size) => {
          const remaining = inventory[size];
          const isSoldOut = remaining <= 0;
          const isSelected = selectedSize === size;

          return (
            <button
              key={size}
              type="button"
              onClick={() => {
                analytics.current?.record("shirt_click", `size:${size}`);
                setSelectedSize(size);
                setSizeError(false);
              }}
              disabled={isSoldOut}
              className={[
                "relative flex h-12 items-center justify-center rounded border text-sm font-semibold transition",
                isSoldOut
                  ? "cursor-not-allowed border-gray-200 text-gray-300"
                  : "border-gray-300 text-gray-900 hover:border-gray-900",
                isSelected ? "border-gray-900 ring-1 ring-gray-900" : "",
              ].join(" ")}
              aria-pressed={isSelected}
            >
              <span>{sizeLabels[size]}</span>
              {isSoldOut ? (
                <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <span className="h-px w-10/12 -rotate-12 bg-gray-300" />
                </span>
              ) : (
                <span className="absolute -top-1.5 -right-1.5 rounded-full border border-gray-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-gray-500">
                  {remaining}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-red-700" role="status">
        {sizeError ? "Choose a size first" : ""}
      </p>
      <div className="mt-4">
        <BuyButton
          paymentLink={paymentLink}
          size={selectedSize ? sizeLabels[selectedSize] : null}
          price={price}
          onCheckout={(size) => {
            analytics.current?.record("shirt_click", `checkout:${size}`);
            analytics.current?.flush();
          }}
          onMissingSize={() => {
            setSizeError(true);
            const group = sizeGroup.current;
            const firstSize =
              group?.querySelector<HTMLButtonElement>("button:enabled");
            (firstSize ?? group)?.focus();
          }}
        />
      </div>
    </div>
  );
}
