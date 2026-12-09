// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// src/MockAgentRegistry.sol

/// @title MockAgentRegistry
/// @notice Minimal ERC721-like mock of the Binance Agent ID registry,
///         for local testing only.
/// @dev MOCK — JANGAN dipakai di mainnet. This is NOT the real registry.
///      It only implements the parts AgentCounter relies on
///      (balanceOf / ownerOf) plus a mint helper.
contract MockAgentRegistry {
    mapping(uint256 => address) private _owners;
    mapping(address => uint256) private _balances;
    uint256 private _nextTokenId = 1;

    event Transfer(address indexed from, address indexed to, uint256 indexed tokenId);

    /// @notice Mint one Agent ID to `to`. Anyone may call this in tests.
    function mint(address to) external returns (uint256 tokenId) {
        require(to != address(0), "mint to zero");
        tokenId = _nextTokenId;
        _nextTokenId++;
        _owners[tokenId] = to;
        _balances[to]++;
        emit Transfer(address(0), to, tokenId);
    }

    function balanceOf(address owner) external view returns (uint256) {
        require(owner != address(0), "balance query for zero address");
        return _balances[owner];
    }

    function ownerOf(uint256 tokenId) external view returns (address) {
        address owner = _owners[tokenId];
        require(owner != address(0), "nonexistent token");
        return owner;
    }
}

