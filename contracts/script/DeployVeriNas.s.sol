// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {VeriNasTestUSD} from "../src/VeriNasTestUSD.sol";
import {VeriNasPayments} from "../src/VeriNasPayments.sol";
import {VeriNasRegistry} from "../src/VeriNasRegistry.sol";

contract DeployVeriNas is Script {
    uint256 constant XLAYER_TESTNET_CHAIN_ID = 1952;
    uint256 constant LOCAL_ANVIL_CHAIN_ID = 31337;
    uint256 constant DEFAULT_PRICE = 5_000_000; // 5.00 vUSDT (6 decimals)

    error UnsupportedChainForTestnetDeploy(uint256 chainId);

    function run() external {
        if (block.chainid != XLAYER_TESTNET_CHAIN_ID && block.chainid != LOCAL_ANVIL_CHAIN_ID) {
            revert UnsupportedChainForTestnetDeploy(block.chainid);
        }

        address admin = vm.envAddress("VERINAS_ADMIN_ADDRESS");
        address treasury = vm.envAddress("VERINAS_TREASURY_ADDRESS");
        address existingToken = vm.envOr("USDT0_CONTRACT_ADDRESS", address(0));
        uint256 price = vm.envOr("VERINAS_INITIAL_PRICE_RAW", DEFAULT_PRICE);

        vm.startBroadcast();

        address tokenAddress = existingToken;
        if (tokenAddress == address(0)) {
            VeriNasTestUSD testUsd = new VeriNasTestUSD(admin);
            tokenAddress = address(testUsd);
            console2.log("VeriNasTestUSD (vUSDT) deployed at:", tokenAddress);
        } else {
            console2.log("Using configured test token at:", tokenAddress);
        }

        VeriNasPayments payments = new VeriNasPayments(tokenAddress, treasury, admin, price);
        VeriNasRegistry registry = new VeriNasRegistry(admin, address(payments));

        if (payments.hasRole(payments.DEFAULT_ADMIN_ROLE(), msg.sender)) {
            payments.setRegistryContract(address(registry));
            console2.log("Linked VeriNasPayments -> VeriNasRegistry");
        } else {
            console2.log("Pending admin action: VERINAS_ADMIN_ADDRESS must call payments.setRegistryContract(registry)");
        }

        vm.stopBroadcast();

        console2.log("VeriNasPayments deployed at:", address(payments));
        console2.log("VeriNasRegistry deployed at:", address(registry));
        console2.log("Configured fixedPrice (6 decimals):", price);
    }
}
