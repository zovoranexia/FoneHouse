import { ALL_PERMISSION_KEYS, type PermissionKey } from './permissions';

export const ROLE_KEYS = [
  'SUPER_ADMIN',
  'STORE_MANAGER',
  'FINANCE_OFFICER',
  'INVENTORY_STAFF',
  'CONTENT_EDITOR',
  'CUSTOMER',
] as const;
export type RoleKey = (typeof ROLE_KEYS)[number];

export interface SystemRoleDefinition {
  key: RoleKey;
  name: string;
  description: string;
  /** May sign in to /admin. CUSTOMER is storefront-only. */
  isStaff: boolean;
  permissions: readonly PermissionKey[];
}

type CrudResource =
  | 'products'
  | 'categories'
  | 'brands'
  | 'hero_slides'
  | 'flash_sales'
  | 'coupons'
  | 'announcements';

/** The four CRUD permission keys for a resource — type-checked against the catalogue. */
function crud<R extends CrudResource>(resource: R): Array<`${R}:read` | `${R}:create` | `${R}:update` | `${R}:delete`> {
  return [`${resource}:read`, `${resource}:create`, `${resource}:update`, `${resource}:delete`];
}

/**
 * Default permission matrix for the built-in roles.
 *
 * Seeding policy (see prisma/seed/rbac.ts): SUPER_ADMIN is always re-synced to
 * the full catalogue; other system roles receive these defaults only when first
 * created, so edits made in the Role editor survive a re-seed.
 * Set SEED_SYNC_ROLES=true to force-reset them.
 */
export const SYSTEM_ROLES: readonly SystemRoleDefinition[] = [
  {
    key: 'SUPER_ADMIN',
    name: 'Super Admin',
    description: 'Unrestricted system access: roles & permissions, payment gateway configuration and audit logs.',
    isStaff: true,
    permissions: ALL_PERMISSION_KEYS,
  },
  {
    key: 'STORE_MANAGER',
    name: 'Store Manager',
    description: 'Runs the shop: catalog, hero sliders, flash sales, coupons and order management. Cannot verify payments or change gateways.',
    isStaff: true,
    permissions: [
      'dashboard:view',
      'reports:view',
      ...crud('products'),
      ...crud('categories'),
      ...crud('brands'),
      'reviews:read',
      'reviews:moderate',
      'inventory:read',
      'inventory:adjust',
      ...crud('hero_slides'),
      ...crud('flash_sales'),
      ...crud('coupons'),
      ...crud('announcements'),
      'translations:read',
      'translations:update',
      'newsletter:read',
      'newsletter:export',
      'uploads:create',
      'orders:read',
      'orders:update_status',
      'orders:update_fulfillment',
      'orders:cancel',
      'orders:export',
      'users:read',
      'settings:read',
    ],
  },
  {
    key: 'FINANCE_OFFICER',
    name: 'Finance Officer',
    description: 'Verifies payments (bank transfer, T-Pay, Mosan), records cash payments and exports financial reports.',
    isStaff: true,
    permissions: [
      'dashboard:view',
      'reports:view',
      'reports:export',
      'orders:read',
      'orders:export',
      'orders:view_payment_proof',
      'orders:approve_payment',
      'orders:reject_payment',
      'orders:mark_cash_paid',
    ],
  },
  {
    key: 'INVENTORY_STAFF',
    name: 'Inventory Staff',
    description: 'Maintains stock levels and SKUs and updates shipping / pickup fulfilment statuses.',
    isStaff: true,
    permissions: [
      'dashboard:view',
      'products:read',
      'inventory:read',
      'inventory:adjust',
      'orders:read',
      'orders:update_fulfillment',
    ],
  },
  {
    key: 'CONTENT_EDITOR',
    name: 'Content Editor',
    description: 'Manages hero sliders, flash sale banners, announcements and translations. No price, stock or order access.',
    isStaff: true,
    permissions: [
      'dashboard:view',
      ...crud('hero_slides'),
      'flash_sales:read',
      'flash_sales:update',
      ...crud('announcements'),
      'translations:read',
      'translations:update',
      'products:read',
      'categories:read',
      'brands:read',
      'uploads:create',
    ],
  },
  {
    key: 'CUSTOMER',
    name: 'Customer',
    description: 'Standard storefront user. Access to own orders, addresses and wishlist is ownership-based, not permission-based.',
    isStaff: false,
    permissions: [],
  },
];

export function getSystemRole(key: RoleKey): SystemRoleDefinition {
  const role = SYSTEM_ROLES.find((r) => r.key === key);
  if (!role) throw new Error(`Unknown system role: ${key}`);
  return role;
}
