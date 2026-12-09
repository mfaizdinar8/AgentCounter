// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Test, console} from "forge-std/Test.sol";
import {AgentCounter} from "../src/AgentCounter.sol";
import {MockAgentRegistry} from "../src/MockAgentRegistry.sol";
import {MockERC20} from "../src/MockERC20.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Malicious ERC20: on every transferFrom it tries to re-enter a
///         target contract with an attacker-chosen payload, then swallows
///         the failure and completes the transfer anyway. This models a
///         hostile token trying to exploit AgentCounter mid-swap.
contract EvilToken is ERC20 {
    address public target;
    bytes public payload;
    bool public armed;
    uint256 public attempts;
    uint256 public successes;

    constructor() ERC20("Evil", "EVIL") {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function arm(address _target, bytes calldata _payload) external {
        target = _target;
        payload = _payload;
        armed = true;
    }

    function disarm() external {
        armed = false;
    }

    function transferFrom(address from, address to, uint256 amount)
        public
        override
        returns (bool)
    {
        if (armed) {
            attempts++;
            (bool ok,) = target.call(payload);
            if (ok) successes++;
        }
        return super.transferFrom(from, to, amount);
    }
}

contract AgentCounterTest is Test {
    AgentCounter public counter;
    MockAgentRegistry public registry;
    MockERC20 public tokenA;
    MockERC20 public tokenB;

    address public maker = address(0xA11CE);
    address public taker = address(0xBEEF);
    address public stranger = address(0xCAFE);
    address public noId = address(0xDEAD);

    uint256 constant GIVE = 100 ether;
    uint256 constant WANT = 50 ether;

    function setUp() public {
        registry = new MockAgentRegistry();
        counter = new AgentCounter(address(registry));
        tokenA = new MockERC20("Token A", "TKNA");
        tokenB = new MockERC20("Token B", "TKNB");

        // Agent IDs for maker, taker, stranger. `noId` gets none.
        registry.mint(maker);
        registry.mint(taker);
        registry.mint(stranger);

        tokenA.mint(maker, 1_000 ether);
        tokenB.mint(taker, 1_000 ether);
        tokenB.mint(stranger, 1_000 ether);
        tokenA.mint(stranger, 1_000 ether);

        vm.prank(maker);
        tokenA.approve(address(counter), type(uint256).max);
        vm.prank(taker);
        tokenB.approve(address(counter), type(uint256).max);
        vm.prank(stranger);
        tokenB.approve(address(counter), type(uint256).max);
        vm.prank(stranger);
        tokenA.approve(address(counter), type(uint256).max);
    }

    function _createOffer(address _maker, uint256 expiry, address counterparty)
        internal
        returns (uint256)
    {
        vm.prank(_maker);
        return counter.createOffer(
            address(tokenA), GIVE, address(tokenB), WANT, expiry, counterparty
        );
    }

    // ---- 1. create -> accept is atomic and correct ----

    function testCreateAcceptAtomic() public {
        uint256 expiry = block.timestamp + 1 days;
        uint256 id = _createOffer(maker, expiry, address(0));

        // Escrow: tokenA left the maker and sits in the counter.
        assertEq(tokenA.balanceOf(maker), 1_000 ether - GIVE);
        assertEq(tokenA.balanceOf(address(counter)), GIVE);

        AgentCounter.Offer memory o = counter.getOffer(id);
        assertTrue(o.active);
        assertEq(o.maker, maker);

        vm.prank(taker);
        counter.acceptOffer(id);

        // Maker got tokenWant, taker got tokenGive.
        assertEq(tokenB.balanceOf(maker), WANT);
        assertEq(tokenA.balanceOf(taker), GIVE);
        assertEq(tokenA.balanceOf(address(counter)), 0);

        // Offer inactive, both reps +1 completed.
        assertFalse(counter.getOffer(id).active);
        (uint256 mc, uint256 mx) = counter.getReputation(maker);
        (uint256 tc, uint256 txCancelled) = counter.getReputation(taker);
        assertEq(mc, 1);
        assertEq(tc, 1);
        assertEq(mx, 0);
        assertEq(txCancelled, 0);
    }

    // ---- 2. cancel returns escrow in full, cancelled +1 ----

    function testCancelRefundsEscrow() public {
        uint256 id = _createOffer(maker, block.timestamp + 1 days, address(0));

        vm.prank(maker);
        counter.cancelOffer(id);

        assertEq(tokenA.balanceOf(maker), 1_000 ether);
        assertEq(tokenA.balanceOf(address(counter)), 0);
        assertFalse(counter.getOffer(id).active);
        (, uint256 cancelled) = counter.getReputation(maker);
        assertEq(cancelled, 1);

        // Accepting a cancelled offer reverts.
        vm.prank(taker);
        vm.expectRevert(AgentCounter.OfferNotActive.selector);
        counter.acceptOffer(id);
    }

    function testCancelOnlyMaker() public {
        uint256 id = _createOffer(maker, block.timestamp + 1 days, address(0));
        vm.prank(taker);
        vm.expectRevert(AgentCounter.NotMaker.selector);
        counter.cancelOffer(id);
    }

    // ---- 3. expiry + sweep ----

    function testExpiryAndSweep() public {
        uint256 expiry = block.timestamp + 1 hours;
        uint256 id = _createOffer(maker, expiry, address(0));

        vm.warp(expiry + 1);

        // Accept after expiry reverts.
        vm.prank(taker);
        vm.expectRevert(AgentCounter.ExpiredOffer.selector);
        counter.acceptOffer(id);

        // Anyone (even a random address with no ID) can sweep.
        vm.prank(noId);
        counter.sweepExpired(id);

        assertEq(tokenA.balanceOf(maker), 1_000 ether);
        assertFalse(counter.getOffer(id).active);
        // Expiry is NOT a cancellation.
        (, uint256 cancelled) = counter.getReputation(maker);
        assertEq(cancelled, 0);
    }

    function testSweepBeforeExpiryReverts() public {
        uint256 id = _createOffer(maker, block.timestamp + 1 hours, address(0));
        vm.prank(stranger);
        vm.expectRevert(AgentCounter.NotYetExpired.selector);
        counter.sweepExpired(id);
    }

    // ---- 4. non-holders are rejected ----

    function testNonHolderCannotCreate() public {
        vm.prank(noId);
        tokenA.approve(address(counter), GIVE);
        vm.prank(noId);
        vm.expectRevert(AgentCounter.NotAgentHolder.selector);
        counter.createOffer(
            address(tokenA), GIVE, address(tokenB), WANT, block.timestamp + 1 days, address(0)
        );
    }

    function testNonHolderCannotAccept() public {
        uint256 id = _createOffer(maker, block.timestamp + 1 days, address(0));
        tokenB.mint(noId, WANT);
        vm.prank(noId);
        tokenB.approve(address(counter), WANT);
        vm.prank(noId);
        vm.expectRevert(AgentCounter.NotAgentHolder.selector);
        counter.acceptOffer(id);
    }

    // ---- 5. counterparty restriction ----

    function testCounterpartyOnly() public {
        uint256 id = _createOffer(maker, block.timestamp + 1 days, taker);

        vm.prank(stranger);
        vm.expectRevert(AgentCounter.NotCounterparty.selector);
        counter.acceptOffer(id);

        // The designated counterparty can accept.
        vm.prank(taker);
        counter.acceptOffer(id);
        assertEq(tokenA.balanceOf(taker), GIVE);
    }

    function testSelfTradeReverts() public {
        uint256 id = _createOffer(maker, block.timestamp + 1 days, address(0));
        vm.prank(maker);
        tokenB.mint(maker, WANT);
        vm.prank(maker);
        tokenB.approve(address(counter), WANT);
        vm.prank(maker);
        vm.expectRevert(AgentCounter.SelfTrade.selector);
        counter.acceptOffer(id);
    }

    // ---- 6. reentrancy fails, first swap stays correct ----

    function testReentrancyOnAcceptFails() public {
        EvilToken evil = new EvilToken();
        // The evil token contract itself holds an Agent ID, so a re-entrant
        // call would pass onlyAgentHolder and must be stopped by the guard.
        registry.mint(address(evil));
        evil.mint(taker, 1_000 ether);

        // Maker offers tokenA for the evil token.
        uint256 expiry = block.timestamp + 1 days;
        vm.prank(maker);
        uint256 id = counter.createOffer(
            address(tokenA), GIVE, address(evil), WANT, expiry, address(0)
        );

        // Arm the evil token: during transferFrom it re-enters acceptOffer.
        evil.arm(address(counter), abi.encodeWithSelector(AgentCounter.acceptOffer.selector, id));

        vm.prank(taker);
        evil.approve(address(counter), type(uint256).max);
        vm.prank(taker);
        counter.acceptOffer(id);

        // The attack was attempted and failed; the swap itself is correct.
        assertGt(evil.attempts(), 0, "evil token never tried to re-enter");
        assertEq(evil.successes(), 0, "re-entrancy succeeded!");
        assertEq(evil.balanceOf(maker), WANT);
        assertEq(tokenA.balanceOf(taker), GIVE);
        assertFalse(counter.getOffer(id).active);
        (uint256 mc,) = counter.getReputation(maker);
        (uint256 tc,) = counter.getReputation(taker);
        assertEq(mc, 1);
        assertEq(tc, 1);
    }

    function testReentrancyOnCreateFails() public {
        EvilToken evil = new EvilToken();
        registry.mint(address(evil));
        evil.mint(maker, 1_000 ether);

        // Arm: during the escrow transferFrom, try to create another offer.
        evil.arm(
            address(counter),
            abi.encodeWithSelector(
                AgentCounter.createOffer.selector,
                address(evil),
                uint256(1 ether),
                address(tokenB),
                uint256(1 ether),
                block.timestamp + 1 days,
                address(0)
            )
        );

        vm.prank(maker);
        evil.approve(address(counter), type(uint256).max);
        vm.prank(maker);
        uint256 id = counter.createOffer(
            address(evil), GIVE, address(tokenB), WANT, block.timestamp + 1 days, address(0)
        );

        // The re-entrant create failed; exactly one offer exists.
        assertGt(evil.attempts(), 0);
        assertEq(evil.successes(), 0);
        assertEq(counter.nextOfferId(), 2);
        assertTrue(counter.getOffer(id).active);
        assertEq(evil.balanceOf(address(counter)), GIVE);
    }

    // ---- 7. input validation ----

    function testZeroAmountReverts() public {
        vm.prank(maker);
        vm.expectRevert(AgentCounter.InvalidAmount.selector);
        counter.createOffer(
            address(tokenA), 0, address(tokenB), WANT, block.timestamp + 1 days, address(0)
        );

        vm.prank(maker);
        vm.expectRevert(AgentCounter.InvalidAmount.selector);
        counter.createOffer(
            address(tokenA), GIVE, address(tokenB), 0, block.timestamp + 1 days, address(0)
        );
    }

    function testPastExpiryReverts() public {
        vm.prank(maker);
        vm.expectRevert(AgentCounter.InvalidExpiry.selector);
        counter.createOffer(
            address(tokenA), GIVE, address(tokenB), WANT, block.timestamp, address(0)
        );
    }

    function testSameTokenReverts() public {
        vm.prank(maker);
        vm.expectRevert(AgentCounter.InvalidToken.selector);
        counter.createOffer(
            address(tokenA), GIVE, address(tokenA), WANT, block.timestamp + 1 days, address(0)
        );
    }

    function testZeroTokenReverts() public {
        vm.prank(maker);
        vm.expectRevert(AgentCounter.InvalidToken.selector);
        counter.createOffer(
            address(0), GIVE, address(tokenB), WANT, block.timestamp + 1 days, address(0)
        );
    }

    // ---- 8. open-offer listing ----

    function testGetOpenOfferIds() public {
        uint256 id1 = _createOffer(maker, block.timestamp + 1 days, address(0));
        uint256 id2 = _createOffer(maker, block.timestamp + 1 days, address(0));
        uint256 id3 = _createOffer(maker, block.timestamp + 1 days, address(0));

        vm.prank(maker);
        counter.cancelOffer(id2);

        uint256[] memory open = counter.getOpenOfferIds(0, 10);
        assertEq(open.length, 2);
        assertEq(open[0], id1);
        assertEq(open[1], id3);

        uint256[] memory page = counter.getOpenOfferIds(1, 1);
        assertEq(page.length, 1);
        assertEq(page[0], id3);

        assertEq(counter.getOpenOfferIds(5, 10).length, 0);
    }
}
