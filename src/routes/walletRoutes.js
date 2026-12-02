const express = require('express');

function createWalletRoutes(controller, authenticate, requireRole) {
  const router = express.Router();
  const asyncHandler = (handler) => (req, res, next) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };

  router.use(authenticate, requireRole('customer'));
  router.get('/:id', asyncHandler(controller.get));
  router.post('/:id/deposit', asyncHandler(controller.deposit));
  router.post('/:id/withdraw', asyncHandler(controller.withdraw));
  router.get('/:id/transactions', asyncHandler(controller.transactions));
  return router;
}

module.exports = { createWalletRoutes };
