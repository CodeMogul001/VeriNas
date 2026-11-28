import {
  createWalletClient,
  createPublicClient,
  custom,
  http,
  defineChain,
  encodeFunctionData,
  parseAbi,
  keccak256,
  toHex,
  isAddress,
  type Address,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { VeriNasPublicConfig } from "../types";

export const XLAYER_TESTNET_CHAIN_ID = 1952;
export const XLAYER_TESTNET_CHAIN_HEX = "0x7a0";

export const xLayerTestnet = defineChain({
  id: XLAYER_TESTNET_CHAIN_ID,
  name: "X Layer Testnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: {
    default: {
      http: ["https://testrpc.xlayer.tech/terigon", "https://xlayertestrpc.okx.com/terigon"],
    },
  },
  blockExplorers: {
    default: {
      name: "OKX X Layer Testnet Explorer",
      url: "https://www.okx.com/web3/explorer/xlayer-test",
    },
  },
  testnet: true,
});

export interface Eip1193Provider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, cb: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, cb: (...args: unknown[]) => void) => void;
  providers?: Eip1193Provider[];
  isMetaMask?: boolean;
  isOkxWallet?: boolean;
  isZerion?: boolean;
  isPhantom?: boolean;
}

export interface DiscoveredWallet {
  uuid: string;
  name: string;
  rdns: string;
  icon?: string;
  provider: Eip1193Provider;
}

declare global {
  interface Window {
    ethereum?: Eip1193Provider;
  }
}

interface Eip6963AnnounceEvent extends CustomEvent {
  detail: {
    info: {
      uuid: string;
      name: string;
      icon: string;
      rdns: string;
    };
    provider: Eip1193Provider;
  };
}

const discoveredMap = new Map<string, DiscoveredWallet>();
let eip6963Initialized = false;
let activeInjectedProvider: Eip1193Provider | null = null;

function initEip6963Discovery() {
  if (eip6963Initialized || typeof window === "undefined") return;
  eip6963Initialized = true;

  const onAnnounce = (event: Event) => {
    const ev = event as Eip6963AnnounceEvent;
    if (!ev.detail?.info?.uuid || !ev.detail?.provider) return;
    discoveredMap.set(ev.detail.info.uuid, {
      uuid: ev.detail.info.uuid,
      name: ev.detail.info.name,
      rdns: ev.detail.info.rdns,
      icon: ev.detail.info.icon,
      provider: ev.detail.provider,
    });
  };

  window.addEventListener("eip6963:announceProvider", onAnnounce);
  try {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
  } catch {
    // ignore dispatch failure in restricted environments
  }
}

export function getDiscoveredWallets(): DiscoveredWallet[] {
  if (typeof window === "undefined") return [];
  initEip6963Discovery();
  try {
    window.dispatchEvent(new Event("eip6963:requestProvider"));
  } catch {
    // ignore
  }

  const wallets = Array.from(discoveredMap.values());
  if (wallets.length > 0) {
    return wallets;
  }

  try {
    const eth = window.ethereum;
    if (!eth) return [];
    if (Array.isArray(eth.providers) && eth.providers.length > 0) {
      return eth.providers.map((p, idx) => ({
        uuid: `legacy-provider-${idx}`,
        name: p.isOkxWallet
          ? "OKX Wallet"
          : p.isZerion
            ? "Zerion"
            : p.isPhantom
              ? "Phantom"
              : p.isMetaMask
                ? "MetaMask"
                : `Browser Wallet ${idx + 1}`,
        rdns: `legacy.${idx}`,
        provider: p,
      }));
    }
    return [
      {
        uuid: "legacy-window-ethereum",
        name: eth.isOkxWallet
          ? "OKX Wallet"
          : eth.isZerion
            ? "Zerion"
            : eth.isPhantom
              ? "Phantom"
              : eth.isMetaMask
                ? "MetaMask"
                : "Browser EVM Wallet",
        rdns: "window.ethereum",
        provider: eth,
      },
    ];
  } catch {
    return [];
  }
}

export function hasInjectedWallet(): boolean {
  return getDiscoveredWallets().length > 0;
}

