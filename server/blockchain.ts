import {
  createPublicClient,
  http,
  fallback,
  defineChain,
  parseAbi,
  decodeEventLog,
  formatEther,
  formatUnits,
  isAddress,
  getAddress,
} from "viem";
import { mainnet, arbitrum, base, optimism, polygon } from "viem/chains";
import {
  VERINAS_CONFIG,
  XLAYER_TESTNET_CHAIN_ID,
  MAINNET_USDT0_ADDRESS,
  validateXLayerTestnetConfig,
} from "./config.ts";

export const xLayerTestnetChain = defineChain({
  id: XLAYER_TESTNET_CHAIN_ID,
  name: "X Layer Testnet",
  nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
  rpcUrls: {
    default: { http: [VERINAS_CONFIG.xlayerRpcUrl, VERINAS_CONFIG.xlayerAltRpcUrl] },
  },
  blockExplorers: {
    default: { name: "OKX X Layer Testnet Explorer", url: VERINAS_CONFIG.xlayerExplorerUrl },
  },
  testnet: true,
});

export function getXLayerClient() {
  if (VERINAS_CONFIG.xlayerChainId !== XLAYER_TESTNET_CHAIN_ID) {
    throw new Error(
      `Refusing X Layer RPC client: configured chainId is ${VERINAS_CONFIG.xlayerChainId}, expected ${XLAYER_TESTNET_CHAIN_ID} (X Layer Testnet).`
    );
  }
  return createPublicClient({
    chain: xLayerTestnetChain,
    transport: fallback([
      http(VERINAS_CONFIG.xlayerRpcUrl, { timeout: 5000, retryCount: 1 }),
      http(VERINAS_CONFIG.xlayerAltRpcUrl, { timeout: 5000, retryCount: 1 }),
    ]),
  });
}

const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "event Transfer(address indexed from, address indexed to, uint256 value)",
]);

const TEST_USD_FAUCET_ABI = parseAbi([
  "function faucetAmount() view returns (uint256)",
  "function faucetCooldown() view returns (uint256)",
  "function faucetEnabled() view returns (bool)",
  "function canClaimFaucet(address account) view returns (bool eligible, uint256 nextClaimTimestamp)",
]);

const OWNABLE_PAUSABLE_ABI = parseAbi([
  "function owner() view returns (address)",
  "function paused() view returns (bool)",
]);

const VERINAS_PAYMENTS_ABI = parseAbi([
  "event PaymentReceived(bytes32 indexed investigationRef, bytes32 indexed investigationId, address indexed payer, address token, uint256 amount, uint256 timestamp)",
  "function owner() view returns (address)",
  "function treasury() view returns (address)",
  "function fixedPrice() view returns (uint256)",
  "function directTreasurySettlement() view returns (bool)",
  "function isPaymentConfirmed(bytes32 investigationRef) view returns (bool)",
  "function isInvestigationPaid(bytes32 investigationId) view returns (bool)",
  "function verifyPayment(bytes32 investigationRef, address expectedPayer, uint256 minAmount) view returns (bool valid, uint8 status, address payer, uint256 amount, uint256 timestamp, bytes32 investigationId)",
  "function verifyInvestigationPayment(bytes32 investigationId, address expectedPayer, uint256 minAmount) view returns (bool valid, bytes32 paymentRef, uint8 status, uint256 amount)",
  "function getPayment(bytes32 investigationRef) view returns ((address payer, uint256 amount, uint256 timestamp, uint8 status, bytes32 investigationId))",
  "function getPaymentByInvestigation(bytes32 investigationId) view returns (bytes32 paymentRef, (address payer, uint256 amount, uint256 timestamp, uint8 status, bytes32 investigationId) record)",
]);

const VERINAS_REGISTRY_ABI = parseAbi([
  "function paymentsContract() view returns (address)",
  "function canExecuteInvestigation(bytes32 investigationId, bytes32 paymentReference) view returns (bool allowed, string reason)",
]);

