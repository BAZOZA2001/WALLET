// Controllers only translate HTTP <-> service calls. No business rules here.
function createWalletController(service) {
  return {
    async create(req, res) {
      const wallet = await service.createWallet(req.body && req.body.currency);
      res.status(201).json(wallet);
    },

    async get(req, res) {
      res.status(200).json(await service.getWallet(req.params.id));
    },

    async deposit(req, res) {
      const wallet = await service.deposit(req.params.id, req.body && req.body.amount);
      res.status(200).json({ message: 'Deposit successful', balance: wallet.balance });
    },

    async withdraw(req, res) {
      const wallet = await service.withdraw(req.params.id, req.body && req.body.amount);
      res.status(200).json({ message: 'Withdrawal successful', balance: wallet.balance });
    },

    async transactions(req, res) {
      res.status(200).json(await service.getTransactions(req.params.id));
    },
  };
}

module.exports = { createWalletController };
