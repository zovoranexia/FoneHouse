/**
 * RBAC permission catalogue.
 *
 * Every permission is a `resource:action` key. The API enforces them with
 * `@Permissions('products:create')` + a global guard; the admin UI uses the
 * same keys to show/hide navigation and buttons. `prisma/seed` upserts this
 * list into the `Permission` table, so adding a permission here and re-seeding
 * is all that is needed to make it assignable from the Role editor.
 */

export interface PermissionDefinition {
  /** `resource:action` */
  key: string;
  /** Section heading in the permission-matrix editor. */
  group: string;
  description: string;
}

function define<const T extends readonly PermissionDefinition[]>(defs: T): T {
  return defs;
}

export const PERMISSION_DEFINITIONS = define([
  // ── Dashboard & reports ───────────────────────────────────────────────
  { key: 'dashboard:view', group: 'Dashboard & Reports', description: 'View the executive overview and KPIs' },
  { key: 'reports:view', group: 'Dashboard & Reports', description: 'View sales and financial reports' },
  { key: 'reports:export', group: 'Dashboard & Reports', description: 'Export sales and financial reports as CSV' },

  // ── Catalog ───────────────────────────────────────────────────────────
  { key: 'products:read', group: 'Catalog', description: 'View products, variants and images (including drafts)' },
  { key: 'products:create', group: 'Catalog', description: 'Create products and variants' },
  { key: 'products:update', group: 'Catalog', description: 'Edit products, prices and variants' },
  { key: 'products:delete', group: 'Catalog', description: 'Archive or delete products' },
  { key: 'categories:read', group: 'Catalog', description: 'View categories' },
  { key: 'categories:create', group: 'Catalog', description: 'Create categories' },
  { key: 'categories:update', group: 'Catalog', description: 'Edit categories' },
  { key: 'categories:delete', group: 'Catalog', description: 'Delete categories' },
  { key: 'brands:read', group: 'Catalog', description: 'View brands' },
  { key: 'brands:create', group: 'Catalog', description: 'Create brands' },
  { key: 'brands:update', group: 'Catalog', description: 'Edit brands' },
  { key: 'brands:delete', group: 'Catalog', description: 'Delete brands' },
  { key: 'reviews:read', group: 'Catalog', description: 'View customer reviews' },
  { key: 'reviews:moderate', group: 'Catalog', description: 'Approve, reject or delete customer reviews' },

  // ── Inventory ─────────────────────────────────────────────────────────
  { key: 'inventory:read', group: 'Inventory', description: 'View stock levels and stock movements' },
  { key: 'inventory:adjust', group: 'Inventory', description: 'Adjust stock levels and edit SKUs' },

  // ── Content & marketing ───────────────────────────────────────────────
  { key: 'hero_slides:read', group: 'Content & Marketing', description: 'View hero slides' },
  { key: 'hero_slides:create', group: 'Content & Marketing', description: 'Create hero slides' },
  { key: 'hero_slides:update', group: 'Content & Marketing', description: 'Edit, reorder and toggle hero slides' },
  { key: 'hero_slides:delete', group: 'Content & Marketing', description: 'Delete hero slides' },
  { key: 'flash_sales:read', group: 'Content & Marketing', description: 'View flash sales' },
  { key: 'flash_sales:create', group: 'Content & Marketing', description: 'Create flash sales' },
  { key: 'flash_sales:update', group: 'Content & Marketing', description: 'Edit flash sale banners, schedules and products' },
  { key: 'flash_sales:delete', group: 'Content & Marketing', description: 'Delete flash sales' },
  { key: 'coupons:read', group: 'Content & Marketing', description: 'View coupons' },
  { key: 'coupons:create', group: 'Content & Marketing', description: 'Create coupons' },
  { key: 'coupons:update', group: 'Content & Marketing', description: 'Edit coupons' },
  { key: 'coupons:delete', group: 'Content & Marketing', description: 'Delete coupons' },
  { key: 'announcements:read', group: 'Content & Marketing', description: 'View store announcements' },
  { key: 'announcements:create', group: 'Content & Marketing', description: 'Create store announcements' },
  { key: 'announcements:update', group: 'Content & Marketing', description: 'Edit store announcements' },
  { key: 'announcements:delete', group: 'Content & Marketing', description: 'Delete store announcements' },
  { key: 'translations:read', group: 'Content & Marketing', description: 'View multilingual content and missing-translation reports' },
  { key: 'translations:update', group: 'Content & Marketing', description: 'Edit translated text on catalog and content (not prices or stock)' },
  { key: 'newsletter:read', group: 'Content & Marketing', description: 'View newsletter subscribers' },
  { key: 'newsletter:export', group: 'Content & Marketing', description: 'Export newsletter subscribers' },
  { key: 'uploads:create', group: 'Content & Marketing', description: 'Upload product images and banners' },

  // ── Orders & payments ─────────────────────────────────────────────────
  { key: 'orders:read', group: 'Orders & Payments', description: 'View orders, invoices and status timelines' },
  { key: 'orders:update_status', group: 'Orders & Payments', description: 'Move orders through the processing workflow' },
  { key: 'orders:update_fulfillment', group: 'Orders & Payments', description: 'Update shipping / pickup fulfilment status and tracking' },
  { key: 'orders:cancel', group: 'Orders & Payments', description: 'Cancel orders and release reserved stock' },
  { key: 'orders:export', group: 'Orders & Payments', description: 'Export orders as CSV' },
  { key: 'orders:view_payment_proof', group: 'Orders & Payments', description: 'Open uploaded payment receipts (bank transfer, T-Pay, Mosan)' },
  { key: 'orders:approve_payment', group: 'Orders & Payments', description: 'Approve a submitted payment and mark the order PAID' },
  { key: 'orders:reject_payment', group: 'Orders & Payments', description: 'Reject a submitted payment with a reason' },
  { key: 'orders:mark_cash_paid', group: 'Orders & Payments', description: 'Record an in-person cash payment at the office' },

  // ── Users & access control ────────────────────────────────────────────
  { key: 'users:read', group: 'Users & Access', description: 'View customer and staff accounts' },
  { key: 'users:create', group: 'Users & Access', description: 'Create staff accounts' },
  { key: 'users:update', group: 'Users & Access', description: 'Edit accounts, suspend or reactivate users' },
  { key: 'users:delete', group: 'Users & Access', description: 'Delete (anonymise) user accounts' },
  { key: 'users:manage_roles', group: 'Users & Access', description: 'Assign roles to users' },
  { key: 'roles:read', group: 'Users & Access', description: 'View roles and the permission matrix' },
  { key: 'roles:create', group: 'Users & Access', description: 'Create custom roles' },
  { key: 'roles:update', group: 'Users & Access', description: 'Edit role permissions' },
  { key: 'roles:delete', group: 'Users & Access', description: 'Delete custom roles' },

  // ── System ────────────────────────────────────────────────────────────
  { key: 'settings:read', group: 'System', description: 'View store settings' },
  { key: 'settings:update', group: 'System', description: 'Edit store info, shipping rates, tax and pickup settings' },
  { key: 'settings:manage_payments', group: 'System', description: 'Configure payment gateways, bank accounts, QR codes and credentials' },
  { key: 'audit_logs:read', group: 'System', description: 'View the audit log' },
] as const);

export type PermissionKey = (typeof PERMISSION_DEFINITIONS)[number]['key'];

export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = PERMISSION_DEFINITIONS.map((p) => p.key);

export function isPermissionKey(value: string): value is PermissionKey {
  return (ALL_PERMISSION_KEYS as readonly string[]).includes(value);
}

/** Split `products:create` into `{ resource: 'products', action: 'create' }`. */
export function parsePermissionKey(key: string): { resource: string; action: string } {
  const idx = key.indexOf(':');
  return { resource: key.slice(0, idx), action: key.slice(idx + 1) };
}

/**
 * Check a permission set against a requirement.
 * `required` may be a single key or a list; with a list the user needs ALL of them.
 * Holding `*` (SUPER_ADMIN's effective set) satisfies everything.
 */
export function hasPermission(
  granted: ReadonlySet<string> | readonly string[],
  required: PermissionKey | readonly PermissionKey[],
): boolean {
  const set = granted instanceof Set ? granted : new Set(granted);
  if (set.has('*')) return true;
  const list = typeof required === 'string' ? [required] : required;
  return list.every((key) => set.has(key));
}
