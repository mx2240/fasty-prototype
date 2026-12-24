import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { env } from './config/env.js';
import { apiPrefix, apiRouter } from './routes/index.js';
import { apiNotFound } from './middleware/notFound.js';
import { errorHandler } from './errors/errorHandler.js';
import { rateLimit } from './middleware/rateLimit.js';

export function createApp() {
  const app = express();

  app.use(helmet());
  app.disable('x-powered-by');
  app.use(cors({ origin: env.clientOrigins, credentials: false }));
  app.use(express.json({ limit: '100kb' }));
  if (env.nodeEnv !== 'test') app.use(morgan('dev'));

  app.use(apiPrefix, rateLimit());
  app.use(apiPrefix, apiRouter);
  app.use(apiPrefix, apiNotFound);

  app.get('/', (_req, res) => {
    res.json({
      service: 'FASTY prototype API',
      docs: `${apiPrefix}/health`,
      note: 'Customer storefront and simulated demo ordering are available. Admin dashboard is available to the demo admin profile.'
    });
  });

  app.use((_req, _res, next) => {
    const error = new Error('Route not found');
    error.statusCode = 404;
    next(error);
  });

  app.use(errorHandler);
  return app;
}
