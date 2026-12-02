const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { AppError } = require('../errors');

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

function createAccountService(store) {
  function validateEmail(email) {
    if (typeof email !== 'string' || !EMAIL_PATTERN.test(email.trim())) {
      throw new AppError(400, 'A valid email address is required');
    }
    return email.trim().toLowerCase();
  }

  function validateName(name) {
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 120) {
      throw new AppError(400, 'Name must be between 1 and 120 characters');
    }
    return name.trim();
  }

  function validatePassword(password) {
    if (typeof password !== 'string' || password.length < 8) {
      throw new AppError(400, 'Password must be at least 8 characters');
    }
  }

  async function createCustomerAccount({ email, name, password, currency = 'RWF' }) {
    const normalizedEmail = validateEmail(email);
    const normalizedName = validateName(name);
    validatePassword(password);
    if (typeof currency !== 'string' || !CURRENCY_PATTERN.test(currency)) {
      throw new AppError(400, 'Currency must be a 3-letter uppercase code, e.g. RWF');
    }

    const now = new Date().toISOString();
    const user = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      name: normalizedName,
      passwordHash: await bcrypt.hash(password, 12),
      createdAt: now,
    };
    const wallet = {
      id: crypto.randomUUID(),
      ownerId: user.id,
      balance: 0,
      currency,
      createdAt: now,
    };

    try {
      return await store.createCustomerAccount(user, wallet);
    } catch (error) {
      if (error.code === '23505') {
        throw new AppError(409, 'An account already exists for this email');
      }
      throw error;
    }
  }

  async function initializeAdmin({ email, name, password }) {
    const normalizedEmail = validateEmail(email);
    const normalizedName = validateName(name);
    if (typeof password !== 'string' || password.length < 12) {
      throw new Error('ADMIN_PASSWORD must be at least 12 characters');
    }

    const admin = {
      id: crypto.randomUUID(),
      email: normalizedEmail,
      name: normalizedName,
      passwordHash: await bcrypt.hash(password, 12),
      createdAt: new Date().toISOString(),
    };
    return store.ensureAdmin(admin);
  }

  async function getMyAccount(userId) {
    const account = await store.getAccountForUser(userId);
    if (!account) throw new AppError(404, 'Account not found');
    return account;
  }

  async function listAccounts() {
    return store.listCustomerAccounts();
  }

  return { createCustomerAccount, initializeAdmin, getMyAccount, listAccounts };
}

module.exports = { createAccountService };
