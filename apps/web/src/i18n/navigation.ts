import { createNavigation } from 'next-intl/navigation';
import { routing } from './routing';

/** Locale-aware Link / redirect / useRouter / usePathname — always use these instead of next/link and next/navigation. */
export const { Link, redirect, usePathname, useRouter, getPathname } = createNavigation(routing);
