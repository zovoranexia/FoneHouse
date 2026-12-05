import { Injectable, NotFoundException } from '@nestjs/common';
import type { Principal } from '../../common/types';
import { PrismaService } from '../../prisma/prisma.service';
import { DETAIL_INCLUDE, type OrderDetail } from './order-view.service';

const digits = (s: string) => s.replace(/\D/g, '');

/** Does `contact` (an e-mail address or a phone number) belong to this order? */
export function matchesContact(order: { customerEmail: string; customerPhone: string }, contact: string): boolean {
  const c = contact.trim();
  if (c.includes('@')) return c.toLowerCase() === order.customerEmail.toLowerCase();
  const a = digits(c);
  const b = digits(order.customerPhone);
  if (a.length < 7 || b.length < 7) return false;
  // Tolerate country-code differences: +670 7700 0000 vs 77000000
  return a === b || a.endsWith(b) || b.endsWith(a);
}

/**
 * Who may see or act on an order: its signed-in owner, or anyone who knows the order number AND the e-mail or phone
 * used at checkout. Every failure is the same generic 404, so the endpoint cannot be used to discover order numbers.
 */
@Injectable()
export class OrderAccessService {
  constructor(private readonly prisma: PrismaService) {}

  async find(orderNumber: string, contact: string | undefined, principal: Principal | undefined): Promise<OrderDetail> {
    const order = await this.prisma.order.findUnique({ where: { orderNumber: orderNumber.trim().toUpperCase() }, include: DETAIL_INCLUDE });
    const owner = !!principal && !!order?.userId && order.userId === principal.id;
    const proven = !!order && !!contact && matchesContact(order, contact);
    if (!order || (!owner && !proven)) throw new NotFoundException('We could not find an order matching those details');
    return order;
  }
}
