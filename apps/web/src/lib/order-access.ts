'use client';

/**
 * Guests prove ownership of an order with its number plus the e-mail or phone used at checkout. That contact is kept in
 * sessionStorage (this tab only, gone when it closes) instead of the URL, so it never reaches server logs or history.
 */
export const ORDER_CONTACT_EVENT = 'fonehaus:order-contact';
const key = (orderNumber: string) => `fonehaus_order_contact:${orderNumber.toUpperCase()}`;

export function rememberOrderContact(orderNumber: string, contact: string): void {
  try {
    sessionStorage.setItem(key(orderNumber), contact);
  } catch {
    /* private mode: the user will be asked again */
  }
  // The order page may already be open (same URL, so nothing remounts): tell it to read the contact again.
  window.dispatchEvent(new Event(ORDER_CONTACT_EVENT));
}

export function recallOrderContact(orderNumber: string): string | null {
  try {
    return sessionStorage.getItem(key(orderNumber));
  } catch {
    return null;
  }
}

export function forgetOrderContact(orderNumber: string): void {
  try {
    sessionStorage.removeItem(key(orderNumber));
  } catch {
    /* ignore */
  }
}
