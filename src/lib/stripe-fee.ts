/** Total con la comisión de Stripe, igual que lo cobra el checkout. */
export function totalWithStripeFee(
  amount: number,
  settings?: { stripePercentage: string; stripeFixedFee: number } | null,
) {
  const percent = parseFloat(settings?.stripePercentage || "3.6") / 100;
  const fixedFee = settings?.stripeFixedFee || 3;
  return Math.ceil(amount * (1 + percent) + fixedFee);
}
