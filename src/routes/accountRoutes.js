const express = require('express');

function createAccountRoutes(controller, authenticate, requireRole) {
  const router = express.Router();
  router.use(authenticate, requireRole('customer'));
  router.get('/me', (req, res, next) => {
    Promise.resolve(controller.mine(req, res, next)).catch(next);
  });
  router.get('/me/transactions', (req, res, next) => {
    Promise.resolve(controller.myTransactions(req, res, next)).catch(next);
  });
  return router;
}

module.exports = { createAccountRoutes };
