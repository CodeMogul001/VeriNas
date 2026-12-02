// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Ownable2Step, Ownable} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title VeriNasPayments
/// @notice Fixed-price, pay-per-investigation payments in a single ERC-20 (USDT0 on X Layer).
///         Funds go straight from payer to treasury; the contract never holds balances (no escrow).
/// @dev NOT AUDITED. Review before any mainnet use.
contract VeriNasPayments is Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable token;
    address public treasury;
    uint256 public price;

    /// investigationId => payer (zero if unpaid)
    mapping(bytes32 => address) public paidBy;

    event InvestigationPaid(
        bytes32 indexed investigationId,
        address indexed payer,
        address indexed token,
        uint256 amount,
        address treasury
    );
    event PriceUpdated(uint256 oldPrice, uint256 newPrice);
    event TreasuryUpdated(address indexed oldTreasury, address indexed newTreasury);

    error ZeroAddress();
    error ZeroPrice();
    error ZeroId();
    error AlreadyPaid(bytes32 investigationId);
    error UnexpectedPrice(uint256 expected, uint256 actual);

    constructor(address token_, address treasury_, uint256 price_, address owner_) Ownable(owner_) {
        if (token_ == address(0) || treasury_ == address(0) || owner_ == address(0)) revert ZeroAddress();
        if (price_ == 0) revert ZeroPrice();
        token = IERC20(token_);
        treasury = treasury_;
        price = price_;
    }

    /// @param investigationId unique id created by the backend
    /// @param expectedPrice price shown to the user; reverts if the price changed meanwhile,
    ///        so the user is never charged more than what they confirmed.
    function pay(bytes32 investigationId, uint256 expectedPrice) external whenNotPaused nonReentrant {
        if (investigationId == bytes32(0)) revert ZeroId();
        if (paidBy[investigationId] != address(0)) revert AlreadyPaid(investigationId);
        uint256 current = price;
        if (expectedPrice != current) revert UnexpectedPrice(expectedPrice, current);

        paidBy[investigationId] = msg.sender;
        address to = treasury;
        token.safeTransferFrom(msg.sender, to, current);

        emit InvestigationPaid(investigationId, msg.sender, address(token), current, to);
    }

    function setPrice(uint256 newPrice) external onlyOwner {
        if (newPrice == 0) revert ZeroPrice();
        emit PriceUpdated(price, newPrice);
        price = newPrice;
    }

    function setTreasury(address newTreasury) external onlyOwner {
        if (newTreasury == address(0)) revert ZeroAddress();
        emit TreasuryUpdated(treasury, newTreasury);
        treasury = newTreasury;
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
