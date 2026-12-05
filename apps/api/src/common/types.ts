/** Authenticated caller, resolved on every request from the access token (never trusted from the token itself). */
export interface Principal {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phone: string | null;
  locale: string;
  roleId: string;
  roleKey: string;
  roleName: string;
  isStaff: boolean;
  /** Permission keys; contains '*' for SUPER_ADMIN. */
  permissions: string[];
}

/** Who did what from where — passed to services so audit entries are complete. */
export interface RequestContext {
  actor: Principal | null;
  ip: string | null;
  userAgent: string | null;
}

export interface Paginated<T> {
  items: T[];
  meta: { page: number; limit: number; total: number; totalPages: number };
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      principal?: Principal;
    }
  }
}
