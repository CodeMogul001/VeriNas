import fs from "fs";
import path from "path";
import dotenv from "dotenv";
import {
  createPublicClient,
  createWalletClient,
  defineChain,
  fallback,
  formatEther,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseUnits,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { compileVeriNasContracts } from "./compile-contracts.ts";

dotenv.config();

const XLAYER_TESTNET_CHAIN_ID = 1952;
const DEFAULT_RPC_URL = "https://testrpc.xlayer.tech/terigon";
const DEFAULT_ALT_RPC_URL = "https://xlayertestrpc.okx.com/terigon";
const DEFAULT_EXPLORER_URL = "https://www.okx.com/web3/explorer/xlayer-test";
const MAINNET_USDT0 = "0x779Ded0c9e1022225f8E0630b35a9b54bE713736".toLowerCase();
const TOKEN_DECIMALS = 6;
const DEFAULT_PRICE_DISPLAY = "5.00";

function resolveInitialPriceRaw(): { display: string; raw: bigint } {
  if (process.env.VERINAS_INITIAL_PRICE_RAW) {
    const raw = BigInt(process.env.VERINAS_INITIAL_PRICE_RAW);
    if (raw <= 0n) {
      throw new Error("VERINAS_INITIAL_PRICE_RAW must be greater than zero.");
    }
    return {
      display: formatUnits(raw, TOKEN_DECIMALS),
      raw,
    };
  }
  const display = (process.env.VERINAS_FIXED_PRICE_USDT0 || DEFAULT_PRICE_DISPLAY).trim();
  const raw = parseUnits(display, TOKEN_DECIMALS);
  if (raw <= 0n) {
    throw new Error("VERINAS_FIXED_PRICE_USDT0 must be greater than zero.");
  }
  return { display, raw };
}

function upsertEnvKeys(updates: Record<string, string>) {
  const envPath = path.resolve(process.cwd(), ".env");
  const examplePath = path.resolve(process.cwd(), ".env.example");
  let content = fs.existsSync(envPath)
    ? fs.readFileSync(envPath, "utf8")
    : fs.existsSync(examplePath)
      ? fs.readFileSync(examplePath, "utf8")
      : "";

  for (const [key, value] of Object.entries(updates)) {
    const line = `${key}="${value}"`;
    const regex = new RegExp(`^${key}=.*$`, "m");
    if (regex.test(content)) {
      content = content.replace(regex, line);
    } else {
      content = content.endsWith("\n") || content.length === 0 ? `${content}${line}\n` : `${content}\n${line}\n`;
    }
  }
  fs.writeFileSync(envPath, content, "utf8");
}

async function verifyContractBytecodeExists(
  publicClient: ReturnType<typeof createPublicClient>,
  contractAddress: Address,
  label: string
): Promise<number> {
  const code = await publicClient.getCode({ address: contractAddress });
  if (!code || code === "0x") {
    throw new Error(`Verification failed: no deployed bytecode found at ${label} (${contractAddress}).`);
  }
  return (code.length - 2) / 2;
}

async function main() {
  const checkOnly = process.argv.includes("--check");
  const onlyPayments = process.argv.includes("--only=payments");
  const writeEnv = process.argv.includes("--write-env") || fs.existsSync(path.resolve(process.cwd(), ".env"));

  const rpcUrl = process.env.XLAYER_RPC_URL || DEFAULT_RPC_URL;
  const altRpcUrl = process.env.XLAYER_ALT_RPC_URL || DEFAULT_ALT_RPC_URL;
  const explorerUrl = process.env.XLAYER_EXPLORER_URL || DEFAULT_EXPLORER_URL;
  const configuredChainId = Number(process.env.XLAYER_CHAIN_ID || XLAYER_TESTNET_CHAIN_ID);

  if (configuredChainId !== XLAYER_TESTNET_CHAIN_ID) {
    throw new Error(
      `Refusing to deploy: XLAYER_CHAIN_ID must be ${XLAYER_TESTNET_CHAIN_ID} (X Layer Testnet), got ${configuredChainId}. Mainnet (196) deployment is prohibited.`
    );
  }

  if (
    rpcUrl.includes("https://rpc.xlayer.tech") ||
    rpcUrl.includes("https://xlayerrpc.okx.com")
  ) {
    throw new Error(
      "Refusing to deploy: XLAYER_RPC_URL points to X Layer Mainnet. Use https://testrpc.xlayer.tech/terigon."
    );
  }

  const xLayerTestnet = defineChain({
    id: XLAYER_TESTNET_CHAIN_ID,
    name: "X Layer Testnet",
    nativeCurrency: { name: "OKB", symbol: "OKB", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl, altRpcUrl] } },
    blockExplorers: { default: { name: "OKX X Layer Testnet Explorer", url: explorerUrl } },
    testnet: true,
  });

  const publicClient = createPublicClient({
    chain: xLayerTestnet,
    transport: fallback([
      http(rpcUrl, { timeout: 10_000 }),
      http(altRpcUrl, { timeout: 10_000 }),
    ]),
  });

  const [liveChainId, latestBlock] = await Promise.all([
    publicClient.getChainId(),
    publicClient.getBlockNumber(),
  ]);

  if (liveChainId !== XLAYER_TESTNET_CHAIN_ID) {
    throw new Error(
      `RPC endpoint ${rpcUrl} returned chain ID ${liveChainId}, expected ${XLAYER_TESTNET_CHAIN_ID} (X Layer Testnet).`
    );
  }

  const price = resolveInitialPriceRaw();
  console.log(
    `✓ Connected to X Layer Testnet RPC (${rpcUrl}) | Chain ID: ${liveChainId} | Block #${latestBlock.toString()}`
  );
  console.log(
    `✓ Target Investigation Price: ${price.display} vUSDT (${price.raw.toString()} raw 6-decimal units)`
  );

  console.log("Compiling Solidity contracts...");
  const compiled = compileVeriNasContracts();
  for (const name of ["VeriNasTestUSD", "VeriNasPayments", "VeriNasRegistry"] as const) {
    const c = compiled[name];
    console.log(
      `✓ Ready: ${name} (${(c.bytecode.length - 2) / 2} bytes bytecode, ${c.abi.length} ABI entries)`
    );
  }

  const rawPrivateKey = (process.env.DEPLOYER_PRIVATE_KEY || process.env.PRIVATE_KEY || "").trim();
  const adminRaw = (process.env.VERINAS_ADMIN_ADDRESS || "").trim();
  const treasuryRaw = (process.env.VERINAS_TREASURY_ADDRESS || "").trim();

  if (checkOnly) {
    const missing: string[] = [];
    if (!/^0x[0-9a-fA-F]{64}$/.test(rawPrivateKey)) {
      missing.push("DEPLOYER_PRIVATE_KEY (0x-prefixed 32-byte key funded with X Layer Testnet OKB)");
    }
    if (!isAddress(adminRaw)) {
      missing.push("VERINAS_ADMIN_ADDRESS (valid EVM address for DEFAULT_ADMIN_ROLE & PUBLISHER_ROLE)");
    }
    if (!isAddress(treasuryRaw)) {
      missing.push("VERINAS_TREASURY_ADDRESS (valid EVM address receiving withdrawn vUSDT fees)");
    }

    if (missing.length > 0) {
      console.log("\nPreflight check complete. Missing credentials/addresses required to broadcast:");
      for (const item of missing) {
        console.log(`  - ${item}`);
      }
      return;
    }

    const account = privateKeyToAccount(rawPrivateKey as Hex);
    const balance = await publicClient.getBalance({ address: account.address });
    console.log(`✓ Deployer wallet: ${account.address} | OKB balance: ${formatEther(balance)} OKB`);
    if (balance === 0n) {
      console.log("⚠ Deployer has 0 OKB on X Layer Testnet. Claim gas at https://web3.okx.com/xlayer/faucet");
    }
    return;
  }

  if (!/^0x[0-9a-fA-F]{64}$/.test(rawPrivateKey)) {
    throw new Error(
      "Missing or invalid DEPLOYER_PRIVATE_KEY (must be a 0x-prefixed 32-byte private key funded with X Layer Testnet OKB gas)."
    );
  }
  if (!isAddress(adminRaw) || !isAddress(treasuryRaw)) {
    throw new Error(
      "VERINAS_ADMIN_ADDRESS and VERINAS_TREASURY_ADDRESS must both be set to valid EVM addresses."
    );
  }

  const admin = getAddress(adminRaw);
  const treasury = getAddress(treasuryRaw);

  const account = privateKeyToAccount(rawPrivateKey as Hex);
  const balance = await publicClient.getBalance({ address: account.address });
  console.log(`Deployer: ${account.address} | Balance: ${formatEther(balance)} OKB`);
  if (balance === 0n) {
    throw new Error(
      `Deployer wallet ${account.address} has 0 OKB on X Layer Testnet. Fund it via https://web3.okx.com/xlayer/faucet before deploying.`
    );
  }

  const walletClient = createWalletClient({
    account,
    chain: xLayerTestnet,
    transport: http(rpcUrl, { timeout: 25_000 }),
  });

  // 1. Resolve or deploy VeriNasTestUSD (vUSDT, 6 decimals)
  let tokenAddress: Address;
  let tokenTxHash: Hex | null = null;
  let tokenBlockNumber: number | null = null;
  const envToken = (process.env.USDT0_CONTRACT_ADDRESS || "").trim();

  if (envToken) {
    if (!isAddress(envToken) || envToken.toLowerCase() === MAINNET_USDT0) {
      throw new Error(
        "USDT0_CONTRACT_ADDRESS is invalid or points to Mainnet USDT0. Leave empty to deploy VeriNasTestUSD (vUSDT)."
      );
    }
    tokenAddress = getAddress(envToken);
    await verifyContractBytecodeExists(publicClient, tokenAddress, "USDT0_CONTRACT_ADDRESS");
    console.log(`✓ Verified existing test token contract: ${tokenAddress}`);
  } else {
    console.log("Deploying VeriNasTestUSD (vUSDT, 6 decimals)...");
    tokenTxHash = await walletClient.deployContract({
      abi: compiled.VeriNasTestUSD.abi,
      bytecode: compiled.VeriNasTestUSD.bytecode,
      args: [admin],
    });
    const tokenReceipt = await publicClient.waitForTransactionReceipt({ hash: tokenTxHash });
    if (!tokenReceipt.contractAddress || tokenReceipt.status !== "success") {
      throw new Error(`VeriNasTestUSD deployment failed (tx: ${tokenTxHash})`);
    }
    tokenAddress = getAddress(tokenReceipt.contractAddress);
    tokenBlockNumber = Number(tokenReceipt.blockNumber);
    const tokenCodeBytes = await verifyContractBytecodeExists(publicClient, tokenAddress, "VeriNasTestUSD");
    console.log(
      `✓ VeriNasTestUSD (vUSDT) deployed & verified (${tokenCodeBytes} bytes): ${tokenAddress} | block #${tokenBlockNumber} | tx: ${explorerUrl}/tx/${tokenTxHash}`
    );
  }

  const deployedDecimals = await publicClient.readContract({
    address: tokenAddress,
    abi: compiled.VeriNasTestUSD.abi,
    functionName: "decimals",
  });
  if (Number(deployedDecimals) !== TOKEN_DECIMALS) {
    throw new Error(
      `Expected payment token decimals=${TOKEN_DECIMALS}, got ${String(deployedDecimals)}`
    );
  }

  // 2. Deploy VeriNasPayments with fixed price = 5 vUSDT (5_000_000 raw units)
  console.log(
    `Deploying VeriNasPayments (paymentToken=${tokenAddress}, treasury=${treasury}, admin=${admin}, fixedPrice=${price.raw.toString()})...`
  );
  const payTxHash = await walletClient.deployContract({
    abi: compiled.VeriNasPayments.abi,
    bytecode: compiled.VeriNasPayments.bytecode,
    args: [tokenAddress, treasury, admin, price.raw],
  });
  const payReceipt = await publicClient.waitForTransactionReceipt({ hash: payTxHash });
  if (!payReceipt.contractAddress || payReceipt.status !== "success") {
    throw new Error(`VeriNasPayments deployment failed (tx: ${payTxHash})`);
  }
  const paymentsAddress = getAddress(payReceipt.contractAddress);
  const payBlockNumber = Number(payReceipt.blockNumber);
  const payCodeBytes = await verifyContractBytecodeExists(publicClient, paymentsAddress, "VeriNasPayments");

  const [onchainOwner, onchainToken, onchainTreasury, onchainPrice, onchainDirect] = await Promise.all([
    publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "owner",
    }) as Promise<Address>,
    publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "paymentToken",
    }) as Promise<Address>,
    publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "treasury",
    }) as Promise<Address>,
    publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "fixedPrice",
    }) as Promise<bigint>,
    publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "directTreasurySettlement",
    }) as Promise<boolean>,
  ]);

  if (
    onchainOwner.toLowerCase() !== admin.toLowerCase() ||
    onchainToken.toLowerCase() !== tokenAddress.toLowerCase() ||
    onchainTreasury.toLowerCase() !== treasury.toLowerCase() ||
    onchainPrice !== price.raw ||
    !onchainDirect
  ) {
    throw new Error("VeriNasPayments constructor state mismatch after deployment.");
  }

  console.log(
    `✓ VeriNasPayments deployed & verified (${payCodeBytes} bytes): ${paymentsAddress} | block #${payBlockNumber} | tx: ${explorerUrl}/tx/${payTxHash}`
  );

  // 3. Deploy VeriNasRegistry unless --only=payments was requested
  let registryAddress: Address | null = null;
  let regTxHash: Hex | null = null;
  let regBlockNumber: number | null = null;
  let linkTxHash: Hex | null = null;
  let linkBlockNumber: number | null = null;

  if (!onlyPayments) {
    console.log("Deploying VeriNasRegistry (connected to VeriNasPayments)...");
    regTxHash = await walletClient.deployContract({
      abi: compiled.VeriNasRegistry.abi,
      bytecode: compiled.VeriNasRegistry.bytecode,
      args: [admin, paymentsAddress],
    });
    const regReceipt = await publicClient.waitForTransactionReceipt({ hash: regTxHash });
    if (!regReceipt.contractAddress || regReceipt.status !== "success") {
      throw new Error(`VeriNasRegistry deployment failed (tx: ${regTxHash})`);
    }
    registryAddress = getAddress(regReceipt.contractAddress);
    regBlockNumber = Number(regReceipt.blockNumber);
    const regCodeBytes = await verifyContractBytecodeExists(publicClient, registryAddress, "VeriNasRegistry");
    console.log(
      `✓ VeriNasRegistry deployed & verified (${regCodeBytes} bytes): ${registryAddress} | block #${regBlockNumber} | tx: ${explorerUrl}/tx/${regTxHash}`
    );

    const defaultAdminRole = (await publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "DEFAULT_ADMIN_ROLE",
    })) as Hex;
    const deployerIsAdmin = (await publicClient.readContract({
      address: paymentsAddress,
      abi: compiled.VeriNasPayments.abi,
      functionName: "hasRole",
      args: [defaultAdminRole, account.address],
    })) as boolean;

    if (deployerIsAdmin) {
      console.log("Linking VeriNasPayments -> VeriNasRegistry via setRegistryContract...");
      linkTxHash = await walletClient.writeContract({
        address: paymentsAddress,
        abi: compiled.VeriNasPayments.abi,
        functionName: "setRegistryContract",
        args: [registryAddress],
      });
      const linkReceipt = await publicClient.waitForTransactionReceipt({ hash: linkTxHash });
      if (linkReceipt.status !== "success") {
        throw new Error(`setRegistryContract failed (tx: ${linkTxHash})`);
      }
      linkBlockNumber = Number(linkReceipt.blockNumber);
      console.log(
        `✓ VeriNasPayments linked to VeriNasRegistry | block #${linkBlockNumber} | tx: ${explorerUrl}/tx/${linkTxHash}`
      );
    } else {
      console.log(
        `⚠ Deployer (${account.address}) != VERINAS_ADMIN_ADDRESS (${admin}). Run payments.setRegistryContract(${registryAddress}) from admin wallet to authorize on-chain payment consumption.`
      );
    }
  }

  // 4. Save deployment manifest (no private keys)
  const deploymentsDir = path.resolve(process.cwd(), "contracts/deployments");
  fs.mkdirSync(deploymentsDir, { recursive: true });
  const manifestPath = path.join(deploymentsDir, "xlayer-testnet-1952.json");
  const manifest = {
    network: "X Layer Testnet",
    chainId: XLAYER_TESTNET_CHAIN_ID,
    rpcUrl,
    explorerUrl,
    deployedAt: new Date().toISOString(),
    deployerAddress: account.address,
    adminAddress: admin,
    treasuryAddress: treasury,
    fixedPriceDisplay: price.display,
    fixedPriceRaw: price.raw.toString(),
    tokenDecimals: TOKEN_DECIMALS,
    contracts: {
      VeriNasTestUSD: {
        address: tokenAddress,
        txHash: tokenTxHash,
        blockNumber: tokenBlockNumber,
        explorerAddressUrl: `${explorerUrl}/address/${tokenAddress}`,
        explorerTxUrl: tokenTxHash ? `${explorerUrl}/tx/${tokenTxHash}` : null,
      },
      VeriNasPayments: {
        address: paymentsAddress,
        txHash: payTxHash,
        blockNumber: payBlockNumber,
        runtimeBytecodeBytes: payCodeBytes,
        explorerAddressUrl: `${explorerUrl}/address/${paymentsAddress}`,
        explorerTxUrl: `${explorerUrl}/tx/${payTxHash}`,
      },
      VeriNasRegistry: registryAddress
        ? {
            address: registryAddress,
            txHash: regTxHash,
            blockNumber: regBlockNumber,
            explorerAddressUrl: `${explorerUrl}/address/${registryAddress}`,
            explorerTxUrl: regTxHash ? `${explorerUrl}/tx/${regTxHash}` : null,
          }
        : null,
    },
    transactions: {
      setRegistryContract: linkTxHash
        ? {
            txHash: linkTxHash,
            blockNumber: linkBlockNumber,
            explorerTxUrl: `${explorerUrl}/tx/${linkTxHash}`,
          }
        : null,
    },
  };
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf8");
  console.log(`\n✓ Deployment manifest saved to ${path.relative(process.cwd(), manifestPath)}`);

  const envUpdates: Record<string, string> = {
    XLAYER_CHAIN_ID: String(XLAYER_TESTNET_CHAIN_ID),
    XLAYER_RPC_URL: rpcUrl,
    XLAYER_ALT_RPC_URL: altRpcUrl,
    XLAYER_EXPLORER_URL: explorerUrl,
    USDT0_CONTRACT_ADDRESS: tokenAddress,
    USDT0_DECIMALS: String(TOKEN_DECIMALS),
    VERINAS_TEST_TOKEN_SYMBOL: "vUSDT",
    VERINAS_FIXED_PRICE_USDT0: price.display,
    VERINAS_PAYMENTS_CONTRACT: paymentsAddress,
    VERINAS_TREASURY_ADDRESS: treasury,
    VERINAS_ADMIN_ADDRESS: admin,
    VERINAS_ALLOW_TESTNET_ESCROW: "true",
  };
  if (registryAddress) {
    envUpdates.VERINAS_REGISTRY_CONTRACT = registryAddress;
  }

  if (writeEnv) {
    upsertEnvKeys(envUpdates);
    console.log("✓ Updated .env with VERINAS_PAYMENTS_CONTRACT and verified testnet settings (no private key written).");
  }

  console.log("\nVerified X Layer Testnet deployment environment values:\n");
  for (const [k, v] of Object.entries(envUpdates)) {
    console.log(`${k}=${v}`);
  }
}

main().catch((err) => {
  console.error("Deployment aborted:", err instanceof Error ? err.message : err);
  process.exit(1);
});
