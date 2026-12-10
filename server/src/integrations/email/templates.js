import { formatPHP } from '../../utils/money.js';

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

/** Order status change (shipped, delivered, cancelled, …). Plain text. */
export function orderUpdateEmail({ to, name, order, title, body, appUrl }) {
  return {
    to,
    subject: `${title}: order ${order.orderNumber}`,
    text: [
      `Hi ${name},`,
      '',
      `${title} — order ${order.orderNumber}.`,
      ...(body ? ['', body] : []),
      '',
      `View your order: ${appUrl}/account/orders/${order.orderNumber}`,
    ].join('\n'),
  };
}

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
          `- ${item.productName}${item.variantLabel ? ` (${item.variantLabel})` : ''} × ${item.quantity}: ${formatPHP(item.lineTotalCentavos)}`,
      ),
      '',
      `Subtotal: ${formatPHP(order.subtotalCentavos)}`,
      ...(order.discountCentavos ? [`Discount: −${formatPHP(order.discountCentavos)}`] : []),
      `Shipping: ${formatPHP(order.shippingFeeCentavos)}`,
      `Total: ${formatPHP(order.totalCentavos)}`,
      '',
      order.paymentMethod === 'cod'
        ? `Payment: cash on delivery. Please prepare ${formatPHP(order.totalCentavos)}.`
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
