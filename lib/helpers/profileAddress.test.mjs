import { expect, test } from 'bun:test';
import { cleanPostalCode, cleanZipCode, diffLabels, findAddressProblem, readProfileAddresses } from './profileAddress.ts';

test('reads the address list as the API sends it', () => {
  expect(readProfileAddresses([
    { id: 'a', Address: '1 Main St', city: 'Arima', postalCode: '', zipCode: '12345', settings: [{ id: 'a:home', setAs: 'home' }, null] },
    { Address: 'no id' },
  ])).toEqual([{ id: 'a', street: '1 Main St', city: 'Arima', postalCode: '', zipCode: '12345', labels: ['home'] }]);
  expect(readProfileAddresses(undefined)).toEqual([]);
});

test('street and city are required and a ZIP code has 5 or 9 digits', () => {
  const address = { street: '1 Main St', city: 'Arima', postalCode: '', zipCode: '', labels: [] };
  expect(findAddressProblem(address)).toBe('');
  expect(findAddressProblem({ ...address, city: ' ' })).toContain('required');
  expect(findAddressProblem({ ...address, zipCode: '123' })).toContain('5 or 9');
  expect(findAddressProblem({ ...address, zipCode: '123456789' })).toBe('');
});

test('codes keep only allowed characters', () => {
  expect(cleanPostalCode('SW1A 1AA!')).toBe('SW1A 1AA');
  expect(cleanZipCode('12345-6789000')).toBe('123456789');
});

test('only changed labels are sent', () => {
  expect(diffLabels(['home', 'work'], ['work', 'billing'])).toEqual({ added: ['billing'], removed: ['home'] });
});
