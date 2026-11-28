// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {VeriNasPayments} from "../src/VeriNasPayments.sol";

contract MockUSDT0 is ERC20 {
    constructor() ERC20("VeriNas Test USD", "vUSDT") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract ReentrantToken is ERC20 {
    VeriNasPayments public target;
    bool public attackOnTransferFrom;

    constructor() ERC20("EvilToken", "EVIL") {}

    function setTarget(VeriNasPayments _target) external {
        target = _target;
    }

    function triggerAttack(bool enabled) external {
        attackOnTransferFrom = enabled;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function transferFrom(address from, address to, uint256 value) public override returns (bool) {
        bool ok = super.transferFrom(from, to, value);
        if (attackOnTransferFrom) {
            attackOnTransferFrom = false;
            target.payForInvestigation(keccak256("reentrant-ref"));
        }
        return ok;
    }
}

contract VeriNasPaymentsTest is Test {
    VeriNasPayments public payments;
    MockUSDT0 public usdt0;
    MockUSDT0 public wrongToken;

    address public admin = address(0xA11CE);
    address public treasury = address(0x7EA5);
    address public user = address(0xBEEF);
    address public attacker = address(0xBAD);
    address public registryMock = address(0x9E61);

    uint256 public constant INITIAL_PRICE = 5_000_000; // 5.00 vUSDT (6 decimals)

    function setUp() public {
        usdt0 = new MockUSDT0();
        wrongToken = new MockUSDT0();
        payments = new VeriNasPayments(address(usdt0), treasury, admin, INITIAL_PRICE);
        usdt0.mint(user, 50_000_000);
        wrongToken.mint(user, 50_000_000);
    }

    function testOwnerAndZeroAddressProtections() public {
        assertEq(payments.owner(), admin);
        assertTrue(payments.directTreasurySettlement());

        vm.expectRevert(VeriNasPayments.ZeroAddress.selector);
        new VeriNasPayments(address(0), treasury, admin, INITIAL_PRICE);

        vm.expectRevert(VeriNasPayments.ZeroAddress.selector);
        new VeriNasPayments(address(usdt0), address(0), admin, INITIAL_PRICE);

        vm.prank(admin);
        vm.expectRevert(VeriNasPayments.ZeroAddress.selector);
        payments.setTreasury(address(0));
    }

    function testSuccessfulDirectTreasuryPaymentAndVerification() public {
        bytes32 ref = keccak256("inv-001");
        bytes32 invId = keccak256("inv-id-001");
        assertFalse(payments.isPaymentConfirmed(ref));

        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE);
        payments.payForInvestigationWithId(ref, invId);
        vm.stopPrank();

        assertTrue(payments.isPaymentConfirmed(ref));
        assertTrue(payments.isInvestigationPaid(invId));
        assertEq(usdt0.balanceOf(treasury), INITIAL_PRICE);

        (
            bool valid,
            VeriNasPayments.PaymentStatus st,
            address payer,
            uint256 amount,
            ,
            bytes32 storedInvId
        ) = payments.verifyPayment(ref, user, INITIAL_PRICE);
        assertTrue(valid);
        assertEq(uint256(st), uint256(VeriNasPayments.PaymentStatus.Paid));
        assertEq(payer, user);
        assertEq(amount, INITIAL_PRICE);
        assertEq(storedInvId, invId);

        (bool invValid, bytes32 mappedRef, , uint256 invAmt) = payments.verifyInvestigationPayment(
            invId,
            user,
            INITIAL_PRICE
        );
        assertTrue(invValid);
        assertEq(mappedRef, ref);
        assertEq(invAmt, INITIAL_PRICE);
    }

    function testInsufficientApprovalOrWrongTokenFails() public {
        bytes32 ref = keccak256("inv-002");
        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE - 1);
        vm.expectRevert();
        payments.payForInvestigation(ref);

        wrongToken.approve(address(payments), INITIAL_PRICE);
        vm.expectRevert();
        payments.payForInvestigation(ref);
        vm.stopPrank();
    }

    function testDuplicateReferenceReverts() public {
        bytes32 ref = keccak256("inv-dup");
        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE * 2);
        payments.payForInvestigation(ref);
        vm.expectRevert(abi.encodeWithSelector(VeriNasPayments.ReferenceAlreadyUsed.selector, ref));
        payments.payForInvestigation(ref);
        vm.stopPrank();
    }

    function testAuthorizedAndUnauthorizedRefundInEscrowMode() public {
        vm.prank(admin);
        payments.setDirectTreasurySettlement(false);

        bytes32 ref = keccak256("inv-refund");
        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE * 2);
        payments.payForInvestigation(ref);
        vm.stopPrank();

        vm.prank(attacker);
        vm.expectRevert();
        payments.refundInvestigation(ref);

        uint256 beforeBal = usdt0.balanceOf(user);
        vm.prank(admin);
        payments.refundInvestigation(ref);
        assertEq(usdt0.balanceOf(user), beforeBal + INITIAL_PRICE);

        vm.prank(user);
        vm.expectRevert(abi.encodeWithSelector(VeriNasPayments.ReferenceAlreadyUsed.selector, ref));
        payments.payForInvestigation(ref);
    }

    function testRegistryConsumptionBlocksPostExecutionRefund() public {
        bytes32 ref = keccak256("inv-consume-ref");
        bytes32 invId = keccak256("inv-consume-id");

        vm.prank(admin);
        payments.setRegistryContract(registryMock);

        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE);
        payments.payForInvestigationWithId(ref, invId);
        vm.stopPrank();

        assertTrue(payments.isInvestigationPaid(invId));

        vm.prank(registryMock);
        payments.markPaymentConsumed(ref);

        VeriNasPayments.PaymentRecord memory rec = payments.getPayment(ref);
        assertEq(uint256(rec.status), uint256(VeriNasPayments.PaymentStatus.Consumed));
        assertTrue(payments.isPaymentConfirmed(ref));
        assertTrue(payments.isInvestigationPaid(invId));

        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeriNasPayments.NotRefundable.selector, ref));
        payments.refundInvestigation(ref);
    }

    function testPausedContractBlocksPayments() public {
        vm.prank(admin);
        payments.pause();

        bytes32 ref = keccak256("inv-paused");
        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE);
        vm.expectRevert();
        payments.payForInvestigation(ref);
        vm.stopPrank();

        vm.prank(admin);
        payments.unpause();

        vm.prank(user);
        payments.payForInvestigation(ref);
    }

    function testPriceUpdatesAndEscrowWithdrawal() public {
        vm.prank(attacker);
        vm.expectRevert(VeriNasPayments.UnauthorizedAdmin.selector);
        payments.setPrice(7_000_000);

        vm.startPrank(admin);
        payments.setPrice(7_000_000);
        payments.setDirectTreasurySettlement(false);
        vm.stopPrank();
        assertEq(payments.fixedPrice(), 7_000_000);

        bytes32 ref = keccak256("inv-new-price");
        vm.startPrank(user);
        usdt0.approve(address(payments), 7_000_000);
        payments.payForInvestigation(ref);
        vm.stopPrank();

        vm.prank(treasury);
        payments.withdraw(7_000_000);
        assertEq(usdt0.balanceOf(treasury), 7_000_000);
    }

    function testReentrancyProtection() public {
        ReentrantToken evil = new ReentrantToken();
        VeriNasPayments evilPayments = new VeriNasPayments(address(evil), treasury, admin, INITIAL_PRICE);
        evil.setTarget(evilPayments);
        evil.mint(user, 20_000_000);

        vm.startPrank(user);
        evil.approve(address(evilPayments), 20_000_000);
        evil.triggerAttack(true);
        vm.expectRevert();
        evilPayments.payForInvestigation(keccak256("init-ref"));
        vm.stopPrank();
    }

    function testPayForInvestigationWithIdAndDuplicateIdReverts() public {
        bytes32 ref1 = keccak256("ref-001");
        bytes32 ref2 = keccak256("ref-002");
        bytes32 invId = keccak256("investigation-abc");

        vm.startPrank(user);
        usdt0.approve(address(payments), INITIAL_PRICE * 2);
        payments.payForInvestigationWithId(ref1, invId);

        (bytes32 storedRef, VeriNasPayments.PaymentRecord memory rec) = payments.getPaymentByInvestigation(invId);
        assertEq(storedRef, ref1);
        assertEq(rec.investigationId, invId);
        assertEq(rec.payer, user);
        assertEq(rec.amount, INITIAL_PRICE);

        vm.expectRevert(abi.encodeWithSelector(VeriNasPayments.InvestigationAlreadyPaid.selector, invId));
        payments.payForInvestigationWithId(ref2, invId);
        vm.stopPrank();
    }
}