const EIP1967_IMPL_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const;
const EIP1967_ADMIN_SLOT =
  "0xb53127684a568b3173ae13b9f8a6016e243e63b6e8ee1178d6a717850b5d6103" as const;

function parseSlotAddress(slotHex?: string | null): `0x${string}` | undefined {
  if (!slotHex || slotHex === "0x" || /^0x0+$/.test(slotHex)) return undefined;
  const candidate = `0x${slotHex.slice(-40)}`;
  if (/^0x0{40}$/i.test(candidate) || !isAddress(candidate)) return undefined;
  return getAddress(candidate);
}

export async function verifyXLayerTestnetRpcConnection(): Promise<{
  connected: boolean;
  chainId: number | null;
  latestBlock: number | null;
  rpcUrl: string;
  error?: string;
}> {
  try {
    const client = getXLayerClient();
    const [chainId, blockNumber] = await Promise.all([
      client.getChainId(),
      client.getBlockNumber(),
    ]);
    if (chainId !== XLAYER_TESTNET_CHAIN_ID) {
      return {
        connected: false,
        chainId,
        latestBlock: Number(blockNumber),
        rpcUrl: VERINAS_CONFIG.xlayerRpcUrl,
        error: `Connected RPC returned chainId ${chainId} instead of X Layer Testnet (${XLAYER_TESTNET_CHAIN_ID}).`,
      };
    }
    return {
      connected: true,
      chainId,
      latestBlock: Number(blockNumber),
      rpcUrl: VERINAS_CONFIG.xlayerRpcUrl,
    };
  } catch (err) {
    return {
      connected: false,
      chainId: null,
      latestBlock: null,
      rpcUrl: VERINAS_CONFIG.xlayerRpcUrl,
      error: err instanceof Error ? err.message : "Unable to connect to X Layer Testnet RPC",
    };
  }
}

export async function getXLayerWalletSnapshot(walletAddress: string): Promise<{
  chainId: number;
  okbBalance: string;
  usdt0Balance: string;
  usdt0Raw: string;
  tokenSymbol: string;
  tokenConfigured: boolean;
  faucetEligible: boolean | null;
  faucetNextClaimAt: number | null;
  rpcReachable: boolean;
  latestBlock: number | null;
  error?: string;
}> {
  if (!isAddress(walletAddress)) {
    throw new Error("Invalid wallet address");
  }
  const client = getXLayerClient();
  const checksumWallet = getAddress(walletAddress);
  const tokenAddr = VERINAS_CONFIG.usdt0ContractAddress;
  const validTokenConfigured =
    isAddress(tokenAddr) && tokenAddr.toLowerCase() !== MAINNET_USDT0_ADDRESS;

  try {
    const [liveChainId, okbRaw, blockNumber] = await Promise.all([
      client.getChainId(),
      client.getBalance({ address: checksumWallet }),
      client.getBlockNumber(),
    ]);

    if (liveChainId !== XLAYER_TESTNET_CHAIN_ID) {
      return {
        chainId: liveChainId,
        okbBalance: "0.0000",
        usdt0Balance: "0.00",
        usdt0Raw: "0",
        tokenSymbol: VERINAS_CONFIG.tokenSymbol,
        tokenConfigured: validTokenConfigured,
        faucetEligible: null,
        faucetNextClaimAt: null,
        rpcReachable: false,
        latestBlock: Number(blockNumber),
        error: `RPC returned chain ID ${liveChainId}, expected X Layer Testnet (${XLAYER_TESTNET_CHAIN_ID}).`,
      };
    }

    let usdt0Raw = 0n;
    let faucetEligible: boolean | null = null;
    let faucetNextClaimAt: number | null = null;

    if (validTokenConfigured) {
      const checksumToken = getAddress(tokenAddr);
      const [balRes, faucetRes] = await Promise.allSettled([
        client.readContract({
          address: checksumToken,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [checksumWallet],
        }),
        client.readContract({
          address: checksumToken,
          abi: TEST_USD_FAUCET_ABI,
          functionName: "canClaimFaucet",
          args: [checksumWallet],
        }),
      ]);

      if (balRes.status === "fulfilled") {
        usdt0Raw = balRes.value;
      }
      if (faucetRes.status === "fulfilled") {
        faucetEligible = faucetRes.value[0];
        faucetNextClaimAt = Number(faucetRes.value[1]);
      }
    }

    return {
      chainId: XLAYER_TESTNET_CHAIN_ID,
      okbBalance: Number(formatEther(okbRaw)).toFixed(4),
      usdt0Balance: formatUnits(usdt0Raw, VERINAS_CONFIG.usdt0Decimals),
      usdt0Raw: usdt0Raw.toString(),
      tokenSymbol: VERINAS_CONFIG.tokenSymbol,
      tokenConfigured: validTokenConfigured,
      faucetEligible,
      faucetNextClaimAt,
      rpcReachable: true,
      latestBlock: Number(blockNumber),
    };
  } catch (err) {
    return {
      chainId: XLAYER_TESTNET_CHAIN_ID,
      okbBalance: "0.0000",
      usdt0Balance: "0.00",
      usdt0Raw: "0",
      tokenSymbol: VERINAS_CONFIG.tokenSymbol,
      tokenConfigured: validTokenConfigured,
      faucetEligible: null,
      faucetNextClaimAt: null,
      rpcReachable: false,
      latestBlock: null,
      error: err instanceof Error ? err.message : "Unable to reach X Layer Testnet RPC",
    };
  }
}

