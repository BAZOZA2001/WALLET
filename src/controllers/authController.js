function createAuthController(service) {
  return {
    async login(req, res) {
      const result = await service.login(
        req.body && req.body.email,
        req.body && req.body.password,
      );
      res.status(200).json(result);
    },
  };
}

module.exports = { createAuthController };
