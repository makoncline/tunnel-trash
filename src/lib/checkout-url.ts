export function checkoutUrl(paymentLink: string, size: string | null) {
  if (!size) return null;

  try {
    const url = new URL(paymentLink);
    if (url.protocol !== "https:") return null;

    url.searchParams.set("client_reference_id", `size_${size}`);
    return url.href;
  } catch {
    return null;
  }
}
