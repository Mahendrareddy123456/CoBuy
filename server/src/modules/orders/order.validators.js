import { z } from 'zod';
import { CANCELLATION_REASONS, FULFILLMENT_STATUSES } from '@cobuy/shared';

export const retailerConfirmationSchema = z.object({
  externalRetailerOrderRef: z.string().trim().min(2, 'Retailer order reference is required').max(120),
  notes: z.string().trim().max(500).optional().default(''),
});

export const cancelOrderItemSchema = z.object({
  reasonCode: z.enum(Object.values(CANCELLATION_REASONS)).optional().default(CANCELLATION_REASONS.OTHER),
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(400),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const cancelOrderSchema = z.object({
  reasonCode: z.enum(Object.values(CANCELLATION_REASONS)).optional().default(CANCELLATION_REASONS.OTHER),
  reason: z.string().trim().min(3, 'Cancellation reason is required').max(400),
  idempotencyKey: z.string().trim().min(6).max(120).optional(),
});

export const updateShippingSchema = z.object({
  status: z.enum([
    FULFILLMENT_STATUSES.PROCESSING,
    FULFILLMENT_STATUSES.PACKED,
    FULFILLMENT_STATUSES.SHIPPED,
    FULFILLMENT_STATUSES.OUT_FOR_DELIVERY,
    FULFILLMENT_STATUSES.DELIVERED,
    FULFILLMENT_STATUSES.CANCELLED,
    FULFILLMENT_STATUSES.FAILED,
  ]),
  carrier: z.string().trim().max(80).optional().default(''),
  trackingNumber: z.string().trim().max(100).optional().default(''),
  trackingUrl: z.string().url().optional().or(z.literal('')).default(''),
  note: z.string().trim().max(400).optional().default(''),
});

export const updateTicketSchema = z
  .object({
    status: z.enum([
      FULFILLMENT_STATUSES.TICKET_PENDING,
      FULFILLMENT_STATUSES.TICKET_ISSUED,
      FULFILLMENT_STATUSES.CANCELLED,
      FULFILLMENT_STATUSES.FAILED,
    ]),
    bookingReference: z.string().trim().max(100).optional().default(''),
    cinemaName: z.string().trim().max(120).optional().default(''),
    theaterName: z.string().trim().max(120).optional().default(''),
    showDate: z.coerce.date().optional(),
    showTime: z.string().trim().max(20).optional().default(''),
    seatNumbers: z.array(z.string().trim().min(1).max(20)).max(20).optional().default([]),
    verifiedWithRetailer: z.boolean().optional().default(false),
    note: z.string().trim().max(400).optional().default(''),
  })
  .superRefine((data, ctx) => {
    if (data.status === FULFILLMENT_STATUSES.TICKET_ISSUED) {
      if (!data.verifiedWithRetailer) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['verifiedWithRetailer'],
          message: 'Cannot mark TICKET_ISSUED without verifiedWithRetailer=true',
        });
      }
      if (!data.bookingReference) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['bookingReference'],
          message: 'bookingReference is required before marking TICKET_ISSUED',
        });
      }
    }
  });
