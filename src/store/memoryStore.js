// Test-only store. Production uses postgresStore.js.
function createStore() {
  const users = new Map();
  const usersByEmail = new Map();
  const wallets = new Map();
  const transactions = new Map();

  function safeUser(user) {
    const { passwordHash, ...publicUser } = user;
    return publicUser;
  }

  function accountFor(user) {
    const wallet = [...wallets.values()].find((item) => item.ownerId === user.id);
    if (!wallet) return null;
    const { ownerId, ...publicWallet } = wallet;
    return { user: safeUser(user), account: publicWallet };
  }

  return {
    async ensureAdmin(user) {
      const current = usersByEmail.get(user.email);
      if (current) {
        Object.assign(current, user, { id: current.id, role: 'admin' });
        return safeUser(current);
      }
      const admin = { ...user, role: 'admin' };
      users.set(admin.id, admin);
      usersByEmail.set(admin.email, admin);
      return safeUser(admin);
    },
    async createCustomerAccount(user, wallet) {
      if (usersByEmail.has(user.email)) {
        const error = new Error('Email already exists');
        error.code = '23505';
        throw error;
      }
      const customer = { ...user, role: 'customer' };
      users.set(customer.id, customer);
      usersByEmail.set(customer.email, customer);
      wallets.set(wallet.id, wallet);
      transactions.set(wallet.id, []);
      return accountFor(customer);
    },
    async findUserByEmail(email) {
      return usersByEmail.get(email) || null;
    },
    async getAccountForUser(userId) {
      const user = users.get(userId);
      return user ? accountFor(user) : null;
    },
    async listCustomerAccounts() {
      return [...users.values()]
        .filter((user) => user.role === 'customer')
        .map(accountFor)
        .filter(Boolean);
    },
    async getWallet(id, ownerId) {
      const wallet = wallets.get(id);
      if (!wallet || wallet.ownerId !== ownerId) return null;
      const { ownerId: ignoredOwnerId, ...publicWallet } = wallet;
      return publicWallet;
    },
    async getWalletForOwner(ownerId) {
      const wallet = [...wallets.values()].find((item) => item.ownerId === ownerId);
      if (!wallet) return null;
      const { ownerId: ignoredOwnerId, ...publicWallet } = wallet;
      return publicWallet;
    },
    async withWalletTransaction(id, ownerId, update) {
      const wallet = wallets.get(id);
      if (!wallet || wallet.ownerId !== ownerId) return null;
      const { balance, transaction } = update(wallet);
      wallet.balance = balance;
      transactions.get(id).push(transaction);
      const { ownerId: ignoredOwnerId, ...publicWallet } = wallet;
      return publicWallet;
    },
    async getTransactions(id, ownerId) {
      const wallet = wallets.get(id);
      if (!wallet || wallet.ownerId !== ownerId) return null;
      return transactions.get(id);
    },
    async getTransactionsForOwner(ownerId) {
      const wallet = [...wallets.values()].find((item) => item.ownerId === ownerId);
      return wallet ? transactions.get(wallet.id) : null;
    },
  };
}

module.exports = { createStore };
