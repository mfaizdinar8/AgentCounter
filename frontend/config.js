// ============================================================================
// AgentCounter — SATU-SATUNYA file yang perlu diubah setelah deploy kontrak.
// Ganti `contractAddress` (dan `registryAddress` bila ada mock testnet) di bawah,
// lalu deploy ulang frontend. Tidak ada file lain yang menyimpan alamat kontrak.
// ============================================================================
const CONFIG = {
  // ISI ALAMAT TESTNET SETELAH DEPLOY — alamat kontrak AgentCounter di BSC Testnet (chain 97).
  // Saat ini placeholder: frontend tetap bisa dibuka, tapi semua panggilan kontrak
  // akan menampilkan peringatan "kontrak belum dikonfigurasi" sampai alamat ini diisi.
  contractAddress: "0x8EACB8661AE5d9636acc17f96F8B6751b81D7DFc",

  // Alamat registry Agent ID (ERC-721) yang dipakai untuk cek holder via balanceOf().
  // TESTNET: belum ada registry resmi di testnet — isi alamat mock registry testnet
  // setelah tim deploy menyediakannya (placeholder di bawah).
  // MAINNET (resmi, dari dokumentasi kontrak): 0x60b9262456de011f7d15a54cdd8c48baaa8b022f
  registryAddress: "0xbE006BB6B589Be55A094D939cCA4918F982C1e55",

  // Chain ID
  testnetChainId: 97, // BSC Testnet
  mainnetChainId: 56, // BNB Smart Chain mainnet (JANGAN dipakai sebelum audit + persetujuan tim)

  // RPC publik (hanya untuk baca data tanpa wallet; tulis tetap lewat MetaMask)
  testnetRpcUrl: "https://data-seed-prebsc-1-s1.binance.org:8545",
  mainnetRpcUrl: "https://bsc-dataseed.binance.org",

  // Explorer untuk link transaksi
  testnetExplorer: "https://testnet.bscscan.com",
  mainnetExplorer: "https://bscscan.com",

  // Nama jaringan untuk wallet_addEthereumChain
  testnetChainName: "BNB Smart Chain Testnet",
  testnetCurrencySymbol: "tBNB",
  testnetBlockExplorerUrl: "https://testnet.bscscan.com",

  // Resolusi nama .ai (SPACE ID). Endpoint ini best-effort dan belum terverifikasi
  // resmi — bila gagal, frontend otomatis fallback ke alamat terpotong.
  // Alternatif resmi: Web3 Name SDK (@web3-name-sdk/core) — lihat app.js resolveAiName().
  spaceIdApiBase: "https://api.space.id/v1",

  // Minimal ERC-20 ABI (decimals/symbol/approve/allowance/balanceOf) — dipakai app.js.
  erc20Abi: [
    "function decimals() view returns (uint8)",
    "function symbol() view returns (string)",
    "function approve(address spender, uint256 amount) returns (bool)",
    "function allowance(address owner, address spender) view returns (uint256)",
    "function balanceOf(address account) view returns (uint256)"
  ],

  // Minimal ERC-721 ABI untuk cek holder Agent ID.
  erc721Abi: ["function balanceOf(address owner) view returns (uint256)"]
};
