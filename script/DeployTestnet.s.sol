// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script} from "forge-std/Script.sol";
import {AgentCounter} from "../src/AgentCounter.sol";
import {MockAgentRegistry} from "../src/MockAgentRegistry.sol";
import {MockERC20} from "../src/MockERC20.sol";

/// @notice Testnet-only deploy script for AgentCounter.
/// @dev Deploys, in order: MockAgentRegistry -> AgentCounter (constructor
///      takes the mock registry address) -> MockERC20 mJAGENT -> MockERC20
///      mUSDT. Mints 1.000.000 of each mock token to the deployer.
///      NEVER run against mainnet — mocks are test-only.
///
///      Usage:
///        forge script script/DeployTestnet.s.sol --rpc-url <BSC_TESTNET_RPC> --broadcast
contract DeployTestnet is Script {
    function run()
        external
        returns (MockAgentRegistry registry, AgentCounter counter, MockERC20 mJagent, MockERC20 mUsdt)
    {
        vm.startBroadcast();
        registry = new MockAgentRegistry();
        counter = new AgentCounter(address(registry));
        mJagent = new MockERC20("Mock JAGENT", "mJAGENT");
        mUsdt = new MockERC20("Mock USDT", "mUSDT");
        mJagent.mint(msg.sender, 1_000_000 ether);
        mUsdt.mint(msg.sender, 1_000_000 ether);
        vm.stopBroadcast();
    }
}
