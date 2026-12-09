# AgentCounter — Build & Deploy Notes

## Deploy Testnet (BSC testnet, chain 97) — 19 Nov 2026 ~10:00 WIB

### Status: ⏳ MENUNGGU USER — tBNB sudah di dompet user, deploy pindah ke Quetta

- **tBNB TERKONFIRMASI (19 Nov ~14:44 WIB):** user klaim 0,3 tBNB — tx `0x5762cf000178d30ade20d9298d9b8a835c3f746e13b3785ebab26400535e8343` (chain 97, status 1, blok 143601020): dari faucet `0xaa25...1DD3` ke **`0x8d0b9eef531b3da91b86b3615eb9fb2cc39e294c` (dompet HP user)** — BUKAN ke deployer `0x10Cfc...`. Saldo deployer tetap **0 tBNB**. Faucet hanya bisa dipakai dompet EVM yang punya BNB (dompet user), jadi login/deploy PINDAH KE QUETTA pakai dompet user.
- **Halaman deploy Quetta SELESAI:** `~/workspace/agentcounter/deploy-quetta/index.html` (48 KB; generator `gen_deploy_page.py` dari artefak forge `out/`). Satu halaman: connect injected wallet → switch ke BSC testnet → deploy MockAgentRegistry → AgentCounter → mJAGENT → mUSDT → mint 1.000.000 tiap mock token ke deployer; tampilkan 4 alamat + link BscScan + tombol salin. TANPA private key — semua tanda tangan di dompet user (6 transaksi).
- **Link halaman LIVE (19 Nov ~14:55 WIB): https://sonic-antimony-59i2xsc.tmp.now — BERLAKU 60 MENIT (s.d. ~15:55 WIB).** Deploy sementara Vercel (`npx vercel deploy --temporary`, tanpa akun): percobaan pertama gagal "fetch failed" (egress), percobaan kedua sukses. Claim link TIDAK dibagikan ke user (aturan skill). Bila kedaluwarsa sebelum dipakai, deploy ulang perintah yang sama dari `~/workspace/agentcounter/deploy-quetta/`.
- Deployer sekali pakai `0x10Cfc...` kini TIDAK RELEVAN untuk testnet (deploy jalan dari dompet user via halaman Quetta); kuncinya tetap di `.env.testnet` (0600).

RPC testnet **jalan** dari VM (riset sebelumnya yang bilang semua timeout sudah
tidak berlaku hari ini). Deploy script sudah siap + dry-run sukses, tapi
deployer masih 0 tBNB dan **tidak ada jalur faucet headless yang berhasil**.
Deploy nyata, verifikasi, dan uji sanity menunggu user mendanai deployer.

### RPC testnet (dicek 19 Nov 2026 ~09:56 WIB, `cast block-number`)

| Endpoint | Hasil |
|---|---|
| https://data-seed-prebsc-1-s1.binance.org:8545 | ✅ blok 143.562.852 |
| https://data-seed-prebsc-2-s1.binance.org:8545 | ✅ blok 143.562.854 |
| https://bsc-testnet.publicnode.com | ✅ blok 143.562.857 |
| https://endpoints.omniatech.io/v1/bsc/testnet/public | ❌ HTTP 521 (Cloudflare: web server is down) |

RPC utama yang dipakai: `https://data-seed-prebsc-1-s1.binance.org:8545`.

### Deployer sekali pakai (baru, BUKAN dompet user)

- Alamat: `0x10Cfc62480655a0732025b89A88D5e307643C271`
- Saldo: **0 tBNB** (dicek on-chain 19 Nov ~09:57 WIB)
- Private key: tersimpan di `.env.testnet` (chmod 0600) — **tidak pernah
  ditulis di laporan/log/BUILD.md ini**.

### Faucet headless — semua gagal

- `POST https://testnet.bnbchain.org/faucet-smart/api/claim` → mengembalikan
  halaman HTML faucet (bukan JSON); endpoint klaim API tidak tersedia tanpa
  captcha/interaktif.
- `POST https://thirdweb.com/api/faucet` (chainId 97) → respons kosong.
- `POST https://faucet.quicknode.com/api/faucet` → respons kosong; halaman
  faucet QuickNode (HTTP 200) butuh akun + interaksi browser.

