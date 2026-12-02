# Verified mainnet values

| Item | Value | Source |
|---|---|---|
| Chain ID | 196 | OKX X Layer network docs; Chainstack, Alchemy and chainlist-style docs agree |
| Native gas token | OKB, 18 decimals | same |
| Official RPC | https://rpc.xlayer.tech (also https://xlayerrpc.okx.com) | OKX X Layer network docs |
| Explorer | https://www.okx.com/web3/explorer/xlayer | OKX X Layer network docs |
| USDT0 address | 0x779Ded0c9e1022225f8E0630b35a9b54bE713736 | OKX USDT0 help article (updated May 2026) and the same address in a public X Layer project |
| Old wrapped USDT (do NOT use) | 0x1e4a5963abfd975d8c9021ce480b42188849d41d | OKX USDT0 help article |

**Not verified from a document:** USDT0 `decimals`. The app reads `decimals()` from the token on-chain and refuses to
enable payments until `USDT0_DECIMALS` is set and matches the chain. USDT0 is a LayerZero OFT that supports address
freezing, so a payer or the treasury could be blocked by the token issuer; transfers can revert for that reason.

Re-check these values yourself against OKX's docs before deploying. Some third-party pages (e.g. one OKX docs mirror) show testnet values under a mainnet heading.
