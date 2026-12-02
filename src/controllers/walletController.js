// Controllers only translate HTTP <-> service calls. No business rules here.
function createWalletController(service) {
  return {
    async get(req, res) {
      res.status(200).json(await service.getWallet(req.params.id, req.auth.userId));
    },

    async deposit(req, res) {
      const wallet = await service.deposit(
        req.params.id,
        req.body && req.body.amount,
        req.auth.userId,
      );
      res.status(200).json({ message: 'Deposit successful', balance: wallet.balance });
    },

    async withdraw(req, res) {
      const wallet = await service.withdraw(
        req.params.id,
        req.body && req.body.amount,
        req.auth.userId,
      );
      res.status(200).json({ message: 'Withdrawal successful', balance: wallet.balance });
    },

    async transactions(req, res) {
      res.status(200).json(
        await service.getTransactions(req.params.id, req.auth.userId),
      );
    },

    async myTransactions(req, res) {
      res.status(200).json(await service.getMyTransactions(req.auth.userId));
    },
  };
}

module.exports = { createWalletController };
