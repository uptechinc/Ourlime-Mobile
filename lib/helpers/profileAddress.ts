/** The website's address labels (components/profile/links/abouts/AddressSection.tsx). */
export const ADDRESS_LABELS: { value: string; label: string }[] = [
  { value: 'home', label: 'Home' },
  { value: 'work', label: 'Work' },
  { value: 'business', label: 'Business' },
  { value: 'shipping', label: 'Shipping' },
  { value: 'billing', label: 'Billing' },
];

export type ProfileAddressInput = {
  street: string;
  city: string;
  postalCode: string;
  zipCode: string;
  /** What the address is used as: 'home', 'work', ... */
  labels: string[];
};
export type ProfileAddress = ProfileAddressInput & { id: string };

const readText = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Reads the address list of GET /api/profile/address. */
export function readProfileAddresses(value: unknown): ProfileAddress[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((row: unknown): ProfileAddress[] => {
    if (typeof row !== 'object' || row === null) return [];
    const data = row as Record<string, unknown>;
    const id = readText(data.id);
    if (!id) return [];
    const settings: unknown[] = Array.isArray(data.settings) ? data.settings : [];
    return [{
      id,
      street: readText(data.Address),
      city: readText(data.city),
      postalCode: readText(data.postalCode),
      zipCode: readText(data.zipCode),
      labels: settings.map((setting) => readText((setting as { setAs?: unknown } | null)?.setAs)).filter(Boolean),
    }];
  });
}

export const cleanPostalCode = (value: string): string => value.replace(/[^a-zA-Z0-9 -]/g, '').slice(0, 12);
export const cleanZipCode = (value: string): string => value.replace(/\D/g, '').slice(0, 9);

/** What is wrong with the address, or an empty string. Same rules as the website's form. */
export function findAddressProblem(address: ProfileAddressInput): string {
  if (!address.street.trim() || !address.city.trim()) return 'Street address and city are required.';
  if (address.zipCode && !/^(\d{5}|\d{9})$/.test(address.zipCode)) return 'ZIP code must contain either 5 or 9 digits.';
  return '';
}

/** Which labels to add and remove to get from the saved ones to the chosen ones. */
export function diffLabels(saved: string[], chosen: string[]): { added: string[]; removed: string[] } {
  return { added: chosen.filter((label) => !saved.includes(label)), removed: saved.filter((label) => !chosen.includes(label)) };
}
