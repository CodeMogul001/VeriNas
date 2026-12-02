require("@nomicfoundation/hardhat-toolbox");

// Deployment credentials are read from the environment only and are never committed.
// DEPLOYER_PRIVATE_KEY is only needed for the (user-approved) mainnet deployment script.
const networks = {};
if (process.env.XLAYER_RPC_URL && process.env.DEPLOYER_PRIVATE_KEY) {
  networks.xlayer = {
    url: process.env.XLAYER_RPC_URL,
    chainId: 196,
    accounts: [process.env.DEPLOYER_PRIVATE_KEY],
  };
}

module.exports = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 } } },
  networks,
};

// Sandbox/offline fallback: use the npm-distributed solcjs when the native compiler can't be downloaded.
// Set USE_SOLCJS=1 to enable. Normal environments can leave this unset.
if (process.env.USE_SOLCJS === "1") {
  const { subtask } = require("hardhat/config");
  const { TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD } = require("hardhat/builtin-tasks/task-names");
  subtask(TASK_COMPILE_SOLIDITY_GET_SOLC_BUILD, async (args, hre, runSuper) => {
    if (args.solcVersion === "0.8.24") {
      const p = require.resolve("solc/soljson.js");
      return { compilerPath: p, isSolcJs: true, version: "0.8.24", longVersion: "0.8.24+commit.e11b9ed9" };
    }
    return runSuper();
  });
}
