const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { AppError } = require('../errors');

function createAuthService(store, jwtSecret) {
  if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be at least 32 characters');
  }

  async function login(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string') {
      throw new AppError(400, 'Email and password are required');
    }
    const user = await store.findUserByEmail(email.trim().toLowerCase());
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new AppError(401, 'Invalid email or password');
    }

    const token = jwt.sign(
      { role: user.role },
      jwtSecret,
      { subject: user.id, expiresIn: '1h' },
    );
    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      },
    };
  }

  return { login };
}

module.exports = { createAuthService };
