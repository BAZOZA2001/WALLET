const express = require('express');

function createAdminRoutes(controller, authenticate, requireRole) {
  const router = express.Router();
  router.use(authenticate, requireRole('admin'));
  router.post('/accounts', (req, res, next) => {
    Promise.resolve(controller.create(req, res, next)).catch(next);
  });
  router.get('/accounts', (req, res, next) => {
    Promise.resolve(controller.list(req, res, next)).catch(next);
  });
  return router;
}

module.exports = { createAdminRoutes };
