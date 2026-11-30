// All business rules live here. Controllers never touch the store directly.
const crypto = require('crypto');
const { AppError } = require('../errors');

function createWalletService(store) {
  // Money is stored as an INTEGER in minor units (RWF has no decimals, so 5000 = 5000 RWF).
  // Integers avoid floating-point errors like 0.1 + 0.2 !== 0.3.
  function assertValidAmount(amount) {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new AppError(400, 'Amount must be a whole number greater than zero');
    }
  }

  async function getWallet(id) {
    if (
      typeof id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ) {
      throw new AppError(404, 'Wallet not found');
    }
    const wallet = await store.getWallet(id);
    if (!wallet) throw new AppError(404, 'Wallet not found');
    return wallet;
  }

  async function createWallet(currency = 'RWF') {
    if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) {
      throw new AppError(400, 'Currency must be a 3-letter uppercase code, e.g. RWF');
    }
    const wallet = {
      id: crypto.randomUUID(), // unique identifier
      balance: 0,              // starts at zero
      currency,
      createdAt: new Date().toISOString(),
    };
    return store.createWallet(wallet);
  }

  function recordTransaction(wallet, type, amount, balanceAfter) {
    return {
      id: crypto.randomUUID(),
      walletId: wallet.id,
      type, // 'deposit' | 'withdrawal'
      amount,
      balanceAfter,
      createdAt: new Date().toISOString(),
    };
  }

  // Rule: validate FIRST, change data LAST.
  // If any check throws, nothing has been modified, so a failed operation leaves
  // both the balance and the history untouched.
  async function deposit(id, amount) {
    const wallet = await getWallet(id);
    assertValidAmount(amount);
    const updatedWallet = await store.withWalletTransaction(id, (currentWallet) => {
      const balance = currentWallet.balance + amount;
      if (!Number.isSafeInteger(balance)) {
        throw new AppError(422, 'Balance exceeds the supported integer range');
      }
      return {
        balance,
        transaction: recordTransaction(currentWallet, 'deposit', amount, balance),
      };
    });
    if (!updatedWallet) throw new AppError(404, 'Wallet not found');
    return updatedWallet;
  }

  async function withdraw(id, amount) {
    const wallet = await getWallet(id);
    assertValidAmount(amount);
    const updatedWallet = await store.withWalletTransaction(id, (currentWallet) => {
      if (amount > currentWallet.balance) {
        throw new AppError(422, 'Insufficient funds');
      }
      const balance = currentWallet.balance - amount;
      return {
        balance,
        transaction: recordTransaction(currentWallet, 'withdrawal', amount, balance),
      };
    });
    if (!updatedWallet) throw new AppError(404, 'Wallet not found');
    return updatedWallet;
  }

  async function getTransactions(id) {
    await getWallet(id);
    return store.getTransactions(id);
  }

  return { createWallet, getWallet, deposit, withdraw, getTransactions };
}

module.exports = { createWalletService };
