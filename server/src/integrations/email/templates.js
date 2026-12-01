export function passwordResetEmail({ to, name, resetUrl, expiresInMinutes }) {
  return {
    to,
    subject: 'Reset your password',
    text: [
      `Hi ${name},`,
      '',
      'We received a request to reset your password. Open this link to choose a new one:',
      resetUrl,
      '',
      `The link expires in ${expiresInMinutes} minutes and can be used once.`,
      "If you didn't ask for this, you can ignore this email — your password won't change.",
    ].join('\n'),
  };
}

const peso = (centavos) =>
  `₱${Math.trunc(centavos / 100).toLocaleString('en-PH')}.${String(centavos % 100).padStart(2, '0')}`;

/** Sent after a COD order is placed. Plain text; no payment details. */
export function orderConfirmationEmail({ order, appUrl }) {
  const address = order.shippingAddressSnapshot;
  return {
    to: order.customerSnapshot.email,
    subject: `Order ${order.orderNumber} received`,
    text: [
      `Hi ${order.customerSnapshot.name},`,
      '',
      `Thanks for your order. We've received order ${order.orderNumber}.`,
      '',
      ...order.items.map(
        (item) =>
          `- ${item.productName}${item.variantLabel ? ` (${item.variantLabel})` : ''} × ${item.quantity}: ${peso(item.lineTotalCentavos)}`,
      ),
      '',
      `Subtotal: ${peso(order.subtotalCentavos)}`,
      ...(order.discountCentavos ? [`Discount: −${peso(order.discountCentavos)}`] : []),
      `Shipping: ${peso(order.shippingFeeCentavos)}`,
      `Total: ${peso(order.totalCentavos)}`,
      '',
      order.paymentMethod === 'cod'
        ? `Payment: cash on delivery. Please prepare ${peso(order.totalCentavos)}.`
        : `Payment: paid online${order.paymentChannel ? ` (${order.paymentChannel === 'maya' ? 'Maya' : 'GCash'})` : ''}.`,
      '',
      'Ship to:',
      address.recipientName,
      [address.line1, address.line2].filter(Boolean).join(', '),
      `${address.barangay}, ${address.city}, ${address.province} ${address.postalCode}`,
      '',
      `Track your order: ${appUrl}/account/orders/${order.orderNumber}`,
    ].join('\n'),
  };
}