### ⏳ Yang harus dilakukan user (satu dari dua)

1. Buka **https://testnet.bnbchain.org/faucet-smart** dari HP, klaim **0,3 tBNB**
   untuk alamat `0x10Cfc62480655a0732025b89A88D5e307643C271`
   (butuh ~0,0006 tBNB untuk seluruh deploy + uji sanity; 0,3 tBNB lebih
   dari cukup), **atau**
2. Klaim di QuickNode faucet (tanpa akun) untuk alamat yang sama.

Setelah terdanai, jalankan dari `~/workspace/agentcounter/`:

```bash
set -a && . ./.env.testnet && set +a
~/.foundry/bin/forge script script/DeployTestnet.s.sol \
  --rpc-url https://data-seed-prebsc-1-s1.binance.org:8545 \
  --private-key "$PRIVATE_KEY" --broadcast
```

Script `script/DeployTestnet.s.sol` (baru, testnet-only) deploy berurutan:
MockAgentRegistry → AgentCounter (constructor pakai alamat mock registry)
→ MockERC20 mJAGENT → MockERC20 mUSDT, lalu mint 1.000.000 mJAGENT +
1.000.000 mUSDT ke deployer. **Jangan pernah jalankan script ini di mainnet.**

### Dry-run (simulasi, tanpa broadcast — 19 Nov ~09:59 WIB)

- `forge script script/DeployTestnet.s.sol` (tanpa `--broadcast`): ✅ sukses,
  simulasi selesai. Alamat hasil simulasi (BUKAN alamat nyata — berubah
  saat broadcast sungguhan): MockAgentRegistry
  `0x344177552c118F24823fb27Fb81EA8D281789631`, AgentCounter
  `0xdEc6E1aca4a6bFb98812063C70cf29519f4D6ed2`, mJAGENT
  `0x92163D537B1BbAbB1E8420F7eE2e17Afd0dd7edB`, mUSDT
  `0x5891dD81683e8E6eF65930364d028856feFf57D9`.
- Estimasi total gas seluruh script: **5.565.169 gas**
  (0,0005565169 BNB pada fee testnet 0,1 gwei).

### Estimasi gas per kontrak (`cast estimate`, via RPC testnet)

| Kontrak | Gas (estimasi) |
|---|---|
| MockAgentRegistry | 460.350 |
| **AgentCounter** | **1.844.380** |
| MockERC20 (masing-masing) | 933.608 |

### Biaya deploy mainnet (PASTI, dari estimasi gas + gas price live)

Gas price BSC mainnet diukur 2× via `~/workspace/bsc_rpc.py`
(`eth_gasPrice`): **0,05 gwei (50.000.000 wei)** — stabil di kedua
pengukuran (~09:57 dan ~10:01 WIB).

- **Deploy AgentCounter di mainnet: 1.844.380 gas × 0,05 gwei
  = 0,000092219 BNB** (~92.219 gwei total).
- Seluruh script testnet bila dihitung pada gas price mainnet:
  5.565.169 × 0,05 gwei = 0,00027825845 BNB (hanya referensi — mock TIDAK
  di-deploy ke mainnet; mainnet hanya AgentCounter saja).
- ⚠️ Angka gas di atas adalah **estimasi** (`eth_estimateGas` + simulasi
  forge), bukan gas aktual broadcast — karena deploy nyata terblokir
  pendanaan. Gas aktual saat broadcast nanti bisa berbeda sedikit
  (biasanya ±1–2%); biaya mainnet final dihitung ulang dari gas aktual
  setelah deploy testnet berhasil.

### Verifikasi source (BscScan testnet) — BELUM DILAKUKAN (menunggu deploy)

Rencana: `forge verify-contract --verifier sourcify --chain-id 97`
(Sourcify tampil terverifikasi di BscScan testnet); bila gagal, coba
Etherscan V2 API tanpa key.

### Uji sanity (testnet) — BELUM DILAKUKAN (menunggu deploy + dana)

Rencana: alamat test kedua (disimpan di `.env.testnet`), mint mock ID +
mock token ke keduanya, lalu `cast send`: createOffer → acceptOffer,
cek `getReputation` berubah.

### Build & test lokal

- `forge build`: ✅ OK.
- `forge test`: ✅ **16/16 lolos** (termasuk tes serangan reentrancy).
