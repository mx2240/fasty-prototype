import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  CheckCircle2,
  CreditCard,
  MapPin,
  ShieldAlert,
  ShoppingBag,
  Store,
  Truck
} from 'lucide-react';
import {
  attemptOrderPayment,
  createOrder,
  createPrepaidOrder,
  getCheckoutConfig,
  getOrder,
  getOrderPaymentStatus,
  PREPAID_REQUEST_TIMEOUT_MS
} from '../api/endpoints.js';
import { PromoCodeForm } from '../components/cart/PromoCodeForm.jsx';
import { Alert } from '../components/ui/Alert.jsx';
import { Badge } from '../components/ui/Badge.jsx';
import { Button } from '../components/ui/Button.jsx';
import { Card } from '../components/ui/Card.jsx';
import { Spinner } from '../components/ui/Spinner.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { useTheme } from '../theme/ThemeProvider.jsx';
import { formatGhs } from '../utils/cartMath.js';
import {
  FALLBACK_CHECKOUT_CONFIG,
  FALLBACK_PAYMENT_METHODS,
  createInitialCheckoutForm,
  loadCheckoutConfig,
  updateCheckoutField,
  validateCheckoutForm
} from '../utils/checkoutForm.js';
import { rememberOrder } from '../utils/orderStorage.js';
import { runWithSubmittingState } from '../utils/submissionState.js';
import {
  clearCheckoutRecovery,
  createRecoveryPaymentKey,
  readPaymentRecovery,
  selectCheckoutAttempt,
  storePaymentRecovery,
  updatePaymentRecovery
} from '../utils/paymentRecovery.js';

const PAYMENT_ICONS = {
  momo_mtn_simulated: Banknote,
  momo_telecel_simulated: Banknote,
  card_simulated: CreditCard,
  cash_on_delivery_simulated: Banknote
};

