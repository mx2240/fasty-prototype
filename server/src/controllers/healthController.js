import { env } from '../config/env.js';
import { sendSuccess } from '../utils/ApiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';

export const getHealth = asyncHandler(async (_req, res) => {
  sendSuccess(res, {
    message: 'FASTY prototype API is running',
    data: {
      service: 'fasty-api',
      status: 'ok',
      environment: env.nodeEnv,
      databaseMode: env.dbMode,
      simulatedPayments: true,
      sampleDataOnly: true,
      timestamp: new Date().toISOString(),
       implementedModules: ['customer-storefront', 'admin-dashboard', 'warehouse-dashboard', 'rider-dashboard'],
       plannedModules: []
    }
  });
});
