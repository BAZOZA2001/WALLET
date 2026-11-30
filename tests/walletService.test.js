// UNIT TESTS: test the business logic directly, no HTTP involved.
const { createStore } = require('../src/store/memoryStore');
const { createWalletService } = require('../src/services/walletService');

let service;
beforeEach(() => {
  service = createWalletService(createStore());
});

describe('walletService', () => {
  test('creates a wallet with zero balance and a unique id', async () => {
    const a = await service.createWallet();
    const b = await service.createWallet();
    expect(a.balance).toBe(0);
    expect(a.currency).toBe('RWF');
    expect(a.id).not.toBe(b.id);
  });

  test('deposit increases balance and records a transaction', async () => {
    const w = await service.createWallet();
    await service.deposit(w.id, 5000);
    expect((await service.getWallet(w.id)).balance).toBe(5000);
    const txs = await service.getTransactions(w.id);
    expect(txs).toHaveLength(1);
    expect(txs[0]).toMatchObject({ type: 'deposit', amount: 5000, balanceAfter: 5000 });
  });

  test('withdraw within balance decreases balance', async () => {
    const w = await service.createWallet();
    await service.deposit(w.id, 5000);
    await service.withdraw(w.id, 2000);
    expect((await service.getWallet(w.id)).balance).toBe(3000);
  });

  test('withdraw more than balance is rejected', async () => {
    const w = await service.createWallet();
    await service.deposit(w.id, 1000);
    await expect(service.withdraw(w.id, 1001)).rejects.toThrow('Insufficient funds');
  });

  test.each([0, -5, 1.5, '100', null, undefined, NaN])('rejects invalid amount %p', async (bad) => {
    const w = await service.createWallet();
    await expect(service.deposit(w.id, bad)).rejects.toThrow();
    await expect(service.withdraw(w.id, bad)).rejects.toThrow();
  });

  test('FAILED operations leave balance and history unchanged', async () => {
    const w = await service.createWallet();
    await service.deposit(w.id, 1000);

    await expect(service.withdraw(w.id, 5000)).rejects.toThrow(); // overdraft
    await expect(service.deposit(w.id, -1)).rejects.toThrow();    // invalid amount
    await expect(service.withdraw(w.id, 0)).rejects.toThrow();    // invalid amount

    expect((await service.getWallet(w.id)).balance).toBe(1000);
    expect(await service.getTransactions(w.id)).toHaveLength(1); // only the first deposit
  });

  test('unknown wallet throws 404', async () => {
    await expect(service.getWallet('nope')).rejects.toThrow('Wallet not found');
  });
});
