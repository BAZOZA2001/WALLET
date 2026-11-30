const express = require('express');
const { createWalletService } = require('./services/walletService');
const { createWalletController } = require('./controllers/walletController');
const { createWalletRoutes } = require('./routes/walletRoutes');
const { notFound, errorHandler } = require('./middleware/errorHandler');

function createApp(store) {
  if (!store) throw new Error('A wallet store must be provided');
  const service = createWalletService(store);
  const controller = createWalletController(service);

  const app = express();
  app.use(express.json());
  app.use('/wallets', createWalletRoutes(controller));
  app.use(notFound);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp };
