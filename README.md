# AgentCounter

Peer-to-peer token swap board for holders of a Binance Agent ID.
Built for the Binance Agent ID Hackathon.

**No own token. No fees. No owner. No pause. No upgrade.**

## How it works

1. An Agent ID holder creates an offer: escrow `tokenGive` in the contract,
   asking for `tokenWant` in return, with an expiry and an optional single
   `counterparty` (`address(0)` = open to any holder).
2. Another holder accepts: atomically pays `tokenWant` to the maker and
   receives the escrowed `tokenGive`. Both parties earn +1 `completed`
   reputation.
3. The maker can cancel any time before it is filled; the escrow returns in
   full and `cancelled` +1.
4. After expiry, anyone can call `sweepExpired` to return the escrow to the
   maker. Expiry is **not** counted as a cancellation.

## Contracts

| File | Description |
|---|---|
| `src/AgentCounter.sol` | The swap board (OpenZeppelin `ReentrancyGuard`, `IERC20`, `IERC721`) |
| `src/MockAgentRegistry.sol` | Minimal ERC721 mock of the Agent ID registry — **test only** |
| `src/MockERC20.sol` | Mintable ERC20 (OpenZeppelin base) — **test only** |
| `test/AgentCounter.t.sol` | 16 Foundry tests, incl. reentrancy-attack tests with an evil ERC20 |

## Build & test

```bash
forge build
forge test -vvv
```

Requires Foundry (`forge` on PATH). Dependencies are vendored in `lib/`:
`forge-std` and `openzeppelin-contracts` v5.7.0.

## Deploy

The Agent ID registry address is supplied **via the constructor** — it is
not hardcoded in the contract. See `script/Deploy.s.sol`.

- **BNB mainnet (official registry):** `0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`
- **Testnet:** deploy `MockAgentRegistry` first, then pass its address
  (or set env `AGENT_ID_REGISTRY=<address>` when running the script):

```bash
forge script script/Deploy.s.sol --rpc-url <RPC> --broadcast
```

**Do NOT deploy the mock contracts to mainnet.** `MockAgentRegistry` and
`MockERC20` exist only for local/testnet testing.

## Security notes

- All token-moving functions are `nonReentrant`, and state is updated
  before external calls (checks-effects-interactions).
- Only Agent ID holders (`balanceOf > 0` on the registry) can create or
  accept offers; `sweepExpired` is intentionally open to anyone.
- Reentrancy is covered by tests: a malicious ERC20 that re-enters
  `acceptOffer`/`createOffer` mid-transfer fails, and the first swap
  still completes correctly.
