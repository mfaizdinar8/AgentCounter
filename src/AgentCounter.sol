// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";

/// @title AgentCounter
/// @notice Peer-to-peer token swap board for holders of a Binance Agent ID.
/// @dev No own token, no fees, no owner, no pause, no upgrade.
///      The Agent ID registry address is supplied via the constructor —
///      it is NOT hardcoded in this contract. On BNB mainnet the official
///      Agent ID registry is 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F
///      (pass it as the constructor argument at deploy time).
contract AgentCounter is ReentrancyGuard {
    struct Offer {
        address maker;
        address tokenGive;
        uint256 amountGive;
        address tokenWant;
        uint256 amountWant;
        uint256 expiry;
        address counterparty; // address(0) = open to any Agent ID holder
        bool active;
    }

    struct Rep {
        uint256 completed;
        uint256 cancelled;
    }

    uint256 public nextOfferId;
    mapping(uint256 => Offer) public offers;
    mapping(address => Rep) public reps;

    IERC721 public immutable agentIdRegistry;

    event OfferCreated(
        uint256 indexed offerId,
        address indexed maker,
        address tokenGive,
        uint256 amountGive,
        address tokenWant,
        uint256 amountWant,
        uint256 expiry,
        address counterparty
    );
    event OfferFilled(uint256 indexed offerId, address indexed taker);
    event OfferCancelled(uint256 indexed offerId);
    event OfferExpired(uint256 indexed offerId);

    error NotAgentHolder();
    error InvalidAmount();
    error InvalidExpiry();
    error InvalidToken();
    error OfferNotActive();
    error ExpiredOffer();
    error NotYetExpired();
    error NotMaker();
    error NotCounterparty();
    error SelfTrade();

    modifier onlyAgentHolder() {
        if (agentIdRegistry.balanceOf(msg.sender) == 0) revert NotAgentHolder();
        _;
    }

    constructor(address _agentIdRegistry) {
        require(_agentIdRegistry != address(0), "registry zero address");
        agentIdRegistry = IERC721(_agentIdRegistry);
        nextOfferId = 1;
    }

    /// @notice Create an offer. `tokenGive` is escrowed in this contract.
    /// @param counterparty Restrict the offer to one taker, or address(0) for anyone.
    function createOffer(
        address tokenGive,
        uint256 amountGive,
        address tokenWant,
        uint256 amountWant,
        uint256 expiry,
        address counterparty
    ) external onlyAgentHolder nonReentrant returns (uint256 offerId) {
        if (amountGive == 0 || amountWant == 0) revert InvalidAmount();
        if (expiry <= block.timestamp) revert InvalidExpiry();
        if (tokenGive == address(0) || tokenWant == address(0)) revert InvalidToken();
        if (tokenGive == tokenWant) revert InvalidToken();

        offerId = nextOfferId;
        nextOfferId++;

        offers[offerId] = Offer({
            maker: msg.sender,
            tokenGive: tokenGive,
            amountGive: amountGive,
            tokenWant: tokenWant,
            amountWant: amountWant,
            expiry: expiry,
            counterparty: counterparty,
            active: true
        });

        // Escrow: pull tokenGive from the maker into this contract.
        IERC20(tokenGive).transferFrom(msg.sender, address(this), amountGive);

        emit OfferCreated(
            offerId, msg.sender, tokenGive, amountGive, tokenWant, amountWant, expiry, counterparty
        );
    }

    /// @notice Accept an offer atomically: taker pays tokenWant to the maker,
    ///         maker escrow (tokenGive) goes to the taker.
    function acceptOffer(uint256 offerId) external onlyAgentHolder nonReentrant {
        Offer storage offer = offers[offerId];
        if (!offer.active) revert OfferNotActive();
        if (block.timestamp > offer.expiry) revert ExpiredOffer();
        if (offer.counterparty != address(0) && msg.sender != offer.counterparty) {
            revert NotCounterparty();
        }
        if (msg.sender == offer.maker) revert SelfTrade();

        // Checks-effects-interactions: deactivate BEFORE any token transfer.
        offer.active = false;

        IERC20(offer.tokenWant).transferFrom(msg.sender, offer.maker, offer.amountWant);
        IERC20(offer.tokenGive).transfer(msg.sender, offer.amountGive);

        reps[offer.maker].completed++;
        reps[msg.sender].completed++;

        emit OfferFilled(offerId, msg.sender);
    }

    /// @notice Maker cancels their own active offer; escrow returns in full.
    function cancelOffer(uint256 offerId) external nonReentrant {
        Offer storage offer = offers[offerId];
        if (!offer.active) revert OfferNotActive();
        if (msg.sender != offer.maker) revert NotMaker();

        offer.active = false;
        IERC20(offer.tokenGive).transfer(offer.maker, offer.amountGive);
        reps[offer.maker].cancelled++;

        emit OfferCancelled(offerId);
    }

    /// @notice Anyone may sweep an expired active offer; escrow returns to the maker.
    /// @dev Expiry is NOT counted as a cancellation.
    function sweepExpired(uint256 offerId) external nonReentrant {
        Offer storage offer = offers[offerId];
        if (!offer.active) revert OfferNotActive();
        if (block.timestamp <= offer.expiry) revert NotYetExpired();

        offer.active = false;
        IERC20(offer.tokenGive).transfer(offer.maker, offer.amountGive);

        emit OfferExpired(offerId);
    }

    function getReputation(address user)
        external
        view
        returns (uint256 completed, uint256 cancelled)
    {
        Rep storage r = reps[user];
        return (r.completed, r.cancelled);
    }

    function getOffer(uint256 offerId) external view returns (Offer memory) {
        return offers[offerId];
    }

    /// @notice Paginated list of active offer ids, for the frontend.
    function getOpenOfferIds(uint256 offset, uint256 limit)
        external
        view
        returns (uint256[] memory)
    {
        uint256 total = nextOfferId - 1;
        uint256 count;
        for (uint256 i = 1; i <= total; i++) {
            if (offers[i].active) count++;
        }
        if (offset >= count) return new uint256[](0);

        uint256 remaining = count - offset;
        uint256 size = remaining < limit ? remaining : limit;
        uint256[] memory ids = new uint256[](size);

        uint256 seen;
        uint256 filled;
        for (uint256 i = 1; i <= total && filled < size; i++) {
            if (!offers[i].active) continue;
            if (seen < offset) {
                seen++;
                continue;
            }
            ids[filled] = i;
            filled++;
        }
        return ids;
    }
}
