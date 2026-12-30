export const ORDER_STATUS_LABELS = {
  placed: 'Order placed',
  payment_pending: 'Awaiting simulated payment',
  payment_failed: 'Simulated payment failed',
  confirmed: 'Confirmed',
  packing: 'Packing',
  out_for_delivery: 'Out for delivery',
  delivered: 'Delivered',
  cancellation_requested: 'Cancellation requested',
  cancelled: 'Cancelled'
};

export const PAYMENT_STATUS_LABELS = {
  simulated_pending: 'Simulated payment pending',
  simulated_paid: 'Simulated payment successful',
  simulated_failed: 'Simulated payment failed'
};

export function getFulfilmentLifecycle(order = {}) {
  const status = typeof order.status === 'string' ? order.status : '';
  if (!status) return { label: 'Status unavailable', tone: 'neutral', phase: 'unknown', fulfilmentStarted: false };

  const known = {
    placed: { label: 'Order placed', tone: 'brand', phase: 'placed', fulfilmentStarted: false },
    payment_pending: { label: 'Awaiting simulated payment', tone: 'warning', phase: 'payment', fulfilmentStarted: false },
    payment_failed: { label: 'Simulated payment failed', tone: 'error', phase: 'payment_failed', fulfilmentStarted: false },
    confirmed: { label: 'Confirmed', tone: 'brand', phase: 'confirmed', fulfilmentStarted: true },
    packing: { label: 'Packing', tone: 'brand', phase: 'packing', fulfilmentStarted: true },
    out_for_delivery: { label: 'Out for delivery', tone: 'brand', phase: 'delivery', fulfilmentStarted: true },
    delivered: { label: 'Delivered', tone: 'success', phase: 'delivered', fulfilmentStarted: true },
    cancellation_requested: { label: 'Cancellation requested', tone: 'warning', phase: 'cancellation', fulfilmentStarted: false },
    cancelled: { label: 'Cancelled', tone: 'neutral', phase: 'cancelled', fulfilmentStarted: false }
  };

  return known[status] || { label: 'Unknown order status', tone: 'neutral', phase: 'unknown', fulfilmentStarted: false };
}

export function getPaymentLifecycle(payment = {}) {
  const status = typeof payment.status === 'string' ? payment.status : '';
  if (status === 'simulated_pending') {
    return { status, label: PAYMENT_STATUS_LABELS.simulated_pending, tone: 'warning', outcome: 'pending' };
  }
  if (status === 'simulated_paid') {
    return { status, label: PAYMENT_STATUS_LABELS.simulated_paid, tone: 'success', outcome: 'success' };
  }
  if (status === 'simulated_failed') {
    return { status, label: PAYMENT_STATUS_LABELS.simulated_failed, tone: 'error', outcome: 'failure' };
  }
  return { status, label: 'Payment status unavailable', tone: 'neutral', outcome: 'unknown' };
}

export function getCancellationLifecycle(order = {}) {
  const status = order.cancellation?.status || '';
  if (status === 'pending' || order.status === 'cancellation_requested') {
    return { status: 'pending', label: 'Cancellation pending review', tone: 'warning', explanation: 'Your cancellation request is pending review. The order remains active until a decision is made.' };
  }
  if (status === 'approved' || order.status === 'cancelled') {
    return { status: 'approved', label: 'Cancelled', tone: 'neutral', explanation: 'This order was cancelled. Simulated payments are not refunded automatically.' };
  }
  if (status === 'rejected') {
    return { status: 'rejected', label: 'Cancellation request rejected', tone: 'brand', explanation: order.cancellation?.decisionNote || 'The order will continue through its current workflow.' };
  }
  return { status: '', label: '', tone: 'neutral', explanation: '' };
}

export function getCustomerTimeline(order = {}) {
  const payment = getPaymentLifecycle(order.payment);
  const stages = [
    { id: 'placed', title: 'Order placed', detail: 'The demo order was created and saved.', reached: Boolean(order.status) },
    { id: 'confirmed', title: 'Confirmed', detail: 'Payment and fulfilment eligibility were confirmed.', reached: false },
    { id: 'packing', title: 'Packing', detail: 'Warehouse staff are picking and packing the basket.', reached: false },
    { id: 'out_for_delivery', title: 'Out for delivery', detail: 'The manually assigned rider has collected the bags.', reached: false },
    { id: 'delivered', title: 'Delivered', detail: 'Delivery or simulated pickup is complete.', reached: false }
  ];

  if (payment.outcome === 'success') {
    const reachedIds = order.status === 'delivered'
      ? ['placed', 'confirmed', 'packing', 'out_for_delivery', 'delivered']
      : order.status === 'out_for_delivery'
        ? ['placed', 'confirmed', 'packing', 'out_for_delivery']
        : order.status === 'packing'
          ? ['placed', 'confirmed', 'packing']
          : ['placed', 'confirmed'];
    stages.forEach((stage) => { stage.reached = reachedIds.includes(stage.id); });
  } else if (order.status === 'placed' || order.status === 'confirmed') {
    stages[0].reached = true;
  }

  if (order.status === 'cancelled' || order.status === 'cancellation_requested') {
    stages.forEach((stage) => { stage.reached = false; });
    stages[0].reached = true;
  }

  return stages;
}