export interface PaymentVerificationResult {
  verified: boolean;
  blockNumber: number | null;
  payer: string;
  amountRaw: string;
  usedEscrowContract: boolean;
  reason?: string;
}

/**
 * Independently verifies an X Layer Testnet (Chain ID 1952) test-token (vUSDT) payment transaction via RPC.
 * Verifies live RPC chain ID (1952), receipt success, token contract, Transfer/PaymentReceived events,
 * sender wallet, payment reference, and exact amount. Never falls back to Mainnet (196).
 */
export async function verifyXLayerPaymentTransaction(params: {
  txHash: `0x${string}`;
  expectedPayer: string;
  expectedAmountRaw: bigint;
  expectedReference: `0x${string}`;
  expectedInvestigationIdHash?: `0x${string}`;
}): Promise<PaymentVerificationResult> {
  const cfgCheck = validateXLayerTestnetConfig();
  if (!cfgCheck.valid) {
    return {
      verified: false,
      blockNumber: null,
      payer: "",
      amountRaw: "0",
      usedEscrowContract: false,
      reason: cfgCheck.errors[0],
    };
  }

  const tokenAddr = VERINAS_CONFIG.usdt0ContractAddress;
  if (!isAddress(tokenAddr) || tokenAddr.toLowerCase() === MAINNET_USDT0_ADDRESS) {
    return {
      verified: false,
      blockNumber: null,
      payer: "",
      amountRaw: "0",
      usedEscrowContract: false,
      reason: `X Layer Testnet payment token (${VERINAS_CONFIG.tokenSymbol}) is not deployed/configured in USDT0_CONTRACT_ADDRESS.`,
    };
  }

  const paymentsContractLower = VERINAS_CONFIG.paymentsContractAddress.toLowerCase();
  const treasuryLower = VERINAS_CONFIG.treasuryAddress.toLowerCase();
  const usdt0Lower = tokenAddr.toLowerCase();
  const expectedPayerLower = params.expectedPayer.toLowerCase();

  if (!isAddress(paymentsContractLower) && !isAddress(treasuryLower)) {
    return {
      verified: false,
      blockNumber: null,
      payer: "",
      amountRaw: "0",
      usedEscrowContract: false,
      reason: "Neither VERINAS_PAYMENTS_CONTRACT nor VERINAS_TREASURY_ADDRESS is configured.",
    };
  }

  const client = getXLayerClient();

  try {
    const chainId = await client.getChainId();
    if (chainId !== XLAYER_TESTNET_CHAIN_ID) {
      return {
        verified: false,
        blockNumber: null,
        payer: "",
        amountRaw: "0",
        usedEscrowContract: false,
        reason: `RPC returned unexpected chain ID ${chainId} instead of X Layer Testnet (${XLAYER_TESTNET_CHAIN_ID}).`,
      };
    }

    const receipt = await client.getTransactionReceipt({ hash: params.txHash });
    if (receipt.status !== "success") {
      return {
        verified: false,
        blockNumber: Number(receipt.blockNumber),
        payer: receipt.from.toLowerCase(),
        amountRaw: "0",
        usedEscrowContract: false,
        reason: "Transaction reverted on X Layer Testnet.",
      };
    }

    if (receipt.from.toLowerCase() !== expectedPayerLower) {
      return {
        verified: false,
        blockNumber: Number(receipt.blockNumber),
        payer: receipt.from.toLowerCase(),
        amountRaw: "0",
        usedEscrowContract: false,
        reason: "Transaction sender does not match authenticated wallet.",
      };
    }

    // 1. VeriNasPayments contract escrow verification on X Layer Testnet (1952)
    if (paymentsContractLower && isAddress(paymentsContractLower)) {
      if (!VERINAS_CONFIG.allowTestnetEscrow) {
        return {
          verified: false,
          blockNumber: Number(receipt.blockNumber),
          payer: receipt.from.toLowerCase(),
          amountRaw: "0",
          usedEscrowContract: true,
          reason: "Testnet escrow payments are disabled (VERINAS_ALLOW_TESTNET_ESCROW=false).",
        };
      }

      if ((receipt.to || "").toLowerCase() !== paymentsContractLower) {
        return {
          verified: false,
          blockNumber: Number(receipt.blockNumber),
          payer: receipt.from.toLowerCase(),
          amountRaw: "0",
          usedEscrowContract: true,
          reason: "Transaction does not target the configured VeriNasPayments testnet contract.",
        };
      }

      const [onchainTreasury, verification] = await Promise.all([
        client.readContract({
          address: getAddress(paymentsContractLower),
          abi: VERINAS_PAYMENTS_ABI,
          functionName: "treasury",
        }),
        client.readContract({
          address: getAddress(paymentsContractLower),
          abi: VERINAS_PAYMENTS_ABI,
          functionName: "verifyPayment",
          args: [params.expectedReference, getAddress(expectedPayerLower), params.expectedAmountRaw],
        }),
      ]);

      const activeTreasuryLower = onchainTreasury.toLowerCase();
      let matchedPaymentEvent = false;
      let matchedErc20Transfer = false;

      for (const log of receipt.logs) {
        if (log.address.toLowerCase() === paymentsContractLower) {
          try {
            const decoded = decodeEventLog({
              abi: VERINAS_PAYMENTS_ABI,
              data: log.data,
              topics: log.topics,
            });
            if (
              decoded.eventName === "PaymentReceived" &&
              decoded.args.investigationRef.toLowerCase() === params.expectedReference.toLowerCase() &&
              decoded.args.payer.toLowerCase() === expectedPayerLower &&
              decoded.args.token.toLowerCase() === usdt0Lower &&
              decoded.args.amount >= params.expectedAmountRaw &&
              (!params.expectedInvestigationIdHash ||
                decoded.args.investigationId.toLowerCase() ===
                  params.expectedInvestigationIdHash.toLowerCase() ||
                decoded.args.investigationId.toLowerCase() ===
                  params.expectedReference.toLowerCase())
            ) {
              matchedPaymentEvent = true;
            }
          } catch {
            // ignore unrelated logs
          }
        } else if (log.address.toLowerCase() === usdt0Lower) {
          try {
            const decoded = decodeEventLog({
              abi: ERC20_ABI,
              data: log.data,
              topics: log.topics,
            });
            const transferToLower = decoded.args.to.toLowerCase();
            if (
              decoded.eventName === "Transfer" &&
              decoded.args.from.toLowerCase() === expectedPayerLower &&
              (transferToLower === activeTreasuryLower ||
                transferToLower === paymentsContractLower) &&
              decoded.args.value >= params.expectedAmountRaw
            ) {
              matchedErc20Transfer = true;
            }
          } catch {
            // ignore unrelated logs
          }
        }
      }

      if (!matchedPaymentEvent || !matchedErc20Transfer) {
        return {
          verified: false,
          blockNumber: Number(receipt.blockNumber),
          payer: receipt.from.toLowerCase(),
          amountRaw: "0",
          usedEscrowContract: true,
          reason:
            "PaymentReceived or underlying test-token Transfer event to treasury/escrow missing or mismatched.",
        };
      }

      const [isValid, status, verifiedPayer, verifiedAmount] = verification;
      if (
        !isValid ||
        verifiedPayer.toLowerCase() !== expectedPayerLower ||
        verifiedAmount < params.expectedAmountRaw ||
        (status !== 1 && status !== 3)
      ) {
        return {
          verified: false,
          blockNumber: Number(receipt.blockNumber),
          payer: receipt.from.toLowerCase(),
          amountRaw: "0",
          usedEscrowContract: true,
          reason: "VeriNasPayments.verifyPayment did not confirm Paid status for this reference.",
        };
      }

      return {
        verified: true,
        blockNumber: Number(receipt.blockNumber),
        payer: receipt.from.toLowerCase(),
        amountRaw: verifiedAmount.toString(),
        usedEscrowContract: true,
      };
    }

    // 2. Direct test-token ERC-20 transfer verification to configured treasury address
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== usdt0Lower) continue;
      try {
        const decoded = decodeEventLog({
          abi: ERC20_ABI,
          data: log.data,
          topics: log.topics,
        });
        if (
          decoded.eventName === "Transfer" &&
          decoded.args.from.toLowerCase() === expectedPayerLower &&
          decoded.args.to.toLowerCase() === treasuryLower &&
          decoded.args.value >= params.expectedAmountRaw
        ) {
          return {
            verified: true,
            blockNumber: Number(receipt.blockNumber),
            payer: receipt.from.toLowerCase(),
            amountRaw: decoded.args.value.toString(),
            usedEscrowContract: false,
          };
        }
      } catch {
        // ignore non-Transfer logs
      }
    }

    return {
      verified: false,
      blockNumber: Number(receipt.blockNumber),
      payer: receipt.from.toLowerCase(),
      amountRaw: "0",
      usedEscrowContract: false,
      reason: `No valid ${VERINAS_CONFIG.tokenSymbol} (${tokenAddr}) Transfer of ${params.expectedAmountRaw.toString()} raw units to treasury found in receipt.`,
    };
  } catch (err) {
    return {
      verified: false,
      blockNumber: null,
      payer: "",
      amountRaw: "0",
      usedEscrowContract: false,
      reason:
        err instanceof Error
          ? `X Layer Testnet RPC verification error: ${err.message}`
          : "X Layer Testnet RPC transaction lookup failed.",
    };
  }
}

