import { PhoneNumberUtil } from 'google-libphonenumber';
import { type } from 'node:os';

// const phoneUtil = PhoneNumberUtil.getInstance();

export function formatUSNumber(phone: string | null | undefined): string | null {
  if (!phone || typeof phone !== 'string') {
    return null; // or throw error if you prefer
  }

  // Step 1: Remove leading '+' if it exists
  if (phone.startsWith('+')) {
    phone = phone.slice(1);
  }

  // Step 2: Remove all non-digit characters
  let digits = phone.replace(/\D/g, '');

  // Step 3: If it's 11 digits, return as-is
  if (digits.length === 11) {
    return digits;
  }

  // Step 4: If it's 10 digits, prefix with '1' and return
  if (digits.length === 10) {
    return `1${digits}`;
  }

  // Step 5: Anything else is invalid
  return null;
}


