import { useState, type FormEvent } from 'react';
import { X, Minus, Plus, Trash2, CheckCircle2 } from 'lucide-react';
import type { CartItem, CheckoutFormData, OrderConfirmation } from '../types/mask';
import {
  calculateOrderTotal,
  calculateShipping,
  calculateSubtotal,
  FABRIC_LABELS,
  FREE_SHIPPING_THRESHOLD,
  validateCheckoutForm,
} from '../utils/pricing';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  onClose: () => void;
  onUpdateQty: (id: string, delta: number) => void;
  onRemoveItem: (id: string) => void;
  onClearCart: () => void;
}

export function CartDrawer({
  open,
  items,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onClearCart,
}: CartDrawerProps) {
  const [form, setForm] = useState<CheckoutFormData>({
    fullName: '',
    email: '',
    address: '',
    city: '',
    postalCode: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<OrderConfirmation | null>(null);

  if (!open) return null;

  const subtotal = calculateSubtotal(items);
  const shipping = calculateShipping(subtotal);
  const total = calculateOrderTotal(subtotal);
  const remainingForFreeShipping = Math.max(0, FREE_SHIPPING_THRESHOLD - subtotal);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validation = validateCheckoutForm(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;

    setSubmitting(true);
    setSubmitError(null);
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: form.fullName.trim(),
          email: form.email.trim(),
          shippingAddress: `${form.address.trim()}, ${form.city.trim()} ${form.postalCode.trim()}`,
          itemsCount: items.reduce((sum, i) => sum + i.quantity, 0),
          subtotal,
          shipping,
          total,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || 'Could not confirm order.');
      }
      const order = (await res.json()) as OrderConfirmation;
      setConfirmation(order);
      onClearCart();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Checkout failed. Please retry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    setConfirmation(null);
    setSubmitError(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      role="dialog"
      aria-modal="true"
      aria-label="Shopping bag and checkout"
    >
      <div className="w-full max-w-md bg-[#FAF9F7] h-full flex flex-col border-l border-black/10 shadow-2xl">
        {/* Header */}
        <div className="px-6 py-4 border-b border-black/8 flex items-center justify-between bg-white">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#141517]">
              {confirmation ? 'Order Confirmed' : 'Your Custom Mask Bag'}
            </h2>
            {!confirmation && (
              <p className="text-xs text-[#5A5D65]">
                {items.length === 0
                  ? 'No custom masks added yet'
                  : remainingForFreeShipping === 0
                  ? 'Free express shipping unlocked'
                  : `Add $${remainingForFreeShipping.toFixed(2)} more for free shipping`}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close bag"
            className="p-2 rounded-lg text-[#5A5D65] hover:text-[#141517] hover:bg-black/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {confirmation ? (
            <div className="py-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#15803D] shrink-0 mt-0.5" />
                <div>
                  <p className="font-display text-xl font-semibold text-[#141517]">
                    Order {confirmation.orderNumber} Confirmed
                  </p>
                  <p className="mt-1 text-xs text-[#5A5D65]">
                    Custom 360° dye-sublimation print queued for production. Receipt sent to{' '}
                    <span className="font-medium text-[#141517]">{confirmation.email}</span>.
                  </p>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-white border border-black/8 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#5A5D65]">Recipient</span>
                  <span className="font-medium text-[#141517]">{confirmation.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#5A5D65]">Ship To</span>
                  <span className="font-medium text-[#141517] text-right max-w-[200px]">
                    {confirmation.shippingAddress}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-black/6">
                  <span className="text-[#5A5D65]">Total Paid</span>
                  <span className="font-mono-tabular font-semibold text-[#141517]">
                    ${confirmation.total.toFixed(2)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleClose}
                className="w-full py-3 rounded-xl bg-[#141517] text-white text-sm font-medium hover:bg-[#272A2E] cursor-pointer"
              >
                Back to Studio
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="py-16 text-center">
              <p className="text-sm font-medium text-[#141517]">Your bag is empty</p>
              <p className="mt-1 text-xs text-[#5A5D65]">
                Upload a photo or select a pattern in the 3D studio, then add your mask to preview checkout.
              </p>
            </div>
          ) : (
            <>
              <ul className="space-y-4">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className="flex gap-3.5 p-3 rounded-xl bg-white border border-black/8"
                  >
                    <img
                      src={item.previewDataUrl}
                      alt={`Custom mask preview for ${item.config.imageName}`}
                      className="w-20 h-20 rounded-lg object-cover bg-[#ECECE8] shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-xs font-semibold text-[#141517] truncate">
                          {item.analysisTitle || item.config.imageName}
                        </p>
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          aria-label={`Remove ${item.config.imageName}`}
                          className="text-[#5A5D65] hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-[11px] text-[#5A5D65]">
                        {FABRIC_LABELS[item.config.fabric].name} · {item.config.size} ·{' '}
                        {item.config.pack === 'three-pack' ? '3-Pack' : 'Single'}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between">
                        <div className="inline-flex items-center border border-black/12 rounded-lg bg-[#FAF9F7]">
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, -1)}
                            aria-label={`Decrease quantity for ${item.config.imageName}`}
                            className="p-1.5 text-[#141517] hover:bg-black/5 cursor-pointer"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="px-2.5 text-xs font-mono-tabular font-medium">
                            {item.quantity}
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateQty(item.id, 1)}
                            aria-label={`Increase quantity for ${item.config.imageName}`}
                            className="p-1.5 text-[#141517] hover:bg-black/5 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                        <span className="font-mono-tabular text-xs font-semibold text-[#141517]">
                          ${(item.unitPrice * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              {/* Totals Summary */}
              <div className="pt-4 border-t border-black/8 space-y-1.5 text-xs">
                <div className="flex justify-between text-[#5A5D65]">
                  <span>Subtotal</span>
                  <span className="font-mono-tabular text-[#141517]">${subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-[#5A5D65]">
                  <span>Shipping</span>
                  <span className="font-mono-tabular text-[#141517]">
                    {shipping === 0 ? 'FREE' : `$${shipping.toFixed(2)}`}
                  </span>
                </div>
                <div className="flex justify-between pt-2 border-t border-black/8 text-sm font-semibold text-[#141517]">
                  <span>Total</span>
                  <span className="font-mono-tabular">${total.toFixed(2)}</span>
                </div>
              </div>

              {/* Checkout Form */}
              <form onSubmit={handleSubmit} className="pt-4 border-t border-black/8 space-y-3" noValidate>
                <h3 className="text-xs font-semibold text-[#141517]">Shipping &amp; Order Confirmation</h3>

                <div>
                  <label htmlFor="checkout-name" className="block text-[11px] font-medium text-[#3B3E45] mb-1">
                    Full Name
                  </label>
                  <input
                    id="checkout-name"
                    type="text"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Jordan Vance"
                    className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs text-[#141517] focus:outline-none focus:border-[#2563EB]"
                  />
                  {errors.fullName && <p className="mt-1 text-[11px] text-[#B91C1C]">{errors.fullName}</p>}
                </div>

                <div>
                  <label htmlFor="checkout-email" className="block text-[11px] font-medium text-[#3B3E45] mb-1">
                    Email for Production Proof
                  </label>
                  <input
                    id="checkout-email"
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    placeholder="jordan@example.com"
                    className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs text-[#141517] focus:outline-none focus:border-[#2563EB]"
                  />
                  {errors.email && <p className="mt-1 text-[11px] text-[#B91C1C]">{errors.email}</p>}
                </div>

                <div>
                  <label htmlFor="checkout-address" className="block text-[11px] font-medium text-[#3B3E45] mb-1">
                    Street Address
                  </label>
                  <input
                    id="checkout-address"
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="412 Mercer St, Apt 4B"
                    className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs text-[#141517] focus:outline-none focus:border-[#2563EB]"
                  />
                  {errors.address && <p className="mt-1 text-[11px] text-[#B91C1C]">{errors.address}</p>}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="checkout-city" className="block text-[11px] font-medium text-[#3B3E45] mb-1">
                      City
                    </label>
                    <input
                      id="checkout-city"
                      type="text"
                      value={form.city}
                      onChange={(e) => setForm({ ...form, city: e.target.value })}
                      placeholder="Seattle"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs text-[#141517] focus:outline-none focus:border-[#2563EB]"
                    />
                    {errors.city && <p className="mt-1 text-[11px] text-[#B91C1C]">{errors.city}</p>}
                  </div>
                  <div>
                    <label htmlFor="checkout-postal" className="block text-[11px] font-medium text-[#3B3E45] mb-1">
                      Postal Code
                    </label>
                    <input
                      id="checkout-postal"
                      type="text"
                      value={form.postalCode}
                      onChange={(e) => setForm({ ...form, postalCode: e.target.value })}
                      placeholder="98109"
                      className="w-full px-3 py-2 rounded-lg bg-white border border-black/15 text-xs text-[#141517] focus:outline-none focus:border-[#2563EB]"
                    />
                    {errors.postalCode && (
                      <p className="mt-1 text-[11px] text-[#B91C1C]">{errors.postalCode}</p>
                    )}
                  </div>
                </div>

                {submitError && (
                  <p className="text-xs text-[#B91C1C]" role="alert">
                    {submitError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
                >
                  {submitting ? 'Confirming Order...' : `Place Custom Order · $${total.toFixed(2)}`}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