export function formatWalletError(err: unknown): string {
  const msg =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : String(err || "Wallet operation failed.");

  if (/Failed to connect to MetaMask/i.test(msg)) {
    return "MetaMask could not connect (common when multiple wallet extensions conflict or inside embedded previews). Select another wallet or use the Local Research Wallet.";
  }
  if (/User rejected|rejected the request|User denied|4001/i.test(msg)) {
    return "Wallet signature or transaction request was cancelled by the user.";
  }
  if (/insufficient funds for gas|insufficient funds/i.test(msg)) {
    return "Insufficient X Layer Testnet OKB gas balance. Claim test OKB from the OKX X Layer Faucet and retry.";
  }
  if (/FaucetCooldownActive/i.test(msg)) {
    return "Test token faucet cooldown is active for this wallet. Please wait before claiming again.";
  }
  if (/ReferenceAlreadyUsed|InvestigationAlreadyPaid/i.test(msg)) {
    return "This investigation payment reference has already been paid or refunded on-chain.";
  }
  if (/execution reverted/i.test(msg)) {
    return "Transaction reverted on X Layer Testnet. Check your vUSDT balance, allowance, and contract status.";
  }
  return msg;
}

export async function connectInjectedWallet(
  selectedProvider?: Eip1193Provider
): Promise<{
  address: Address;
  chainId: number;
  walletName: string;
  signMessage: (msg: string) => Promise<`0x${string}`>;
  switchToXLayer: () => Promise<void>;
}> {
  const discovered = getDiscoveredWallets();
  const target = selectedProvider
    ? { provider: selectedProvider, name: "Selected Wallet" }
    : discovered[0];

  if (!target?.provider) {
    throw new Error("No browser EVM wallet detected (e.g., OKX Wallet, MetaMask, Rabby).");
  }

  const provider = target.provider;

  let accounts: Address[];
  try {
    accounts = (await provider.request({
      method: "eth_requestAccounts",
    })) as Address[];
  } catch (err) {
    throw new Error(formatWalletError(err));
  }

  if (!accounts || accounts.length === 0) {
    throw new Error("Wallet connection rejected or no accounts unlocked.");
  }

  activeInjectedProvider = provider;
  const address = accounts[0];
  const chainHex = (await provider.request({ method: "eth_chainId" })) as string;
  const chainId = parseInt(chainHex, 16);

  const walletClient = createWalletClient({
    account: address,
    chain: xLayerTestnet,
    transport: custom(provider),
  });

  const switchToXLayer = async () => {
    try {
      await provider.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: XLAYER_TESTNET_CHAIN_HEX }], // 1952
      });
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 4902) {
        await provider.request({
          method: "wallet_addEthereumChain",
          params: [
            {
              chainId: XLAYER_TESTNET_CHAIN_HEX,
              chainName: "X Layer Testnet",
              nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
              rpcUrls: [
                "https://testrpc.xlayer.tech/terigon",
                "https://xlayertestrpc.okx.com/terigon",
              ],
              blockExplorerUrls: ["https://www.okx.com/web3/explorer/xlayer-test"],
            },
          ],
        });
      } else {
        throw new Error(formatWalletError(err));
      }
    }
  };

  return {
    address,
    chainId,
    walletName: target.name,
    signMessage: async (msg: string) => {
      try {
        return await walletClient.signMessage({ account: address, message: msg });
      } catch (err) {
        throw new Error(formatWalletError(err));
      }
    },
    switchToXLayer,
  };
}

export function clearActiveInjectedProvider() {
  activeInjectedProvider = null;
}

/**
 * Generates an ephemeral in-memory EOA signer for testing real EIP-191 signature auth
 * in environments where no browser wallet extension is available or extensions conflict.
 */
export function createEphemeralResearchSigner() {
  const pk = generatePrivateKey();
  const account = privateKeyToAccount(pk);
  return {
    address: account.address,
    chainId: XLAYER_TESTNET_CHAIN_ID,
    signMessage: (msg: string) => account.signMessage({ message: msg }),
  };
}

