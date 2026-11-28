// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {VeriNasTestUSD} from "../src/VeriNasTestUSD.sol";
import {VeriNasPayments} from "../src/VeriNasPayments.sol";
import {VeriNasRegistry} from "../src/VeriNasRegistry.sol";

contract VeriNasRegistryTest is Test {
    VeriNasTestUSD public vusdt;
    VeriNasPayments public payments;
    VeriNasRegistry public registry;

    address public admin = address(0xA11CE);
    address public treasury = address(0x7EA5);
    address public user = address(0xBEEF);
    address public outsider = address(0xBAD);

    uint256 public constant FIXED_PRICE = 5_000_000; // 5.00 vUSDT (6 decimals)

    function setUp() public {
        vusdt = new VeriNasTestUSD(admin);
        payments = new VeriNasPayments(address(vusdt), treasury, admin, FIXED_PRICE);
        registry = new VeriNasRegistry(admin, address(payments));

        vm.startPrank(admin);
        payments.setRegistryContract(address(registry));
        vusdt.mint(user, 50_000_000);
        vm.stopPrank();
    }

    function _payFor(bytes32 invId, bytes32 payRef) internal {
        vm.startPrank(user);
        vusdt.approve(address(payments), FIXED_PRICE);
        payments.payForInvestigationWithId(payRef, invId);
        vm.stopPrank();
    }

    function testUnpaidInvestigationCannotAuthorizeOrPublish() public {
        bytes32 invId = keccak256("inv-unpaid-01");
        bytes32 payRef = keccak256("pay-unpaid-01");
        bytes32 hashV1 = keccak256("canonical-report-v1");

        (bool allowed, ) = registry.canExecuteInvestigation(invId, payRef);
        assertFalse(allowed);

        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeriNasRegistry.PaymentNotConfirmed.selector, invId, payRef));
        registry.authorizeInvestigation(invId, payRef);

        vm.expectRevert(abi.encodeWithSelector(VeriNasRegistry.PaymentNotConfirmed.selector, invId, bytes32(0)));
        registry.publishReport(invId, hashV1);

        vm.expectRevert(abi.encodeWithSelector(VeriNasRegistry.PaymentNotConfirmed.selector, invId, payRef));
        registry.publishReportWithPayment(invId, hashV1, payRef);
        vm.stopPrank();
    }

    function testAuthorizePublishAndSequentialVersioningAfterPayment() public {
        bytes32 invId = keccak256("inv-report-01");
        bytes32 payRef = keccak256("pay-ref-01");
        bytes32 hashV1 = keccak256("canonical-report-v1");
        bytes32 hashV2 = keccak256("canonical-report-v2");

        _payFor(invId, payRef);

        (bool allowed, ) = registry.canExecuteInvestigation(invId, payRef);
        assertTrue(allowed);

        vm.prank(admin);
        registry.authorizeInvestigation(invId, payRef);

        vm.prank(admin);
        registry.publishReport(invId, hashV1);

        VeriNasRegistry.ReportCommitment memory v1 = registry.getReport(invId, 1);
        assertEq(v1.version, 1);
        assertEq(v1.reportHash, hashV1);
        assertTrue(registry.verifyReportHash(invId, 1, hashV1));

        // Payment is now marked Consumed in VeriNasPayments
        VeriNasPayments.PaymentRecord memory pRec = payments.getPayment(payRef);
        assertEq(uint256(pRec.status), uint256(VeriNasPayments.PaymentStatus.Consumed));

        // Cannot overwrite v1 via publishReport
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeriNasRegistry.ReportAlreadyPublished.selector, invId));
        registry.publishReport(invId, hashV2);

        // Wrong next version reverts
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeriNasRegistry.InvalidVersionSequence.selector, 2, 3));
        registry.updateReport(invId, 3, hashV2);

        // Valid sequential v2 update
        vm.prank(admin);
        registry.updateReport(invId, 2, hashV2);

        assertEq(registry.getVersionCount(invId), 2);
        assertEq(registry.getLatestReport(invId).reportHash, hashV2);
        assertEq(registry.getReport(invId, 1).reportHash, hashV1);
    }

    function testUnauthorizedPublisherReverts() public {
        bytes32 invId = keccak256("unauth");
        bytes32 payRef = keccak256("pay-unauth");
        _payFor(invId, payRef);

        vm.prank(outsider);
        vm.expectRevert();
        registry.publishReportWithPayment(invId, keccak256("hash"), payRef);
    }

    function testPublishWithPaymentLinkageAndFailureMarking() public {
        bytes32 invId = keccak256("inv-paid-01");
        bytes32 payRef = keccak256("pay-ref-paid-01");
        bytes32 reportHash = keccak256("report-hash-01");

        _payFor(invId, payRef);

        vm.prank(admin);
        registry.publishReportWithPayment(invId, reportHash, payRef);

        (
            VeriNasRegistry.InvestigationStatus status,
            bytes32 storedRef,
            uint256 versionCount,
            bytes32 latestHash
        ) = registry.getInvestigationRecord(invId);

        assertEq(uint256(status), uint256(VeriNasRegistry.InvestigationStatus.Published));
        assertEq(storedRef, payRef);
        assertEq(versionCount, 1);
        assertEq(latestHash, reportHash);

        // Same payment reference cannot be reused for another investigation
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(VeriNasRegistry.DuplicatePaymentReference.selector, payRef));
        registry.publishReportWithPayment(keccak256("inv-paid-02"), reportHash, payRef);

        bytes32 failedId = keccak256("inv-failed-01");
        vm.prank(admin);
        registry.markInvestigationFailed(failedId);
        (VeriNasRegistry.InvestigationStatus failStatus, , , ) = registry.getInvestigationRecord(failedId);
        assertEq(uint256(failStatus), uint256(VeriNasRegistry.InvestigationStatus.Failed));
    }
}
