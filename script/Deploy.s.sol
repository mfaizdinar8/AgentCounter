// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Script} from "forge-std/Script.sol";
import {AgentCounter} from "../src/AgentCounter.sol";

/// @notice Deploy script for AgentCounter.
/// @dev The Agent ID registry address is passed via the constructor —
///      it is NOT hardcoded in the contract. For BNB mainnet use the
///      official registry below. For testnets, deploy MockAgentRegistry
///      first and pass its address instead.
///
///      Usage (testnet, example):
///        forge script script/Deploy.s.sol --rpc-url <RPC> --broadcast
///
///      The deployer needs NO special role: the contract has no owner.
contract Deploy is Script {
    /// @dev Official Binance Agent ID registry on BNB mainnet.
    address public constant MAINNET_AGENT_ID_REGISTRY =
        0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F;

    /// @dev Override with `--sig "run(address)"` or env var to deploy
    ///      against a mock registry on testnet.
    function run() external returns (AgentCounter) {
        address registry = vm.envOr("AGENT_ID_REGISTRY", MAINNET_AGENT_ID_REGISTRY);
        vm.startBroadcast();
        AgentCounter counter = new AgentCounter(registry);
        vm.stopBroadcast();
        return counter;
    }
}
