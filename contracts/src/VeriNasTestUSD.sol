// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

/**
 * @title VeriNasTestUSD
 * @notice Dedicated X Layer Testnet (Chain ID 1952) 6-decimal test stablecoin for VeriNas.
 * @dev Strictly for testing payments and smart-contract escrow on X Layer Testnet. Has no real monetary value.
 */
contract VeriNasTestUSD is ERC20, AccessControl {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    uint8 private constant TOKEN_DECIMALS = 6;

    uint256 public faucetAmount = 10_000_000; // 10.00 vUSDT (6 decimals)
    uint256 public faucetCooldown = 1 hours;
    bool public faucetEnabled = true;

    mapping(address => uint256) public lastFaucetClaimAt;

    event TestTokensMinted(address indexed to, uint256 amount, bool viaFaucet);
    event FaucetConfigured(uint256 amount, uint256 cooldown, bool enabled);

    error ZeroAddress();
    error InvalidAmount();
    error FaucetDisabled();
    error FaucetCooldownActive(uint256 nextClaimTimestamp);

    constructor(address _admin) ERC20("VeriNas Test USD", "vUSDT") {
        if (_admin == address(0)) {
            revert ZeroAddress();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(MINTER_ROLE, _admin);
    }

    function decimals() public pure override returns (uint8) {
        return TOKEN_DECIMALS;
    }

    /**
     * @notice Controlled minting for test wallets by authorized minters.
     */
    function mint(address to, uint256 amount) external onlyRole(MINTER_ROLE) {
        if (to == address(0)) revert ZeroAddress();
        if (amount == 0) revert InvalidAmount();
        _mint(to, amount);
        emit TestTokensMinted(to, amount, false);
    }

    /**
     * @notice Self-service testnet faucet allowing evaluators to mint test vUSDT subject to cooldown.
     */
    function faucet() external {
        if (!faucetEnabled) revert FaucetDisabled();
        uint256 lastClaim = lastFaucetClaimAt[msg.sender];
        if (lastClaim != 0 && block.timestamp < lastClaim + faucetCooldown) {
            revert FaucetCooldownActive(lastClaim + faucetCooldown);
        }
        lastFaucetClaimAt[msg.sender] = block.timestamp;
        _mint(msg.sender, faucetAmount);
        emit TestTokensMinted(msg.sender, faucetAmount, true);
    }

    function canClaimFaucet(address account)
        external
        view
        returns (bool eligible, uint256 nextClaimTimestamp)
    {
        if (!faucetEnabled) {
            return (false, 0);
        }
        uint256 lastClaim = lastFaucetClaimAt[account];
        if (lastClaim == 0 || block.timestamp >= lastClaim + faucetCooldown) {
            return (true, block.timestamp);
        }
        return (false, lastClaim + faucetCooldown);
    }

    function setFaucetConfig(uint256 amount, uint256 cooldown, bool enabled)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (amount == 0) revert InvalidAmount();
        faucetAmount = amount;
        faucetCooldown = cooldown;
        faucetEnabled = enabled;
        emit FaucetConfigured(amount, cooldown, enabled);
    }
}
