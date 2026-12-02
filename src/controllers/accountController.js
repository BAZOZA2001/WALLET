function createAccountController(service, walletService) {
  return {
    async create(req, res) {
      const result = await service.createCustomerAccount(req.body || {});
      res.status(201).json(result);
    },

    async list(req, res) {
      res.status(200).json(await service.listAccounts());
    },

    async mine(req, res) {
      res.status(200).json(await service.getMyAccount(req.auth.userId));
    },

    async myTransactions(req, res) {
      res.status(200).json(await walletService.getMyTransactions(req.auth.userId));
    },
  };
}

module.exports = { createAccountController };
