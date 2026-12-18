const { z } = require('zod');

const createGatePass = z.object({
  body: z
    .object({
      reason: z.string().min(5, 'Reason must be at least 5 characters'),
      out_date: z.string().datetime({ message: 'out_date must be a valid ISO datetime' }),
      return_date: z.string().datetime({ message: 'return_date must be a valid ISO datetime' }),
    })
    .refine((data) => new Date(data.return_date) > new Date(data.out_date), {
      message: 'Expected return time must be after out time',
      path: ['return_date'],
    }),
});

const updateGatePassStatus = z.object({
  body: z
    .object({
      status: z.enum([
        'PENDING_MENTOR',
        'PENDING_HOD',
        'PENDING_WARDEN',
        'APPROVED',
        'REJECTED',
        'EXITED',
        'RETURNED',
        'EXPIRED',
        'OVERDUE',
      ]),
      rejection_reason: z.string().optional(),
    })
    .refine(
      (data) => data.status !== 'REJECTED' || (data.rejection_reason && data.rejection_reason.trim().length >= 3),
      {
        message: 'A rejection reason (at least 3 characters) is required when rejecting an outpass',
        path: ['rejection_reason'],
      }
    ),
});

const verifyQr = z.object({
  body: z.object({
    qr_payload: z.string().min(1, 'QR payload is required'),
  }),
});

const updateTimings = z.object({
  body: z
    .object({
      out_date: z.string().datetime({ message: 'out_date must be a valid ISO datetime' }),
      return_date: z.string().datetime({ message: 'return_date must be a valid ISO datetime' }),
      reason: z.string().min(3, 'Modification reason is required').optional(),
    })
    .refine((data) => new Date(data.return_date) > new Date(data.out_date), {
      message: 'Expected return time must be after out time',
      path: ['return_date'],
    }),
});

module.exports = {
  createGatePass,
  updateGatePassStatus,
  verifyQr,
  updateTimings,
};
