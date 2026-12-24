import { z } from 'zod';
import { userRepository } from '../repositories/userRepository.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound, unauthorized } from '../utils/ApiError.js';
import { env } from '../config/env.js';

export const getDemoConfig = asyncHandler(async (_req, res) => {
  sendSuccess(res, {
    data: {
      enabled: env.demoAuthEnabled,
      requiresAccessKey: Boolean(env.demoAccessKey),
      prototype: true
    }
  });
});

export const demoLoginSchema = z.object({
  body: z.object({
    email: z.string().trim().email('A valid sample email is required')
  })
});

/** Lists fictional demo profiles so evaluators can switch roles without passwords. */
export const listDemoUsers = asyncHandler(async (_req, res) => {
  const users = await userRepository.list();
  sendSuccess(res, {
    data: users.map(({ id, name, email, role, area }) => ({ id, name, email, role, area })),
    meta: { note: 'Sample profiles only — no real accounts or passwords.' }
  });
});

export const demoLogin = asyncHandler(async (req, res) => {
  const user = await userRepository.findByEmail(req.validated.body.email);
  if (!user) throw notFound('Sample profile not found');
  if (!user.isActive) throw unauthorized('This sample profile is inactive');

  const demoToken = sessionRepository.create(user.id);
  sendSuccess(res, {
    message: `Signed in as ${user.name} (simulated demo session)`,
    data: { demoToken, user }
  });
});

export const getMe = asyncHandler(async (req, res) => {
  sendSuccess(res, { data: req.demoUser });
});

export const demoLogout = asyncHandler(async (req, res) => {
  sessionRepository.revoke(req.demoToken);
  sendSuccess(res, { message: 'Demo session ended' });
});
