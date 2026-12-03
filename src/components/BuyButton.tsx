import { Button } from "@/components/ui/button";
import { checkoutUrl } from "@/lib/checkout-url";

interface BuyButtonProps {
  paymentLink: string;
  size: string | null;
  price: string;
  onMissingSize: () => void;
}

export default function BuyButton({
  paymentLink,
  size,
  price,
  onMissingSize,
}: BuyButtonProps) {
  const href = checkoutUrl(paymentLink, size);
  const label = size ? `Buy size ${size} · $${price}` : "Buy Now";

  return (
    <>
      {href && size ? (
        <Button size="lg" className="w-full" asChild>
          <a href={href}>{label}</a>
        </Button>
      ) : (
        <Button
          size="lg"
          className="w-full"
          type="button"
          disabled={size !== null}
          onClick={onMissingSize}
        >
          {label}
        </Button>
      )}
      {size && href && (
        <p className="mt-2 text-xs text-gray-500">
          You&apos;ll confirm size {size} at checkout.
        </p>
      )}
    </>
  );
}