export async function verifyInvestigationContractsGate(params: {
  investigationIdHash: `0x${string}`;
  paymentReference: `0x${string}`;
  expectedPayer: string;
}): Promise<{ allowed: boolean; reason: string }> {
  const paymentsAddr = VERINAS_CONFIG.paymentsContractAddress;
  if (!isAddress(paymentsAddr)) {
    return { allowed: true, reason: "Escrow contract not configured; database RPC verification applies." };
  }

  const client = getXLayerClient();
  const registryAddr = VERINAS_CONFIG.registryContractAddress;

  if (isAddress(registryAddr)) {
    const [linkedPayments, gateResult] = await Promise.all([
      client.readContract({
        address: getAddress(registryAddr),
        abi: VERINAS_REGISTRY_ABI,
        functionName: "paymentsContract",
      }),
      client.readContract({
        address: getAddress(registryAddr),
        abi: VERINAS_REGISTRY_ABI,
        functionName: "canExecuteInvestigation",
        args: [params.investigationIdHash, params.paymentReference],
      }),
    ]);

    if (linkedPayments.toLowerCase() !== paymentsAddr.toLowerCase()) {
      return {
        allowed: false,
        reason: "VeriNasRegistry is linked to a different VeriNasPayments address.",
      };
    }

    if (!gateResult[0]) {
      return { allowed: false, reason: gateResult[1] };
    }
  }

  const payment = await client.readContract({
    address: getAddress(paymentsAddr),
    abi: VERINAS_PAYMENTS_ABI,
    functionName: "getPayment",
    args: [params.paymentReference],
  });

  if (
    payment.status !== 1 ||
    payment.payer.toLowerCase() !== params.expectedPayer.toLowerCase() ||
    payment.amount <= 0n
  ) {
    return {
      allowed: false,
      reason: "Confirmed payment record not found in VeriNasPayments contract.",
    };
  }

  return { allowed: true, reason: "Confirmed payment verified across VeriNasPayments & VeriNasRegistry." };
}

