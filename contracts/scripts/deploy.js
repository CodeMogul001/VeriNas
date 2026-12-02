// MAINNET DEPLOYMENT SCRIPT — DO NOT RUN WITHOUT EXPLICIT APPROVAL.
// Requires: XLAYER_RPC_URL, DEPLOYER_PRIVATE_KEY, USDT0_CONTRACT_ADDRESS,
//           VERINAS_TREASURY_ADDRESS, VERINAS_OWNER_ADDRESS, PRICE_BASE_UNITS
// It refuses to run unless CONFIRM_MAINNET_DEPLOY=I_APPROVE and prints a summary first.
const { ethers, network } = require("hardhat");

async function main() {
  const need = ["USDT0_CONTRACT_ADDRESS", "VERINAS_TREASURY_ADDRESS", "VERINAS_OWNER_ADDRESS", "PRICE_BASE_UNITS"];
  for (const k of need) if (!process.env[k]) throw new Error(`Missing ${k}`);
  const chainId = (await ethers.provider.getNetwork()).chainId;
  if (chainId !== 196n) throw new Error(`Refusing: chainId ${chainId} is not X Layer mainnet (196)`);

  const [deployer] = await ethers.getSigners();
  const args = [process.env.USDT0_CONTRACT_ADDRESS, process.env.VERINAS_TREASURY_ADDRESS,
    BigInt(process.env.PRICE_BASE_UNITS), process.env.VERINAS_OWNER_ADDRESS];
  const token = new ethers.Contract(args[0], ["function decimals() view returns (uint8)", "function symbol() view returns (string)"], ethers.provider);
  console.log({ network: network.name, chainId: chainId.toString(), deployer: deployer.address,
    token: args[0], tokenSymbol: await token.symbol(), tokenDecimals: Number(await token.decimals()),
    treasury: args[1], priceBaseUnits: args[2].toString(), owner: args[3] });

  if (process.env.CONFIRM_MAINNET_DEPLOY !== "I_APPROVE") {
    console.log("Dry run only. Set CONFIRM_MAINNET_DEPLOY=I_APPROVE to broadcast.");
    return;
  }
  const c = await (await ethers.getContractFactory("VeriNasPayments")).deploy(...args);
  await c.waitForDeployment();
  console.log("Deployed VeriNasPayments at", await c.getAddress(), "tx", c.deploymentTransaction().hash);
  console.log("Now verify the code and independently confirm the receipt before setting VERINAS_PAYMENTS_CONTRACT.");
}
main().catch((e) => { console.error(e); process.exit(1); });