const ERC20_WRITE_ABI = parseAbi([
  "function approve(address spender, uint256 amount) returns (bool)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function allowance(address owner, address spender) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
]);

const TEST_USD_WRITE_ABI = parseAbi([
  "function faucet()",
]);

const VERINAS_PAYMENTS_WRITE_ABI = parseAbi([
  "function payForInvestigation(bytes32 investigationRef)",
  "function payForInvestigationWithId(bytes32 investigationRef, bytes32 investigationId)",
]);

/**
 * Claims test vUSDT from the deployed VeriNasTestUSD faucet on X Layer Testnet (Chain 1952).
 */
export async function claimXLayerTestTokenFaucet(params: {
  account: Address;
  config: VeriNasPublicConfig;
  onStep?: (msg: string) => void;
}): Promise<`0x${string}`> {
  if (!params.config.usdt0ContractAddress || !isAddress(params.config.usdt0ContractAddress)) {
    throw new Error("Test token contract is not deployed yet on X Layer Testnet.");
  }
  const provider = activeInjectedProvider || getDiscoveredWallets()[0]?.provider;
  if (!provider) {
    throw new Error("Injected EVM wallet required to claim test tokens on X Layer Testnet.");
  }

  const currentChainHex = (await provider.request({ method: "eth_chainId" })) as string;
  if (parseInt(currentChainHex, 16) !== XLAYER_TESTNET_CHAIN_ID) {
    throw new Error("Please switch your wallet network to X Layer Testnet (Chain ID 1952).");
  }

  const walletClient = createWalletClient({
    account: params.account,
    chain: xLayerTestnet,
    transport: custom(provider),
  });
  const publicClient = createPublicClient({
    chain: xLayerTestnet,
    transport: http(params.config.rpcUrl),
  });

  try {
    params.onStep?.(`Requesting ${params.config.tokenSymbol} test tokens from faucet...`);
    const data = encodeFunctionData({
      abi: TEST_USD_WRITE_ABI,
      functionName: "faucet",
    });
    const txHash = await walletClient.sendTransaction({
      account: params.account,
      to: params.config.usdt0ContractAddress,
      data,
      chain: xLayerTestnet,
    });
    params.onStep?.("Waiting for X Layer Testnet faucet confirmation...");
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error("Faucet transaction reverted on X Layer Testnet.");
    }
    return txHash;
  } catch (err) {
    throw new Error(formatWalletError(err));
  }
}

/**
 * Executes an on-chain test-token (vUSDT) payment on X Layer Testnet (Chain ID 1952) via EIP-6963/EIP-1193 provider.
 * Requests exact approval amount (never unlimited) when paying through VeriNasPayments.sol.
 */