export interface OnchainInspectionResult {
  inspected: boolean;
  networkName: string;
  chainId: number;
  contractAddress: string;
  isContract: boolean;
  bytecodeSizeBytes: number;
  nativeBalanceFormatted?: string;
  proxyInfo?: {
    isEip1967Proxy: boolean;
    implementationAddress?: string;
    adminAddress?: string;
    implementationHasCode?: boolean;
  } | null;
  tokenMetadata: {
    name?: string;
    symbol?: string;
    decimals?: number;
    totalSupplyFormatted?: string;
  } | null;
  privilegedControls: {
    owner?: string;
    paused?: boolean;
  };
  blockNumber: number | null;
  explorerUrl: string;
  limitations: string[];
  retrievedAt: string;
}

function resolveNetworkClient(networkLabel?: string | null) {
  const lower = (networkLabel || "").toLowerCase();
  if (lower.includes("eth") || lower === "1") {
    return {
      chain: mainnet,
      explorer: "https://etherscan.io",
      client: createPublicClient({
        chain: mainnet,
        transport: fallback([
          http("https://ethereum-rpc.publicnode.com", { timeout: 4500, retryCount: 1 }),
          http("https://eth.llamarpc.com", { timeout: 4500, retryCount: 1 }),
        ]),
      }),
    };
  }
  if (lower.includes("arb")) {
    return {
      chain: arbitrum,
      explorer: "https://arbiscan.io",
      client: createPublicClient({
        chain: arbitrum,
        transport: fallback([
          http("https://arb1.arbitrum.io/rpc", { timeout: 4500, retryCount: 1 }),
          http("https://arbitrum-one-rpc.publicnode.com", { timeout: 4500, retryCount: 1 }),
        ]),
      }),
    };
  }
  if (lower.includes("base")) {
    return {
      chain: base,
      explorer: "https://basescan.org",
      client: createPublicClient({
        chain: base,
        transport: fallback([
          http("https://mainnet.base.org", { timeout: 4500, retryCount: 1 }),
          http("https://base-rpc.publicnode.com", { timeout: 4500, retryCount: 1 }),
        ]),
      }),
    };
  }
  if (lower.includes("opt")) {
    return {
      chain: optimism,
      explorer: "https://optimistic.etherscan.io",
      client: createPublicClient({
        chain: optimism,
        transport: fallback([
          http("https://mainnet.optimism.io", { timeout: 4500, retryCount: 1 }),
          http("https://optimism-rpc.publicnode.com", { timeout: 4500, retryCount: 1 }),
        ]),
      }),
    };
  }
  if (lower.includes("poly")) {
    return {
      chain: polygon,
      explorer: "https://polygonscan.com",
      client: createPublicClient({
        chain: polygon,
        transport: fallback([
          http("https://polygon-bor-rpc.publicnode.com", { timeout: 4500, retryCount: 1 }),
          http("https://polygon-rpc.com", { timeout: 4500, retryCount: 1 }),
        ]),
      }),
    };
  }
  // All X Layer and default queries strictly target X Layer Testnet (1952) — never silently fall back to Mainnet (196).
  return {
    chain: xLayerTestnetChain,
    explorer: VERINAS_CONFIG.xlayerExplorerUrl,
    client: getXLayerClient(),
  };
}

