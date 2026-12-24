/**
 * Prototype-only checkout values. Delivery fees are clearly labelled demo values
 * and all payment options are simulated — no gateway or credentials are used.
 */
export const CHECKOUT_CONFIG = Object.freeze({
  currency: 'GHS',
  deliveryFeeGhs: 12.0,
  pickupFeeGhs: 0,
  maxQuantityPerItem: 20,
  maxItemsPerOrder: 30,
  prototypeNotice:
    'Prototype checkout: fictional sample data only. No real payment is processed and no real customer information should be entered.',
  sampleDeliveryAreas: [
    'Adum, Kumasi',
    'Bantama, Kumasi',
    'Asokwa, Kumasi',
    'Suame, Kumasi',
    'Nhyiaeso, Kumasi',
    'Ahodwo, Kumasi',
    'Tanokesie, Kumasi'
  ],
  paymentMethods: [
    {
      id: 'momo_mtn_simulated',
      label: 'MTN MoMo (Simulated)',
      description: 'Demo prompt only — no mobile money request is sent.'
    },
    {
      id: 'momo_telecel_simulated',
      label: 'Telecel Cash (Simulated)',
      description: 'Demo prompt only — no mobile money request is sent.'
    },
    {
      id: 'card_simulated',
      label: 'Card (Simulated)',
      description: 'No card number or PIN is collected.'
    },
    {
      id: 'cash_on_delivery_simulated',
      label: 'Cash on Delivery (Simulated)',
      description: 'Marked as simulated pending for the demo.'
    }
  ]
});

export const PAYMENT_METHOD_IDS = CHECKOUT_CONFIG.paymentMethods.map((method) => method.id);
