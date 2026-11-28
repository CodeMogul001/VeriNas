// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

interface IVeriNasPayments {
    enum PaymentStatus {
        None,
        Paid,
        Refunded,
        Consumed
    }

    struct PaymentRecord {
        address payer;
        uint256 amount;
        uint256 timestamp;
        PaymentStatus status;
        bytes32 investigationId;
    }

    function getPayment(bytes32 investigationRef) external view returns (PaymentRecord memory);
    function getPaymentByInvestigation(bytes32 investigationId)
        external
        view
        returns (bytes32 paymentRef, PaymentRecord memory record);
    function markPaymentConsumed(bytes32 investigationRef) external;
    function registryContract() external view returns (address);
}

/**
 * @title VeriNasRegistry
 * @notice Immutable, sequentially versioned cryptographic commitment registry for VeriNas intelligence reports on X Layer Testnet.
 * @dev Connected directly to VeriNasPayments so confirmed payment is enforced on-chain before authorizing execution or publishing reports.
 */
contract VeriNasRegistry is AccessControl {
    bytes32 public constant PUBLISHER_ROLE = keccak256("PUBLISHER_ROLE");

    enum InvestigationStatus {
        None,
        Authorized,
        Published,
        Updated,
        Failed
    }

    struct ReportCommitment {
        bytes32 investigationId;
        uint32 version;
        bytes32 reportHash;
        address publisher;
        uint64 timestamp;
    }

    IVeriNasPayments public paymentsContract;

    mapping(bytes32 => ReportCommitment[]) private _reportVersions;
    mapping(bytes32 => bytes32) private _paymentReferences;
    mapping(bytes32 => InvestigationStatus) private _statuses;
    mapping(bytes32 => bool) private _usedPaymentReferences;

    event PaymentsContractUpdated(address indexed previousPayments, address indexed newPayments);

    event InvestigationAuthorized(
        bytes32 indexed investigationId,
        bytes32 indexed paymentReference,
        address indexed payer,
        address authorizer,
        uint64 timestamp
    );

    event ReportPublished(
        bytes32 indexed investigationId,
        uint32 indexed version,
        bytes32 reportHash,
        address indexed publisher,
        uint64 timestamp
    );

    event ReportLinkedToPayment(
        bytes32 indexed investigationId,
        bytes32 indexed paymentReference,
        address indexed publisher
    );

    event ReportUpdated(
        bytes32 indexed investigationId,
        uint32 indexed version,
        bytes32 previousHash,
        bytes32 newReportHash,
        address indexed publisher,
        uint64 timestamp
    );

    event InvestigationFailed(
        bytes32 indexed investigationId,
        address indexed publisher,
        uint64 timestamp
    );

    error ZeroAddress();
    error InvalidInvestigationId();
    error InvalidReportHash();
    error InvalidPaymentReference();
    error PaymentNotConfirmed(bytes32 investigationId, bytes32 paymentReference);
    error InvestigationAlreadyProcessed(bytes32 investigationId);
    error ReportAlreadyPublished(bytes32 investigationId);
    error DuplicatePaymentReference(bytes32 paymentReference);
    error ReportNotFound(bytes32 investigationId);
    error InvalidVersionSequence(uint32 expected, uint32 provided);
    error VersionOutOfBounds(bytes32 investigationId, uint32 version);

    constructor(address _admin, address _paymentsContract) {
        if (_admin == address(0) || _paymentsContract == address(0)) {
            revert ZeroAddress();
        }
        _grantRole(DEFAULT_ADMIN_ROLE, _admin);
        _grantRole(PUBLISHER_ROLE, _admin);
        paymentsContract = IVeriNasPayments(_paymentsContract);
        emit PaymentsContractUpdated(address(0), _paymentsContract);
    }

    function setPaymentsContract(address _paymentsContract) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (_paymentsContract == address(0)) {
            revert ZeroAddress();
        }
        address previous = address(paymentsContract);
        paymentsContract = IVeriNasPayments(_paymentsContract);
        emit PaymentsContractUpdated(previous, _paymentsContract);
    }

    /**
     * @notice On-chain gate verifying confirmed payment in VeriNasPayments before authorizing investigation execution.
     */
    function authorizeInvestigation(bytes32 investigationId, bytes32 paymentReference)
        external
        onlyRole(PUBLISHER_ROLE)
    {
        if (investigationId == bytes32(0)) revert InvalidInvestigationId();
        if (paymentReference == bytes32(0)) revert InvalidPaymentReference();
        if (_statuses[investigationId] != InvestigationStatus.None) {
            revert InvestigationAlreadyProcessed(investigationId);
        }
        if (_usedPaymentReferences[paymentReference]) {
            revert DuplicatePaymentReference(paymentReference);
        }

        IVeriNasPayments.PaymentRecord memory rec = _requireConfirmedPayment(
            investigationId,
            paymentReference
        );

        _usedPaymentReferences[paymentReference] = true;
        _paymentReferences[investigationId] = paymentReference;
        _statuses[investigationId] = InvestigationStatus.Authorized;

        emit InvestigationAuthorized(
            investigationId,
            paymentReference,
            rec.payer,
            msg.sender,
            uint64(block.timestamp)
        );
    }

    /**
     * @notice Publishes v1 report hash by looking up the confirmed payment associated with `investigationId`.
     */
    function publishReport(bytes32 investigationId, bytes32 reportHash)
        external
        onlyRole(PUBLISHER_ROLE)
    {
        if (investigationId == bytes32(0)) revert InvalidInvestigationId();

        bytes32 paymentRef = _paymentReferences[investigationId];
        if (paymentRef == bytes32(0)) {
            (bytes32 linkedRef, ) = paymentsContract.getPaymentByInvestigation(investigationId);
            if (linkedRef == bytes32(0)) {
                revert PaymentNotConfirmed(investigationId, bytes32(0));
            }
            paymentRef = linkedRef;
        }

        _publishWithConfirmedPayment(investigationId, reportHash, paymentRef);
    }

    /**
     * @notice Publishes v1 report hash and verifies/links an explicit `paymentReference` from VeriNasPayments.
     */
    function publishReportWithPayment(
        bytes32 investigationId,
        bytes32 reportHash,
        bytes32 paymentReference
    ) external onlyRole(PUBLISHER_ROLE) {
        if (paymentReference == bytes32(0)) revert InvalidPaymentReference();
        _publishWithConfirmedPayment(investigationId, reportHash, paymentReference);
    }

    function _publishWithConfirmedPayment(
        bytes32 investigationId,
        bytes32 reportHash,
        bytes32 paymentReference
    ) private {
        if (investigationId == bytes32(0)) revert InvalidInvestigationId();
        if (reportHash == bytes32(0)) revert InvalidReportHash();

        InvestigationStatus currentStatus = _statuses[investigationId];
        if (currentStatus == InvestigationStatus.Authorized) {
            if (_paymentReferences[investigationId] != paymentReference) {
                revert PaymentNotConfirmed(investigationId, paymentReference);
            }
            IVeriNasPayments.PaymentRecord memory rec = paymentsContract.getPayment(paymentReference);
            if (rec.status != IVeriNasPayments.PaymentStatus.Paid) {
                revert PaymentNotConfirmed(investigationId, paymentReference);
            }
        } else if (currentStatus == InvestigationStatus.None) {
            if (_usedPaymentReferences[paymentReference]) {
                revert DuplicatePaymentReference(paymentReference);
            }
            _requireConfirmedPayment(investigationId, paymentReference);
            _usedPaymentReferences[paymentReference] = true;
            _paymentReferences[investigationId] = paymentReference;
        } else {
            revert ReportAlreadyPublished(investigationId);
        }

        uint64 ts = uint64(block.timestamp);
        _reportVersions[investigationId].push(
            ReportCommitment({
                investigationId: investigationId,
                version: 1,
                reportHash: reportHash,
                publisher: msg.sender,
                timestamp: ts
            })
        );
        _statuses[investigationId] = InvestigationStatus.Published;

        // If VeriNasPayments has linked this registry via setRegistryContract, consume payment atomically to block post-completion refunds
        if (paymentsContract.registryContract() == address(this)) {
            paymentsContract.markPaymentConsumed(paymentReference);
        }

        emit ReportLinkedToPayment(investigationId, paymentReference, msg.sender);
        emit ReportPublished(investigationId, 1, reportHash, msg.sender, ts);
    }

    function _requireConfirmedPayment(bytes32 investigationId, bytes32 paymentReference)
        private
        view
        returns (IVeriNasPayments.PaymentRecord memory rec)
    {
        rec = paymentsContract.getPayment(paymentReference);
        bool matchesInvestigation =
            rec.investigationId == investigationId || rec.investigationId == paymentReference;
        if (
            rec.status != IVeriNasPayments.PaymentStatus.Paid ||
            rec.payer == address(0) ||
            rec.amount == 0 ||
            !matchesInvestigation
        ) {
            revert PaymentNotConfirmed(investigationId, paymentReference);
        }
    }

    function updateReport(
        bytes32 investigationId,
        uint32 expectedNextVersion,
        bytes32 newReportHash
    ) external onlyRole(PUBLISHER_ROLE) {
        if (investigationId == bytes32(0)) revert InvalidInvestigationId();
        if (newReportHash == bytes32(0)) revert InvalidReportHash();

        ReportCommitment[] storage versions = _reportVersions[investigationId];
        uint256 len = versions.length;
        if (len == 0) {
            revert ReportNotFound(investigationId);
        }

        uint32 nextVersion = uint32(len + 1);
        if (expectedNextVersion != nextVersion) {
            revert InvalidVersionSequence(nextVersion, expectedNextVersion);
        }

        bytes32 prevHash = versions[len - 1].reportHash;
        uint64 ts = uint64(block.timestamp);

        versions.push(
            ReportCommitment({
                investigationId: investigationId,
                version: nextVersion,
                reportHash: newReportHash,
                publisher: msg.sender,
                timestamp: ts
            })
        );
        _statuses[investigationId] = InvestigationStatus.Updated;

        emit ReportUpdated(investigationId, nextVersion, prevHash, newReportHash, msg.sender, ts);
    }

    function markInvestigationFailed(bytes32 investigationId) external onlyRole(PUBLISHER_ROLE) {
        if (investigationId == bytes32(0)) revert InvalidInvestigationId();
        InvestigationStatus currentStatus = _statuses[investigationId];
        if (
            currentStatus != InvestigationStatus.None &&
            currentStatus != InvestigationStatus.Authorized
        ) {
            revert ReportAlreadyPublished(investigationId);
        }
        _statuses[investigationId] = InvestigationStatus.Failed;
        emit InvestigationFailed(investigationId, msg.sender, uint64(block.timestamp));
    }

    function canExecuteInvestigation(bytes32 investigationId, bytes32 paymentReference)
        external
        view
        returns (bool allowed, string memory reason)
    {
        if (investigationId == bytes32(0) || paymentReference == bytes32(0)) {
            return (false, "Invalid investigation or payment reference");
        }
        InvestigationStatus st = _statuses[investigationId];
        if (st == InvestigationStatus.Published || st == InvestigationStatus.Updated) {
            return (false, "Investigation report already published");
        }
        if (st == InvestigationStatus.Failed) {
            return (false, "Investigation marked failed");
        }
        if (st == InvestigationStatus.Authorized && _paymentReferences[investigationId] != paymentReference) {
            return (false, "Mismatched payment reference for authorized investigation");
        }
        if (st == InvestigationStatus.None && _usedPaymentReferences[paymentReference]) {
            return (false, "Payment reference already bound to another investigation");
        }

        IVeriNasPayments.PaymentRecord memory rec = paymentsContract.getPayment(paymentReference);
        if (rec.status != IVeriNasPayments.PaymentStatus.Paid) {
            return (false, "Payment is not in Paid status on VeriNasPayments");
        }
        if (rec.payer == address(0) || rec.amount == 0) {
            return (false, "Empty payment record");
        }
        if (rec.investigationId != investigationId && rec.investigationId != paymentReference) {
            return (false, "Payment record bound to a different investigation ID");
        }
        return (true, "Confirmed payment verified on-chain");
    }

    function getReport(bytes32 investigationId, uint32 version)
        external
        view
        returns (ReportCommitment memory)
    {
        ReportCommitment[] storage versions = _reportVersions[investigationId];
        if (version == 0 || version > versions.length) {
            revert VersionOutOfBounds(investigationId, version);
        }
        return versions[version - 1];
    }

    function getLatestReport(bytes32 investigationId)
        external
        view
        returns (ReportCommitment memory)
    {
        ReportCommitment[] storage versions = _reportVersions[investigationId];
        if (versions.length == 0) {
            revert ReportNotFound(investigationId);
        }
        return versions[versions.length - 1];
    }

    function getVersionCount(bytes32 investigationId) external view returns (uint256) {
        return _reportVersions[investigationId].length;
    }

    function getInvestigationRecord(bytes32 investigationId)
        external
        view
        returns (
            InvestigationStatus status,
            bytes32 paymentReference,
            uint256 versionCount,
            bytes32 latestReportHash
        )
    {
        status = _statuses[investigationId];
        paymentReference = _paymentReferences[investigationId];
        versionCount = _reportVersions[investigationId].length;
        latestReportHash = versionCount > 0 ? _reportVersions[investigationId][versionCount - 1].reportHash : bytes32(0);
    }

    function verifyReportHash(
        bytes32 investigationId,
        uint32 version,
        bytes32 candidateHash
    ) external view returns (bool) {
        ReportCommitment[] storage versions = _reportVersions[investigationId];
        if (version == 0 || version > versions.length) {
            return false;
        }
        return versions[version - 1].reportHash == candidateHash;
    }
}