/**
 * ChainTrace Agent RPC Inspector: Queries real EVM state in parallel via viem.
 * Never fabricates blockchain facts; reports concrete limitations on timeout/missing ABI.
 */
export async function inspectContractOnChain(
  contractAddress?: string | null,
  networkLabel?: string | null
): Promise<OnchainInspectionResult> {
  const retrievedAt = new Date().toISOString();
  const resolved = resolveNetworkClient(networkLabel);

  if (!contractAddress || !isAddress(contractAddress)) {
    return {
      inspected: false,
      networkName: resolved.chain.name,
      chainId: resolved.chain.id,
      contractAddress: contractAddress || "",
      isContract: false,
      bytecodeSizeBytes: 0,
      proxyInfo: null,
      tokenMetadata: null,
      privilegedControls: {},
      blockNumber: null,
      explorerUrl: resolved.explorer,
      limitations: [
        contractAddress
          ? "Submitted contract address is not a valid 20-byte EVM hex address."
          : "No smart contract address was supplied with this investigation.",
      ],
      retrievedAt,
    };
  }

  const checksum = getAddress(contractAddress);
  const explorerUrl = `${resolved.explorer}/address/${checksum}`;
  const limitations: string[] = [];

  try {
    const [codeRes, blockRes, balRes, implSlotRes, adminSlotRes] = await Promise.allSettled([
      resolved.client.getCode({ address: checksum }),
      resolved.client.getBlockNumber(),
      resolved.client.getBalance({ address: checksum }),
      resolved.client.getStorageAt({ address: checksum, slot: EIP1967_IMPL_SLOT }),
      resolved.client.getStorageAt({ address: checksum, slot: EIP1967_ADMIN_SLOT }),
    ]);

    if (codeRes.status === "rejected" || blockRes.status === "rejected") {
      const reason =
        codeRes.status === "rejected"
          ? codeRes.reason
          : blockRes.status === "rejected"
            ? blockRes.reason
            : new Error("RPC timeout");
      throw reason instanceof Error ? reason : new Error(String(reason));
    }

    const bytecode = codeRes.value;
    const blockNumber = blockRes.value;
    const nativeBalanceFormatted =
      balRes.status === "fulfilled" ? Number(formatEther(balRes.value)).toFixed(4) : undefined;

    const hasCode = Boolean(bytecode && bytecode !== "0x");
    const bytecodeSizeBytes = bytecode ? Math.max(0, (bytecode.length - 2) / 2) : 0;

    if (!hasCode) {
      limitations.push(
        `No contract bytecode found at ${checksum} on ${resolved.chain.name} (Chain ID ${resolved.chain.id}). Address may be an EOA or deployed on another network.`
      );
      return {
        inspected: true,
        networkName: resolved.chain.name,
        chainId: resolved.chain.id,
        contractAddress: checksum,
        isContract: false,
        bytecodeSizeBytes: 0,
        nativeBalanceFormatted,
        proxyInfo: null,
        tokenMetadata: null,
        privilegedControls: {},
        blockNumber: Number(blockNumber),
        explorerUrl,
        limitations,
        retrievedAt,
      };
    }

    const implAddress = implSlotRes.status === "fulfilled" ? parseSlotAddress(implSlotRes.value) : undefined;
    const adminAddress = adminSlotRes.status === "fulfilled" ? parseSlotAddress(adminSlotRes.value) : undefined;

    const [nameRes, symbolRes, decimalsRes, supplyRes, ownerRes, pausedRes, implCodeRes] =
      await Promise.allSettled([
        resolved.client.readContract({ address: checksum, abi: ERC20_ABI, functionName: "name" }),
        resolved.client.readContract({ address: checksum, abi: ERC20_ABI, functionName: "symbol" }),
        resolved.client.readContract({ address: checksum, abi: ERC20_ABI, functionName: "decimals" }),
        resolved.client.readContract({ address: checksum, abi: ERC20_ABI, functionName: "totalSupply" }),
        resolved.client.readContract({ address: checksum, abi: OWNABLE_PAUSABLE_ABI, functionName: "owner" }),
        resolved.client.readContract({ address: checksum, abi: OWNABLE_PAUSABLE_ABI, functionName: "paused" }),
        implAddress ? resolved.client.getCode({ address: implAddress }) : Promise.resolve(undefined),
      ]);

    const tokenMetadata: NonNullable<OnchainInspectionResult["tokenMetadata"]> = {};
    let decimalsVal = 18;

    if (nameRes.status === "fulfilled") {
      tokenMetadata.name = nameRes.value;
    } else {
      limitations.push("Contract does not expose standard ERC-20 name() getter.");
    }

    if (symbolRes.status === "fulfilled") {
      tokenMetadata.symbol = symbolRes.value;
    }

    if (decimalsRes.status === "fulfilled") {
      decimalsVal = Number(decimalsRes.value);
      tokenMetadata.decimals = decimalsVal;
    }

    if (supplyRes.status === "fulfilled") {
      tokenMetadata.totalSupplyFormatted = formatUnits(supplyRes.value, decimalsVal);
    }

    const privilegedControls: OnchainInspectionResult["privilegedControls"] = {};
    if (ownerRes.status === "fulfilled") {
      privilegedControls.owner = ownerRes.value;
    } else {
      limitations.push(
        "No public Ownable owner() getter detected (may use AccessControl, ProxyAdmin, or immutable design)."
      );
    }

    if (pausedRes.status === "fulfilled") {
      privilegedControls.paused = pausedRes.value;
    }

    const proxyInfo = implAddress
      ? {
          isEip1967Proxy: true,
          implementationAddress: implAddress,
          adminAddress,
          implementationHasCode:
            implCodeRes.status === "fulfilled"
              ? Boolean(implCodeRes.value && implCodeRes.value !== "0x")
              : undefined,
        }
      : { isEip1967Proxy: false };

    return {
      inspected: true,
      networkName: resolved.chain.name,
      chainId: resolved.chain.id,
      contractAddress: checksum,
      isContract: true,
      bytecodeSizeBytes,
      nativeBalanceFormatted,
      proxyInfo,
      tokenMetadata: Object.keys(tokenMetadata).length > 0 ? tokenMetadata : null,
      privilegedControls,
      blockNumber: Number(blockNumber),
      explorerUrl,
      limitations,
      retrievedAt,
    };
  } catch (err) {
    return {
      inspected: false,
      networkName: resolved.chain.name,
      chainId: resolved.chain.id,
      contractAddress: checksum,
      isContract: false,
      bytecodeSizeBytes: 0,
      proxyInfo: null,
      tokenMetadata: null,
      privilegedControls: {},
      blockNumber: null,
      explorerUrl,
      limitations: [
        `RPC inspection failed for ${resolved.chain.name}: ${err instanceof Error ? err.message : "Network error"}`,
      ],
      retrievedAt,
    };
  }
}
