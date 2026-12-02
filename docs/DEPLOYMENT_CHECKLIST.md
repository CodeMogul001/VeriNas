# Mainnet deployment checklist — nothing here has been executed

**No contract has been deployed and no transaction has been sent by this project. `VERINAS_PAYMENTS_CONTRACT` is intentionally empty.**

1. [ ] Re-verify values in `docs/VERIFIED_VALUES.md` against OKX docs; read USDT0 `decimals()` on-chain.
2. [ ] Decide price, treasury (multisig/hardware wallet recommended) and owner. Owner can change price/treasury and pause; use a secure key.
3. [ ] Get an independent audit of `contracts/contracts/VeriNasPayments.sol`. It is small and uses OpenZeppelin v5 (Ownable2Step, Pausable, ReentrancyGuard, SafeERC20), but it is **not audited**. Run Slither/Foundry fuzzing too (not run here).
4. [ ] `cd contracts && npx hardhat test` (add `USE_SOLCJS=1` only if the compiler download is blocked).
5. [ ] Dry run: `USDT0_CONTRACT_ADDRESS=… VERINAS_TREASURY_ADDRESS=… VERINAS_OWNER_ADDRESS=… PRICE_BASE_UNITS=… XLAYER_RPC_URL=… DEPLOYER_PRIVATE_KEY=… npx hardhat run scripts/deploy.js --network xlayer` — prints the plan, sends nothing.
6. [ ] **Explicit approval by you of the exact deployment**, then rerun with `CONFIRM_MAINNET_DEPLOY=I_APPROVE`. Cost: one contract-creation transaction paid in OKB (typically small on X Layer; check current gas price — not measured here).
7. [ ] Independently confirm the deployment receipt on the explorer, verify source (Sourcify/OKLink), then set `VERINAS_PAYMENTS_CONTRACT`.
8. [ ] Provision Postgres, `npm run migrate`, set all env vars (`docs/ENVIRONMENT.md`), serve over HTTPS.
9. [ ] Do a first real payment yourself with the minimum price; confirm the treasury receives it and the verification flow works end to end. (Never tested against live mainnet in development.)
10. [ ] Monitoring/alerts on failed investigations (paid but failed ones need manual refund).

Risks: real funds; token-level freezing by the USDT0 issuer; the owner key controls price/treasury/pause; approvals are exact-amount but a malicious frontend could request more — users must read wallet prompts.
