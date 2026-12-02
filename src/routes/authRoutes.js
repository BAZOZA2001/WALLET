const express = require('express');

function createAuthRoutes(controller) {
  const router = express.Router();
  router.post('/login', (req, res, next) => {
    Promise.resolve(controller.login(req, res, next)).catch(next);
  });
  return router;
}

module.exports = { createAuthRoutes };
