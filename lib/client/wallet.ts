"use client";
import { createWalletClient, custom, parseAbi, getAddress, type Hex } from "viem";

declare global { interface Window { ethereum?: { request: (a: { method: string; params?: unknown[] }) => Promise<unknown> } } }

export const XLAYER = { chainId: 196, hex: "0xc4" };
const ERC20 = parseAbi(["function approve(address spender, uint256 amount) returns (bool)", "function allowance(address owner, address spender) view returns (uint256)"]);
const PAYMENTS = parseAbi(["function pay(bytes32 investigationId, uint256 expectedPrice)"]);

function eth() { if (!window.ethereum) throw new Error("No EVM wallet found. Install a wallet extension."); return window.ethereum; }

export async function ensureXLayer() {
  const e = eth();
  const id = Number(await e.request({ method: "eth_chainId" }));
  if (id === XLAYER.chainId) return;
  try { await e.request({ method: "wallet_switchEthereumChain", params: [{ chainId: XLAYER.hex }] }); }
  catch {
    await e.request({ method: "wallet_addEthereumChain", params: [{ chainId: XLAYER.hex, chainName: "X Layer Mainnet",
      nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 }, rpcUrls: ["https://rpc.xlayer.tech"], blockExplorerUrls: ["https://www.okx.com/web3/explorer/xlayer"] }] });
  }
  if (Number(await e.request({ method: "eth_chainId" })) !== XLAYER.chainId) throw new Error("Wallet is not on X Layer mainnet (196). Transaction blocked.");
}

export async function connectAndSignIn() {
  const e = eth();
  const [acc] = (await e.request({ method: "eth_requestAccounts" })) as string[];
  const address = getAddress(acc);
  await ensureXLayer();
  const n = await (await fetch("/api/auth/nonce", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address }) })).json();
  if (!n.nonce) throw new Error(n.error ?? "Could not start sign-in");
  const signature = (await e.request({ method: "personal_sign", params: [n.message, address] })) as string;
  const r = await fetch("/api/auth/verify", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ address, nonce: n.nonce, signature }) });
  if (!r.ok) throw new Error((await r.json()).error ?? "Sign-in failed");
  return address;
}
export async function signOut() { await fetch("/api/auth/logout", { method: "POST" }); }

function client() {
  return createWalletClient({ transport: custom(eth() as never) });
}

/** Each of these is only called from an explicit button click after the user has seen the transaction summary. */
export async function approveExact(token: Hex, spender: Hex, amount: bigint, account: Hex) {
  await ensureXLayer();
  return client().writeContract({ chain: null, account, address: token, abi: ERC20, functionName: "approve", args: [spender, amount] });
}
export async function payInvestigation(contract: Hex, idBytes32: Hex, price: bigint, account: Hex) {
  await ensureXLayer();
  return client().writeContract({ chain: null, account, address: contract, abi: PAYMENTS, functionName: "pay", args: [idBytes32, price] });
}
export async function currentAccount(): Promise<Hex | null> {
  const a = (await eth().request({ method: "eth_accounts" })) as string[];
  return a[0] ? (getAddress(a[0]) as Hex) : null;
}

import { createPublicClient } from "viem";
export async function readAllowance(token: Hex, owner: Hex, spender: Hex): Promise<bigint> {
  const pc = createPublicClient({ transport: custom(eth() as never) });
  return pc.readContract({ address: token, abi: ERC20, functionName: "allowance", args: [owner, spender] });
}