export async function executeXLayerTestnetPayment(params: {
  account: Address;
  config: VeriNasPublicConfig;
  paymentReference: `0x${string}`;
  investigationIdHash?: `0x${string}`;
  amountRaw: bigint;
  onStep?: (msg: string) => void;
}): Promise<`0x${string}`> {
  if (!params.config.usdt0ContractAddress || !isAddress(params.config.usdt0ContractAddress)) {
    throw new Error(
      `X Layer Testnet payment token (${params.config.tokenSymbol}) contract is not configured yet.`
    );
  }

  const provider = activeInjectedProvider || getDiscoveredWallets()[0]?.provider;
  if (!provider) {
    throw new Error(
      `Injected EVM wallet required to broadcast X Layer Testnet ${params.config.tokenSymbol} transaction.`
    );
  }

  const walletClient = createWalletClient({
    account: params.account,
    chain: xLayerTestnet,
    transport: custom(provider),
  });

  const publicClient = createPublicClient({
    chain: xLayerTestnet,
    transport: http(params.config.rpcUrl),
  });

  const currentChainHex = (await provider.request({ method: "eth_chainId" })) as string;
  if (parseInt(currentChainHex, 16) !== XLAYER_TESTNET_CHAIN_ID) {
    throw new Error("Please switch your wallet network to X Layer Testnet (Chain ID 1952).");
  }

  try {
    const tokenBalance = await publicClient.readContract({
      address: params.config.usdt0ContractAddress,
      abi: ERC20_WRITE_ABI,
      functionName: "balanceOf",
      args: [params.account],
    });
    if (tokenBalance < params.amountRaw) {
      throw new Error(
        `Insufficient ${params.config.tokenSymbol} balance on X Layer Testnet. Claim test tokens from the faucet and retry.`
      );
    }

    if (params.config.paymentsContract && isAddress(params.config.paymentsContract)) {
      const spender = params.config.paymentsContract as Address;
      params.onStep?.(`Checking ${params.config.tokenSymbol} allowance for VeriNasPayments...`);
      const allowance = await publicClient.readContract({
        address: params.config.usdt0ContractAddress,
        abi: ERC20_WRITE_ABI,
        functionName: "allowance",
        args: [params.account, spender],
      });

      if (allowance < params.amountRaw) {
        params.onStep?.(`Requesting exact ${params.config.tokenSymbol} approval in wallet...`);
        const approveData = encodeFunctionData({
          abi: ERC20_WRITE_ABI,
          functionName: "approve",
          args: [spender, params.amountRaw],
        });
        const approveHash = await walletClient.sendTransaction({
          account: params.account,
          to: params.config.usdt0ContractAddress,
          data: approveData,
          chain: xLayerTestnet,
        });
        params.onStep?.(
          `Waiting for ${params.config.tokenSymbol} approval confirmation on X Layer Testnet...`
        );
        const approveReceipt = await publicClient.waitForTransactionReceipt({ hash: approveHash });
        if (approveReceipt.status !== "success") {
          throw new Error("Token approval transaction reverted on X Layer Testnet.");
        }
      }

      params.onStep?.("Confirming testnet escrow payment in wallet...");
      const payData = params.investigationIdHash
        ? encodeFunctionData({
            abi: VERINAS_PAYMENTS_WRITE_ABI,
            functionName: "payForInvestigationWithId",
            args: [params.paymentReference, params.investigationIdHash],
          })
        : encodeFunctionData({
            abi: VERINAS_PAYMENTS_WRITE_ABI,
            functionName: "payForInvestigation",
            args: [params.paymentReference],
          });
      const payHash = await walletClient.sendTransaction({
        account: params.account,
        to: spender,
        data: payData,
        chain: xLayerTestnet,
      });
      params.onStep?.("Waiting for X Layer Testnet confirmation receipt...");
      const payReceipt = await publicClient.waitForTransactionReceipt({ hash: payHash });
      if (payReceipt.status !== "success") {
        throw new Error("Payment transaction reverted on X Layer Testnet.");
      }
      return payHash;
    }

    if (!params.config.treasuryAddress || !isAddress(params.config.treasuryAddress)) {
      throw new Error(
        "Neither VeriNasPayments contract nor treasury address is configured for X Layer Testnet."
      );
    }

    params.onStep?.(`Confirming direct ${params.config.tokenSymbol} transfer to Treasury...`);
    const transferData = encodeFunctionData({
      abi: ERC20_WRITE_ABI,
      functionName: "transfer",
      args: [params.config.treasuryAddress, params.amountRaw],
    });
    const txHash = await walletClient.sendTransaction({
      account: params.account,
      to: params.config.usdt0ContractAddress,
      data: transferData,
      chain: xLayerTestnet,
    });
    params.onStep?.("Waiting for X Layer Testnet confirmation receipt...");
    const receipt = await publicClient.waitForTransactionReceipt({ hash: txHash });
    if (receipt.status !== "success") {
      throw new Error("Token transfer reverted on X Layer Testnet.");
    }
    return txHash;
  } catch (err) {
    throw new Error(formatWalletError(err));
  }
}

export function computeClientCanonicalKeccak256(payload: unknown): `0x${string}` {
  const sortObject = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(sortObject);
    if (value !== null && typeof value === "object") {
      return Object.keys(value as Record<string, unknown>)
        .sort()
        .reduce<Record<string, unknown>>((acc, k) => {
          acc[k] = sortObject((value as Record<string, unknown>)[k]);
          return acc;
        }, {});
    }
    return value;
  };
  return keccak256(toHex(JSON.stringify(sortObject(payload))));
}
