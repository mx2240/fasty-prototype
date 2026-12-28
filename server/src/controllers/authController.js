import { z } from 'zod';
import { userRepository } from '../repositories/userRepository.js';
import { sessionRepository } from '../repositories/sessionRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound, unauthorized } from '../utils/ApiError.js';
import { env } from '../config/env.js';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { badRequest, conflict } from '../utils/ApiError.js';

const scrypt = promisify(scryptCallback);
const passwordHash = async (password) => {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${Buffer.from(derived).toString('hex')}`;
};
const verifyPassword = async (password, encoded) => {
  const [, saltHex, hashHex] = String(encoded || '').split('$');
  if (!saltHex || !hashHex) return false;
  const derived = Buffer.from(await scrypt(password, Buffer.from(saltHex, 'hex'), 64));
  const expected = Buffer.from(hashHex, 'hex');
  return expected.length === derived.length && timingSafeEqual(expected, derived);
};

export const registerSchema = z.object({
  body: z.object({
    name: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(10, 'Password must be at least 10 characters').max(200),
    phone: z.string().trim().min(7, 'Enter a valid phone number').max(30).optional().default(''),
    area: z.string().trim().max(80).optional().default('Kumasi')
  })
});
export const loginSchema = z.object({
  body: z.object({ email: z.string().trim().email('Enter a valid email address'), password: z.string().min(1, 'Enter your password') })
});

export const register = asyncHandler(async (req, res) => {
  const input = req.validated.body;
  try {
    const user = await userRepository.createCustomer({ ...input, passwordHash: await passwordHash(input.password) });
    const token = sessionRepository.createCustomerSession(user.id);
    sendSuccess(res, { statusCode: 201, message: 'Customer account created', data: { token, user } });
  } catch (error) {
    if (error.message === 'EMAIL_EXISTS' || error?.code === 11000) throw conflict('An account with this email already exists');
    throw error;
  }
});

export const login = asyncHandler(async (req, res) => {
  const { email, password } = req.validated.body;
  const user = await userRepository.findByEmailWithPassword(email);
  if (!user || user.role !== 'customer' || !user.passwordHash || !(await verifyPassword(password, user.passwordHash))) {
    throw unauthorized('Invalid email or password');
  }
  const safeUser = await userRepository.findById(user.id || String(user._id));
  sendSuccess(res, { message: 'Signed in successfully', data: { token: sessionRepository.createCustomerSession(safeUser.id), user: safeUser } });
});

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

export const logout = asyncHandler(async (req, res) => {
  sessionRepository.revoke(req.authToken || req.demoToken);
  sendSuccess(res, { message: 'Signed out successfully' });
});
