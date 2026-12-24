import { userRepository } from '../repositories/userRepository.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, notFound } from '../utils/ApiError.js';

export const listUsers = asyncHandler(async (req, res) => {
  const { search, role } = req.validated?.query ?? {};
  let users = await userRepository.listAll();

  if (search) {
    const term = search.toLowerCase();
    users = users.filter(
      (u) => u.name.toLowerCase().includes(term) || u.email.toLowerCase().includes(term)
    );
  }
  if (role && role !== 'all') {
    users = users.filter((u) => u.role === role);
  }

  sendSuccess(res, { data: users, meta: { count: users.length } });
});

export const getUser = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const users = await userRepository.listAll();
  const user = users.find((item) => item.id === id || item.email === id);
  if (!user) throw notFound('User not found');
  sendSuccess(res, { data: user });
});

export const updateUser = asyncHandler(async (req, res) => {
  const { id } = req.validated.params;
  const { isActive } = req.validated.body;
  if (isActive === false && req.demoUser && req.demoUser.id === id) {
    throw badRequest('You cannot deactivate your own account');
  }
  const user = await userRepository.update(id, { isActive });
  if (!user) throw notFound('User not found');
  sendSuccess(res, {
    data: user,
    message: isActive === false ? 'User deactivated' : 'User activated'
  });
});