export function CheckoutPage() {
  const navigate = useNavigate();
  const { demoUser, demoToken } = useTheme();
  const { notify } = useToast();
  const {
    lines,
    rawItems,
    isCatalogLoading,
    deliveryFeeGhs,
    deliveryArea,
    setDeliveryArea,
    subtotalGhs,
    clearCart,
    appliedPromo,
    setAppliedPromo
  } = useCart();

  const [config, setConfig] = useState(() => FALLBACK_CHECKOUT_CONFIG);
  const [configError, setConfigError] = useState(null);
  const [configLoading, setConfigLoading] = useState(true);
  const [form, setForm] = useState(() => createInitialCheckoutForm({ demoUser, deliveryArea }));
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [paymentOutcome, setPaymentOutcome] = useState(null);
  const [checkoutIdempotencyKey, setCheckoutIdempotencyKey] = useState('');
  const [checkoutRecoveryPending, setCheckoutRecoveryPending] = useState(false);
  const [selectedPaymentOutcome, setSelectedPaymentOutcome] = useState('');
  const [recoveryOrder, setRecoveryOrder] = useState(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    setConfigLoading(true);

    loadCheckoutConfig(({ signal } = {}) => getCheckoutConfig({ signal }), {
      signal: controller.signal
    })
      .then((result) => {
        if (cancelled) return;
        setConfig(result.config);
        setConfigError(result.error);
      })
      .catch((err) => {
        if (cancelled) return;
        setConfig(FALLBACK_CHECKOUT_CONFIG);
        setConfigError(err?.message || 'Checkout configuration could not be loaded.');
      })
      .finally(() => {
        if (!cancelled) setConfigLoading(false);
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, []);

  useEffect(() => {
    setForm((current) => updateCheckoutField(current, 'deliveryArea', deliveryArea));
  }, [deliveryArea]);

  useEffect(() => {
    if (!demoUser) return;
    setForm((current) => {
      let next = current;
      if (!current.customerName.trim() && typeof demoUser.name === 'string') {
        next = updateCheckoutField(next, 'customerName', demoUser.name.split(' (')[0]);
      }
      if (!current.customerPhone.trim() && typeof demoUser.phone === 'string') {
        next = updateCheckoutField(next, 'customerPhone', demoUser.phone);
      }
      return next;
    });
  }, [demoUser]);

  useEffect(() => {
    const options = config?.paymentMethods?.length
      ? config.paymentMethods
      : FALLBACK_PAYMENT_METHODS;
    setForm((current) =>
      options.some((method) => method.id === current.paymentMethod)
        ? current
        : updateCheckoutField(current, 'paymentMethod', options[0]?.id || '')
    );
  }, [config]);

  useEffect(() => {
    if (!demoUser?.id) return;
    const recovery = readPaymentRecovery(demoUser.id);
    if (!recovery?.checkoutKey) return;

    setCheckoutIdempotencyKey(recovery.checkoutKey);
    if (recovery.phase === 'checkout' && !recovery.orderNumber && recovery.checkoutPayload) {
      setCheckoutRecoveryPending(true);
      const savedPayload = recovery.checkoutPayload;
      setForm((current) => {
        let restored = current;
        for (const field of [
          'customerName',
          'customerPhone',
          'fulfilmentMethod',
          'deliveryArea',
          'deliveryAddress',
          'notes',
          'paymentMethod'
        ]) {
          if (typeof savedPayload[field] === 'string') {
            restored = updateCheckoutField(restored, field, savedPayload[field]);
          }
        }
        return restored;
      });
      if (savedPayload.fulfilmentMethod === 'delivery' && typeof savedPayload.deliveryArea === 'string') {
        setDeliveryArea(savedPayload.deliveryArea);
      }
    }
    if (['pending', 'success', 'failure'].includes(recovery.paymentOutcome)) {
      setSelectedPaymentOutcome(recovery.paymentOutcome);
    }
    if (recovery.paymentUncertain) {
      setPaymentOutcome({ outcome: 'unknown', status: 'unknown' });
    }
    if (recovery.orderNumber) {
      getOrder(recovery.orderNumber, demoToken)
        .then((payload) => {
          const order = payload.data;
          setRecoveryOrder(order);
          updatePaymentRecovery(demoUser.id, {
            stateVersion: Number.isInteger(order?.stateVersion) ? order.stateVersion : recovery.stateVersion,
            phase: order?.payment?.status === 'simulated_pending' ? 'payment' : 'terminal'
          });
          if (order?.payment?.status === 'simulated_paid' || order?.payment?.status === 'simulated_failed') {
            rememberOrder(order.orderNumber);
            clearCheckoutRecovery(demoUser.id, setCheckoutIdempotencyKey);
            setPaymentOutcome({
              outcome: order.payment.status === 'simulated_paid' ? 'success' : 'failure',
              status: order.payment.status
            });
            if (order.payment.status === 'simulated_paid') {
              clearCart();
              navigate(`/orders/${encodeURIComponent(order.orderNumber)}/confirmation`);
            }
          }
        })
        .catch(() => {
          setRecoveryOrder(null);
        });
    }
  }, [demoUser?.id, demoToken]);

  const updateField = (field, value) => {
    setForm((current) => updateCheckoutField(current, field, value));
    setErrors((current) => {
      if (!Object.prototype.hasOwnProperty.call(current, field)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    if (field === 'deliveryArea') setDeliveryArea(value);
  };

  const areas = config?.sampleDeliveryAreas || FALLBACK_CHECKOUT_CONFIG.sampleDeliveryAreas;
  const methods = config?.paymentMethods?.length
    ? config.paymentMethods
    : FALLBACK_PAYMENT_METHODS;
  const fee = form.fulfilmentMethod === 'delivery' ? deliveryFeeGhs : 0;
  const discountGhs = appliedPromo?.discountAmountGhs || 0;
  const total = Math.round((subtotalGhs - discountGhs + fee + Number.EPSILON) * 100) / 100;

  const validate = () => validateCheckoutForm({ form, lines, paymentMethods: methods });

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) return;
    setSubmitError(null);
    setPaymentOutcome(null);

    if (!selectedPaymentOutcome) {
      setSubmitError('Choose a simulated payment outcome before placing the demo order.');
      return;
    }

    const existingOrderNumber = readPaymentRecovery(demoUser?.id)?.orderNumber;
    if (!existingOrderNumber) {
      const nextErrors = validate();
      setErrors(nextErrors);
      if (Object.keys(nextErrors).length > 0) {
        setSubmitError('Please correct the highlighted fields before placing your demo order.');
        return;
      }
    }


    try {
      await runWithSubmittingState(async () => {
        const payload = {
          customerName: form.customerName.trim(),
          customerPhone: form.customerPhone.trim(),
          fulfilmentMethod: form.fulfilmentMethod,
          deliveryArea: form.fulfilmentMethod === 'delivery' ? form.deliveryArea : '',
          deliveryAddress: form.fulfilmentMethod === 'delivery' ? form.deliveryAddress.trim() : '',
          notes: form.notes.trim(),
          paymentMethod: form.paymentMethod,
          items: lines.map(({ product, quantity }) => ({ productId: product.id, quantity })),
          ...(appliedPromo?.code ? { promoCode: appliedPromo.code } : {})
        };

        if (form.paymentMethod === 'cash_on_delivery_simulated') {
          const result = await createOrder({ ...payload, ...(demoToken ? { demoToken } : {}) });
          clearCart();
          rememberOrder(result.data.orderNumber);
          notify('Legacy simulated COD order placed', 'success');
          navigate(`/orders/${encodeURIComponent(result.data.orderNumber)}/confirmation`);
          return;
        }

        if (!demoToken || demoUser?.role !== 'customer') {
          setSubmitError('Select the Demo Customer profile before using prepaid simulated checkout.');
          return;
        }

        const existingRecovery = readPaymentRecovery(demoUser.id);
        const checkoutAttempt = selectCheckoutAttempt({
          checkoutIdempotencyKey,
          recovery: existingRecovery,
          payload
        });
        const prepaidPayload = checkoutAttempt.payload;
        const stableCheckoutKey = checkoutAttempt.key;
        setCheckoutIdempotencyKey(stableCheckoutKey);
        setCheckoutRecoveryPending(!existingRecovery?.orderNumber);
        storePaymentRecovery(demoUser.id, {
          checkoutKey: stableCheckoutKey,
          checkoutPayload: existingRecovery?.orderNumber ? null : prepaidPayload,
          orderNumber: existingRecovery?.orderNumber || '',
          paymentKey: existingRecovery?.paymentKey || createRecoveryPaymentKey(stableCheckoutKey),
          paymentOutcome: existingRecovery?.paymentOutcome || '',
          paymentUncertain: existingRecovery?.paymentUncertain === true,
          stateVersion: existingRecovery?.stateVersion ?? null,
          phase: 'checkout'
        });

        let order;
        if (existingRecovery?.orderNumber) {
          const existing = await getOrder(existingRecovery.orderNumber, demoToken, {
            timeoutMs: PREPAID_REQUEST_TIMEOUT_MS
          });
          order = existing.data;
        } else {
          let checkout;
          try {
            checkout = await createPrepaidOrder(
              { ...prepaidPayload, idempotencyKey: stableCheckoutKey },
              demoToken,
              stableCheckoutKey
            );
          } catch (checkoutError) {
            if (checkoutError.name === 'ApiTimeoutError') {
              setSubmitError('Checkout timed out. The order may have been created, so no new order was started. Retry to check the same checkout request using its saved recovery key.');
              return;
            }
            throw checkoutError;
          }
          order = checkout.data;
          updatePaymentRecovery(demoUser.id, {
            checkoutPayload: null,
            orderNumber: order.orderNumber,
            paymentKey: createRecoveryPaymentKey(stableCheckoutKey),
            stateVersion: Number.isInteger(order.stateVersion) ? order.stateVersion : null,
            phase: 'payment'
          });
          setCheckoutRecoveryPending(false);
          rememberOrder(order.orderNumber);
        }

        if (order.payment?.method && methods.some((method) => method.id === order.payment.method)) {
          setForm((current) => updateCheckoutField(current, 'paymentMethod', order.payment.method));
        }

        if (order.payment?.status === 'simulated_paid' || order.payment?.status === 'simulated_failed') {
          clearCheckoutRecovery(demoUser.id, setCheckoutIdempotencyKey);
          setRecoveryOrder(order);
          setPaymentOutcome({
            outcome: order.payment.status === 'simulated_paid' ? 'success' : 'failure',
            status: order.payment.status
          });
          if (order.payment.status === 'simulated_paid') {
            clearCart();
            navigate(`/orders/${encodeURIComponent(order.orderNumber)}/confirmation`);
          }
          return;
        }
        const currentRecovery = readPaymentRecovery(demoUser.id);
        const resolvingPendingAttempt = (
          Boolean(order.payment?.currentAttemptId)
          || order.payment?.status === 'simulated_pending'
        )
          && selectedPaymentOutcome !== 'pending'
          && selectedPaymentOutcome !== currentRecovery?.paymentOutcome;
        const paymentKey = resolvingPendingAttempt
          ? createRecoveryPaymentKey(stableCheckoutKey, `resolve-${selectedPaymentOutcome}`)
          : currentRecovery?.paymentKey || createRecoveryPaymentKey(stableCheckoutKey);


        updatePaymentRecovery(demoUser.id, {
          orderNumber: order.orderNumber,
          paymentKey,
          paymentOutcome: selectedPaymentOutcome,
          stateVersion: Number.isInteger(order.stateVersion) ? order.stateVersion : null,
          phase: 'payment'
        });

        let payment;
        try {
          payment = await attemptOrderPayment(
            order.orderNumber,
            {
              outcome: selectedPaymentOutcome,
              paymentMethod: order.payment?.method || form.paymentMethod,
              expectedStateVersion: order.stateVersion
            },
            demoToken,
            paymentKey,
            { timeoutMs: PREPAID_REQUEST_TIMEOUT_MS }
          );
        } catch (paymentError) {
          const details = Array.isArray(paymentError.details)
            ? ` (${paymentError.details.map((item) => item.message).join('; ')})`
            : '';
          const paymentResultUnknown = paymentError.name === 'ApiTimeoutError'
            || paymentError.status === 0
            || paymentError.name === 'AbortError';
          setSubmitError(paymentError.name === 'ApiTimeoutError'
            ? `Payment timed out. The server may have completed it. Order ${order.orderNumber} and its recovery key are saved; retry the same selected outcome to safely recover this order.`
            : `${paymentError.message}${details}`);
          updatePaymentRecovery(demoUser.id, {
            orderNumber: order.orderNumber,
            paymentKey,
            paymentOutcome: selectedPaymentOutcome,
            paymentUncertain: paymentResultUnknown,
            stateVersion: Number.isInteger(order.stateVersion) ? order.stateVersion : null,
            phase: 'payment'
          });
          setPaymentOutcome(paymentResultUnknown
            ? { outcome: 'unknown', status: 'unknown' }
            : { outcome: 'pending', status: 'simulated_pending' });
          setRecoveryOrder(order);
          return;
        }

        const status = payment.data?.status;
        updatePaymentRecovery(demoUser.id, {
          orderNumber: order.orderNumber,
          paymentKey,
          paymentOutcome: selectedPaymentOutcome,
          paymentUncertain: false,
          stateVersion: Number.isInteger(order.stateVersion) ? order.stateVersion : null,
          phase: 'payment'
        });
        setPaymentOutcome({
          outcome: status === 'simulated_paid' ? 'success' : status === 'simulated_pending' ? 'pending' : 'failure',
          status
        });

        if (status === 'simulated_paid') {
          clearCart();
          rememberOrder(order.orderNumber);
          clearCheckoutRecovery(demoUser.id, setCheckoutIdempotencyKey);
          notify('Simulated payment successful', 'success');
          navigate(`/orders/${encodeURIComponent(order.orderNumber)}/confirmation`);
        } else if (status === 'simulated_pending') {
          setRecoveryOrder(order);
          updatePaymentRecovery(demoUser.id, {
            orderNumber: order.orderNumber,
            paymentKey,
            paymentOutcome: selectedPaymentOutcome,
            paymentUncertain: false,
            stateVersion: Number.isInteger(order.stateVersion) ? order.stateVersion : null,
            phase: 'payment'
          });
          const statusResult = await getOrderPaymentStatus(order.orderNumber, demoToken, {
            timeoutMs: PREPAID_REQUEST_TIMEOUT_MS
          });
          setPaymentOutcome({ outcome: 'pending', status: statusResult.data?.status || 'simulated_pending' });
        } else if (status === 'simulated_failed') {
          rememberOrder(order.orderNumber);
          clearCheckoutRecovery(demoUser.id, setCheckoutIdempotencyKey);
          notify('Simulated payment failed', 'error');
          setRecoveryOrder(order);
        }
      }, setIsSubmitting);
    } catch (err) {
      const details = Array.isArray(err.details)
        ? ` (${err.details.map((item) => item.message).join('; ')})`
        : '';
      setSubmitError(`${err.message}${details}`);
    }
  };

  if (!isCatalogLoading && rawItems.length === 0 && lines.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <Card className="p-10 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-soft text-brand">
            <ShoppingBag className="h-7 w-7" aria-hidden="true" />
          </span>
          <h1 className="mt-5 text-2xl font-extrabold text-ink">Nothing to check out yet</h1>
          <p className="mt-2 text-sm text-ink-muted">
            Add sample groceries to your basket before starting the demo checkout.
          </p>
          <Link to="/shop" className="mt-6 inline-block">
            <Button>
              Browse groceries
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      <Link to="/cart" className="inline-flex items-center gap-1.5 text-xs font-bold text-ink-muted hover:text-brand-dark">
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        Back to basket
      </Link>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Badge tone="brand">Prototype checkout</Badge>
          <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
            Demo checkout
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Fictional details only · all prices and totals are recalculated by the API.
          </p>
        </div>
        <Badge tone="warning">
          <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
          Simulated payments · no real charge
        </Badge>
      </div>

      <Alert tone="info" title="Prototype notice" className="mt-5">
        {config?.prototypeNotice ||
          'Fictional sample data only. Do not enter real customer information or payment credentials.'}
      </Alert>

      {checkoutRecoveryPending && (
        <Alert tone="info" title="Checkout response not confirmed" className="mt-4" data-testid="checkout-recovery">
          This checkout may already have created an order. Retrying will reuse the saved request and checkout key; do not change the order details before retrying.
        </Alert>
      )}

      {recoveryOrder && recoveryOrder.payment?.status === 'simulated_pending' && (
        <Alert tone="info" title="Recovered simulated payment" className="mt-4" data-testid="payment-recovery">
          Existing order <span className="font-mono font-bold">{recoveryOrder.orderNumber}</span> is pending.
          The persisted status is <strong>simulated_pending</strong>. Its reservation remains active and fulfilment has not started.
          Select an explicit success or failure outcome below to resolve it.
        </Alert>
      )}

      {paymentOutcome && (
        <Alert
          tone={paymentOutcome.outcome === 'success'
            ? 'success'
            : paymentOutcome.outcome === 'pending' || paymentOutcome.outcome === 'unknown'
              ? 'info'
              : 'error'}
          title="Simulated payment outcome"
          className="mt-4"
        >
          {paymentOutcome.outcome === 'pending' && 'The simulated payment is pending. No fulfilment is started until an explicit successful or failed outcome is received.'}
          {paymentOutcome.outcome === 'unknown' && 'The payment response was not received. The server may have completed the request; no failure is assumed. Your order and idempotency key are saved. Select the same outcome and retry to safely recover this order.'}
          {paymentOutcome.outcome === 'failure' && 'The simulated payment failed. The server released the inventory reservation and fulfilment cannot proceed.'}
          {paymentOutcome.outcome === 'success' && 'The simulated payment succeeded. No real transaction occurred.'}
        </Alert>
      )}

      {configError && (
        <Alert tone="error" title="Checkout options could not be refreshed" className="mt-4">
          {configError} — sample fallback options are shown below.
        </Alert>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-7 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-6">
          {/* Customer info */}
          <Card className="p-6">
            <h2 className="text-lg font-extrabold text-ink">1. Customer information</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Use fictional sample details (for example, the demo customer profile).
            </p>

            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="customerName" className="mb-1.5 block text-xs font-bold text-ink">
                  Customer name <span className="text-brand">*</span>
                </label>
                <input
                  id="customerName"
                  type="text"
                  autoComplete="off"
                  value={form.customerName}
                  onChange={(event) => updateField('customerName', event.target.value)}
                  aria-invalid={Boolean(errors.customerName)}
                  aria-describedby={errors.customerName ? 'customerName-error' : undefined}
                  placeholder="e.g. Kwame Mensah (Sample)"
                  className={`h-11 w-full rounded-xl border bg-surface-alt px-3.5 text-sm text-ink placeholder:text-ink-muted focus:bg-surface-card ${errors.customerName ? 'border-rose-400' : 'border-surface-border focus:border-brand'
                    }`}
                />
                {errors.customerName && <p id="customerName-error" className="mt-1.5 text-xs font-semibold text-rose-700">{errors.customerName}</p>}
              </div>

              <div>
                <label htmlFor="customerPhone" className="mb-1.5 block text-xs font-bold text-ink">
                  Phone number <span className="text-brand">*</span>
                </label>
                <input
                  id="customerPhone"
                  type="tel"
                  autoComplete="off"
                  value={form.customerPhone}
                  onChange={(event) => updateField('customerPhone', event.target.value)}
                  aria-invalid={Boolean(errors.customerPhone)}
                  aria-describedby={errors.customerPhone ? 'customerPhone-error' : 'customerPhone-hint'}
                  placeholder="e.g. 000-000-0000 (sample)"
                  className={`h-11 w-full rounded-xl border bg-surface-alt px-3.5 text-sm text-ink placeholder:text-ink-muted focus:bg-surface-card ${errors.customerPhone ? 'border-rose-400' : 'border-surface-border focus:border-brand'
                    }`}
                />
                {errors.customerPhone ? (
                  <p id="customerPhone-error" className="mt-1.5 text-xs font-semibold text-rose-700">{errors.customerPhone}</p>
                ) : (
                  <p id="customerPhone-hint" className="mt-1.5 text-[11px] text-ink-muted">Fictional number only.</p>
                )}
              </div>
            </div>
          </Card>

          {/* Fulfilment */}
          <Card className="p-6">
            <h2 className="text-lg font-extrabold text-ink">2. Delivery or pickup</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Choose a demo fulfilment option. Sample Kumasi areas only — live coverage is not configured.
            </p>

            <div className="mt-5 grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Fulfilment method">
              {[
                {
                  id: 'delivery',
                  icon: Truck,
                  title: 'Sample delivery',
                  detail: `Demo fee ${formatGhs(deliveryFeeGhs)} · Kumasi sample areas`
                },
                {
                  id: 'pickup',
                  icon: Store,
                  title: 'Sample pickup',
                  detail: 'Demo fee GHS 0.00 · placeholder location'
                }
              ].map(({ id, icon: Icon, title, detail }) => (
                <label
                  key={id}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${form.fulfilmentMethod === id
                    ? 'border-brand bg-brand-soft/60'
                    : 'border-surface-border bg-surface-alt hover:border-brand/50'
                    }`}
                >
                  <input
                    type="radio"
                    name="fulfilmentMethod"
                    value={id}
                    checked={form.fulfilmentMethod === id}
                    onChange={() => updateField('fulfilmentMethod', id)}
                    className="mt-1 accent-brand"
                  />
                  <Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                  <span>
                    <span className="block text-sm font-bold text-ink">{title}</span>
                    <span className="mt-0.5 block text-xs text-ink-muted">{detail}</span>
                  </span>
                </label>
              ))}
            </div>

            {form.fulfilmentMethod === 'delivery' ? (
              <div className="mt-5 grid gap-4">
                <div>
                  <label htmlFor="deliveryArea" className="mb-1.5 block text-xs font-bold text-ink">
                    Sample delivery area <span className="text-brand">*</span>
                  </label>
                  <select
                    id="deliveryArea"
                    value={form.deliveryArea}
                    onChange={(event) => updateField('deliveryArea', event.target.value)}
                    aria-invalid={Boolean(errors.deliveryArea)}
                    className={`h-11 w-full rounded-xl border bg-surface-alt px-3 text-sm font-medium text-ink focus:bg-surface-card ${errors.deliveryArea ? 'border-rose-400' : 'border-surface-border focus:border-brand'
                      }`}
                  >
                    <option value="">Select a sample area</option>
                    {areas.map((area) => (
                      <option key={area} value={area}>{area}</option>
                    ))}
                  </select>
                  {errors.deliveryArea && <p className="mt-1.5 text-xs font-semibold text-rose-700">{errors.deliveryArea}</p>}
                </div>
                <div>
                  <label htmlFor="deliveryAddress" className="mb-1.5 block text-xs font-bold text-ink">
                    Sample delivery address <span className="text-brand">*</span>
                  </label>
                  <textarea
                    id="deliveryAddress"
                    rows={2}
                    value={form.deliveryAddress}
                    onChange={(event) => updateField('deliveryAddress', event.target.value)}
                    aria-invalid={Boolean(errors.deliveryAddress)}
                    aria-describedby={errors.deliveryAddress ? 'deliveryAddress-error' : 'deliveryAddress-hint'}
                    placeholder="e.g. Sample Street, Adum (fictional address)"
                    className={`w-full rounded-xl border bg-surface-alt p-3 text-sm text-ink placeholder:text-ink-muted focus:bg-surface-card ${errors.deliveryAddress ? 'border-rose-400' : 'border-surface-border focus:border-brand'
                      }`}
                  />
                  {errors.deliveryAddress ? (
                    <p id="deliveryAddress-error" className="mt-1.5 text-xs font-semibold text-rose-700">{errors.deliveryAddress}</p>
                  ) : (
                    <p id="deliveryAddress-hint" className="mt-1.5 text-[11px] text-ink-muted">
                      Do not enter a real residential address in this prototype.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-5 flex items-start gap-3 rounded-xl border border-surface-border bg-surface-alt p-4 text-xs text-ink-muted">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                <p>
                  <strong className="text-ink">Sample pickup placeholder:</strong> Adum, Kumasi. This is
                  a fictional collection point for demo purposes only — no real pickup location is configured.
                </p>
              </div>
            )}

            <div className="mt-5">
              <label htmlFor="notes" className="mb-1.5 block text-xs font-bold text-ink">
                Order notes <span className="font-medium text-ink-muted">(optional)</span>
              </label>
              <textarea
                id="notes"
                rows={2}
                maxLength={400}
                value={form.notes}
                onChange={(event) => updateField('notes', event.target.value)}
                placeholder="Any fictional demo notes…"
                className="w-full rounded-xl border border-surface-border bg-surface-alt p-3 text-sm text-ink placeholder:text-ink-muted focus:border-brand focus:bg-surface-card"
              />
            </div>
          </Card>

          {/* Simulated payment */}
          <Card className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold text-ink">3. Simulated payment</h2>
              <Badge tone="warning">Demo only · no credentials</Badge>
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              Select a Ghanaian-market-inspired demo option. No Paystack, mobile money prompt, card
              entry or real transaction takes place.
            </p>

            {configLoading ? (
              <div className="mt-5 flex items-center gap-2 text-sm text-ink-muted">
                <Spinner label="Loading payment options" /> Loading simulated payment options…
              </div>
            ) : (
              <div className="mt-5 space-y-2.5" role="radiogroup" aria-label="Simulated payment method">
                {methods.map((method) => {
                  const Icon = PAYMENT_ICONS[method.id] || Banknote;
                  return (
                    <label
                      key={method.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 transition-colors ${form.paymentMethod === method.id
                        ? 'border-brand bg-brand-soft/60'
                        : 'border-surface-border bg-surface-alt hover:border-brand/50'
                        }`}
                    >
                      <input
                        type="radio"
                        name="paymentMethod"
                        value={method.id}
                        checked={form.paymentMethod === method.id}
                        onChange={() => updateField('paymentMethod', method.id)}
                        className="mt-1 accent-brand"
                      />
                      <Icon className="h-4 w-4 shrink-0 text-brand" aria-hidden="true" />
                      <span>
                        <span className="block text-sm font-bold text-ink">{method.label}</span>
                        <span className="block text-xs text-ink-muted">{method.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            )}

            <fieldset className="mt-5 border-t border-surface-border pt-5" data-testid="simulated-outcome-options">
              <legend className="text-sm font-extrabold text-ink">Simulated payment outcome</legend>
              <p className="mt-1 text-xs text-ink-muted">
                Choose the exact demo result. No outcome is selected automatically.
              </p>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                {[
                  { id: 'success', label: 'Simulate success', detail: 'Confirm this demo order' },
                  { id: 'pending', label: 'Simulate pending', detail: 'Keep it awaiting an outcome' },
                  { id: 'failure', label: 'Simulate failure', detail: 'Release the demo reservation' }
                ].map((outcome) => (
                  <label
                    key={outcome.id}
                    className={`cursor-pointer rounded-xl border p-3 transition-colors ${selectedPaymentOutcome === outcome.id
                      ? 'border-brand bg-brand-soft/60'
                      : 'border-surface-border bg-surface-alt hover:border-brand/50'
                      }`}
                  >
                    <input
                      type="radio"
                      name="simulatedPaymentOutcome"
                      value={outcome.id}
                      checked={selectedPaymentOutcome === outcome.id}
                      onChange={() => setSelectedPaymentOutcome(outcome.id)}
                      className="mr-2 accent-brand"
                    />
                    <span className="text-sm font-bold text-ink">{outcome.label}</span>
                    <span className="mt-1 block pl-5 text-[11px] text-ink-muted">{outcome.detail}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </Card>
        </div>

        {/* Summary */}
        <Card className="h-fit p-6 lg:sticky lg:top-28">
          <h2 className="text-lg font-extrabold text-ink">Checkout summary</h2>
          <p className="mt-1 text-xs text-ink-muted">Prices and totals are confirmed by the API.</p>

          {isCatalogLoading ? (
            <div className="mt-5 flex items-center gap-2 text-sm text-ink-muted">
              <Spinner label="Loading basket" /> Loading basket items…
            </div>
          ) : (
            <ul className="mt-5 divide-y divide-surface-border">
              {lines.map(({ product, quantity, lineTotalGhs }) => (
                <li key={product.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-ink">{product.name}</p>
                    <p className="text-xs text-ink-muted">
                      {quantity} × {formatGhs(product.priceGhs)} · {product.unit}
                    </p>
                  </div>
                  <p className="shrink-0 font-bold tabular-nums text-ink">{formatGhs(lineTotalGhs)}</p>
                </li>
              ))}
            </ul>
          )}

          <PromoCodeForm
            lines={lines}
            fulfilmentMethod={form.fulfilmentMethod}
            appliedPromo={appliedPromo}
            setAppliedPromo={setAppliedPromo}
            notify={notify}
          />

          <dl className="mt-4 space-y-3 border-t border-surface-border pt-4 text-sm">
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">Subtotal</dt>
              <dd className="font-bold tabular-nums text-ink">{formatGhs(subtotalGhs)}</dd>
            </div>
            {discountGhs > 0 && (
              <div className="flex items-center justify-between">
                <dt className="text-ink-muted">Promo discount ({appliedPromo.code})</dt>
                <dd className="font-bold tabular-nums text-emerald-700">-{formatGhs(discountGhs)}</dd>
              </div>
            )}
            <div className="flex items-center justify-between">
              <dt className="text-ink-muted">
                Delivery fee {form.fulfilmentMethod === 'pickup' ? '(pickup)' : '(demo value)'}
              </dt>
              <dd className="font-bold tabular-nums text-ink">{formatGhs(fee)}</dd>
            </div>
            <div className="flex items-center justify-between border-t border-surface-border pt-3">
              <dt className="font-extrabold text-ink">Total</dt>
              <dd className="text-2xl font-extrabold tabular-nums text-brand-dark">{formatGhs(total)}</dd>
            </div>
          </dl>

          {submitError && (
            <Alert tone="error" title="Order could not be placed" className="mt-4">
              {submitError}
            </Alert>
          )}

          <Button type="submit" size="lg" className="mt-5 w-full" disabled={isSubmitting || lines.length === 0}>
            {isSubmitting ? (
              <>
                <Spinner label="Placing order" /> Placing demo order…
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                Place demo order
              </>
            )}
          </Button>

          <p className="mt-4 flex items-start gap-1.5 text-[11px] leading-relaxed text-ink-muted">
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" aria-hidden="true" />
            By placing a demo order you acknowledge this is a prototype: no payment is processed,
            no real customer data should be stored, and no delivery is scheduled.
          </p>
        </Card>
      </form>
    </div>
  );
}
