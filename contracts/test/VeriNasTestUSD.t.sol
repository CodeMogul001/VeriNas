// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {VeriNasTestUSD} from "../src/VeriNasTestUSD.sol";

contract VeriNasTestUSDTest is Test {
    VeriNasTestUSD public token;
    address public admin = address(0xA11CE);
    address public tester = address(0xBEEF);
    address public outsider = address(0xBAD);

    function setUp() public {
        token = new VeriNasTestUSD(admin);
    }

    function testMetadataAndDecimals() public view {
        assertEq(token.name(), "VeriNas Test USD");
        assertEq(token.symbol(), "vUSDT");
        assertEq(token.decimals(), 6);
    }

    function testControlledMinting() public {
        vm.prank(outsider);
        vm.expectRevert();
        token.mint(tester, 1_000_000);

        vm.prank(admin);
        token.mint(tester, 5_000_000);
        assertEq(token.balanceOf(tester), 5_000_000);
    }

    function testFaucetAndCooldown() public {
        vm.prank(tester);
        token.faucet();
        assertEq(token.balanceOf(tester), 10_000_000);

        vm.prank(tester);
        vm.expectRevert();
        token.faucet();

        vm.warp(block.timestamp + 1 hours + 1);
        vm.prank(tester);
        token.faucet();
        assertEq(token.balanceOf(tester), 20_000_000);
    }
}
