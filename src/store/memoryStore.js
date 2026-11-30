// Test-only store. Production uses postgresStore.js.
function createStore() {
  const wallets = new Map();
  const transactions = new Map();

  return {
    async createWallet(wallet) {
      wallets.set(wallet.id, wallet);
      transactions.set(wallet.id, []);
      return wallet;
    },
    async getWallet(id) {
      return wallets.get(id) || null;
    },
    async withWalletTransaction(id, update) {
      const wallet = wallets.get(id);
      if (!wallet) return null;
      const { balance, transaction } = update(wallet);
      wallet.balance = balance;
      transactions.get(id).push(transaction);
      return wallet;
    },
    async getTransactions(id) {
      return transactions.get(id);
    },
  };
}

module.exports = { createStore };
