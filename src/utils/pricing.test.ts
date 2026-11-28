import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateUnitPrice,
  calculateSubtotal,
  calculateShipping,
  calculateOrderTotal,
  validateCheckoutForm,
  FREE_SHIPPING_THRESHOLD,
} from './pricing';

test('calculateUnitPrice applies fabric upcharge and 3-pack discount', () => {
  assert.equal(calculateUnitPrice('upf50-lycra', 'single'), 34);
  assert.equal(calculateUnitPrice('satin-tech', 'single'), 42);
  assert.equal(calculateUnitPrice('upf50-lycra', 'three-pack'), 84);
  assert.equal(calculateUnitPrice('thermal-fleece', 'three-pack'), 99);
});

test('calculateSubtotal, shipping, and order total respect free shipping threshold', () => {
  const singleSubtotal = calculateSubtotal([{ unitPrice: 34, quantity: 1 }]);
  assert.equal(singleSubtotal, 34);
  assert.equal(calculateShipping(singleSubtotal), 7.5);
  assert.equal(calculateOrderTotal(singleSubtotal), 41.5);

  const bundleSubtotal = calculateSubtotal([{ unitPrice: 84, quantity: 1 }]);
  assert.equal(bundleSubtotal >= FREE_SHIPPING_THRESHOLD, true);
  assert.equal(calculateShipping(bundleSubtotal), 0);
  assert.equal(calculateOrderTotal(bundleSubtotal), 84);
});

test('validateCheckoutForm rejects empty fields and passes valid customer input', () => {
  const invalid = validateCheckoutForm({
    fullName: '',
    email: 'bad-email',
    address: '12',
    city: '',
    postalCode: '',
  });
  assert.ok(invalid.fullName);
  assert.ok(invalid.email);
  assert.ok(invalid.address);
  assert.ok(invalid.city);
  assert.ok(invalid.postalCode);

  const valid = validateCheckoutForm({
    fullName: 'Jordan Vance',
    email: 'jordan@example.com',
    address: '412 Mercer St, Apt 4B',
    city: 'Seattle',
    postalCode: '98109',
  });
  assert.deepEqual(valid, {});
});
