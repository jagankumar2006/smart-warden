const { z } = require('zod');

const register = z.object({
  body: z.object({
    name: z.string().min(2, 'Name must be at least 2 characters'),
    email: z.string().email('Invalid email format'),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    role: z.enum(['STUDENT', 'HOD', 'WARDEN', 'SECURITY', 'ADMIN']).optional(),
    department: z.string().optional(),
    hostel_block: z.string().optional(),
  }),
});

const login = z.object({
  body: z.object({
    email: z.string().email('Invalid email format'),
    password: z.string().min(1, 'Password is required'),
  }),
});

const updateProfile = z.object({
  body: z.object({
    phone_number: z.string().optional(),
    emergency_contact: z.string().optional(),
  }),
});

const updatePassword = z.object({
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(6, 'New password must be at least 6 characters'),
  }),
});

const createAccount = z.object({
  body: z
    .object({
      name: z.string().min(2, 'Name must be at least 2 characters'),
      email: z.string().email('Invalid email format'),
      password: z.string().min(6, 'Password must be at least 6 characters'),
      role: z.enum(['STUDENT', 'MENTOR', 'HOD', 'WARDEN', 'SECURITY']),
      department: z.string().optional(),
      hostel_block: z.string().optional(),
      date_of_birth: z.string().optional(),
      phone_number: z.string().optional(),
      parent_mobile_1: z.string().optional(),
      parent_mobile_2: z.string().optional(),
    })
    .refine(
      (data) =>
        data.role !== 'STUDENT' ||
        (data.parent_mobile_1 && data.parent_mobile_1.replace(/\D/g, '').length >= 10),
      {
        message: 'Parent Mobile Number 1 (min 10 digits) is mandatory for students',
        path: ['parent_mobile_1'],
      }
    ),
});

const deviceToken = z.object({
  body: z.object({
    token: z.string().min(8, 'Valid device token is required'),
    platform: z.enum(['web', 'android', 'ios']).optional(),
    subscription_json: z.string().optional(),
  }),
});

const forgotPassword = z.object({
  body: z.object({
    email: z.string().email('Invalid email format'),
  }),
});

const resetPassword = z.object({
  params: z.object({
    token: z.string().min(10, 'Invalid reset token'),
  }),
  body: z.object({
    newPassword: z.string().min(6, 'Password must be at least 6 characters'),
  }),
});

module.exports = {
  register,
  createAccount,
  deviceToken,
  login,
  forgotPassword,
  resetPassword,
  updateProfile,
  updatePassword,
};
