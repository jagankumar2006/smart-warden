const { z } = require('zod');

const updateUser = z.object({
  body: z.object({
    role: z.enum(['STUDENT', 'MENTOR', 'HOD', 'WARDEN', 'SECURITY', 'ADMIN']).optional(),
    department: z.string().nullable().optional(),
    block: z.string().nullable().optional(),
    mentor_id: z.string().nullable().optional(),
  }),
});

const createNamedEntity = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  }),
});

module.exports = {
  updateUser,
  createNamedEntity,
};
