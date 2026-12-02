const express = require('express');
const { createWalletService } = require('./services/walletService');
const { createAccountService } = require('./services/accountService');
const { createAuthService } = require('./services/authService');
const { createWalletController } = require('./controllers/walletController');
const { createAccountController } = require('./controllers/accountController');
const { createAuthController } = require('./controllers/authController');
const { createWalletRoutes } = require('./routes/walletRoutes');
const { createAccountRoutes } = require('./routes/accountRoutes');
const { createAdminRoutes } = require('./routes/adminRoutes');
const { createAuthRoutes } = require('./routes/authRoutes');
const { createAuthMiddleware } = require('./middleware/auth');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp(store, jwtSecret = process.env.JWT_SECRET) {
  if (!store) throw new Error('A wallet store must be provided');
  const walletService = createWalletService(store);
  const accountService = createAccountService(store);
  const authService = createAuthService(store, jwtSecret);
  const walletController = createWalletController(walletService);
  const accountController = createAccountController(accountService, walletService);
  const authController = createAuthController(authService);
  const { authenticate, requireRole } = createAuthMiddleware(jwtSecret);

  const app = express();
  app.use(express.json());
  app.use('/auth', createAuthRoutes(authController));
  app.use('/admin', createAdminRoutes(accountController, authenticate, requireRole));
  app.use('/accounts', createAccountRoutes(accountController, authenticate, requireRole));
  app.use('/wallets', createWalletRoutes(walletController, authenticate, requireRole));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
