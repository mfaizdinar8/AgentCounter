# AgentCounter — Frontend (statis, tanpa backend, tanpa secret)

Papan penawaran OTC peer-to-peer untuk pemegang Binance Agent ID.
Kontrak: `AgentCounter.sol` (BSC Testnet, chain 97). Demo hackathon — testnet only.

## File

| File | Isi |
| --- | --- |
| `index.html` | Struktur halaman + banner peringatan risiko |
| `app.js` | Semua logika: connect wallet, board, create/accept/cancel, reputasi |
| `config.js` | **SATU-SATUNYA tempat alamat kontrak** — lihat bawah |
| `abi.js` | ABI AgentCounter (digenerate dari `out/AgentCounter.sol/AgentCounter.json`) |
| `style.css` | Tampilan |

Dependensi eksternal hanya satu: **ethers.js v6.13.4 via CDN jsDelivr** (pinned di `index.html`).
Tidak ada build step, tidak ada backend, tidak ada private key.

## Cara ganti alamat kontrak (setelah tim deploy selesai)

1. Buka `config.js`, isi dua field ini:
   ```js
   contractAddress: "0x...",  // alamat AgentCounter di BSC Testnet
   registryAddress: "0x...",  // alamat mock registry Agent ID testnet
   ```
   Alamat resmi registry **mainnet** (hanya sebagai referensi, jangan dipakai di testnet):
   `0x60b9262456de011f7d15a54cdd8c48baaa8b022f`
2. Tidak ada file lain yang perlu diubah — `app.js` membaca semuanya dari `CONFIG`.
3. Deploy ulang (lihat bawah) atau, bila deploy via Vercel + Git, cukup push commit.

## Regenerasi ABI (bila kontrak berubah)

```bash
cd ~/workspace/agentcounter
export PATH="$HOME/.foundry/bin:$PATH"
forge build
python3 -c "
import json
d = json.load(open('out/AgentCounter.sol/AgentCounter.json'))
open('frontend/abi.js','w').write(
  '// AgentCounter ABI — generated from out/AgentCounter.sol/AgentCounter.json (forge build).\n'
  'const AGENT_COUNTER_ABI = ' + json.dumps(d['abi']) + ';\n')"
```

## Menjalankan lokal

```bash
cd frontend
python3 -m http.server 8000
# buka http://localhost:8000 (bukan file:// — fetch & MetaMask butuh http(s))
```

## Deploy ulang (Vercel)

```bash
# dari ~/workspace/agentcounter/frontend — deploy statis, tanpa build:
vercel deploy --prod   # atau lewat dashboard Vercel (project agentcounter-frontend)
```

## Catatan

- **SPACE ID .ai:** resolusi nama memakai kandidat endpoint REST `api.space.id/v1/getName`
  yang **belum terverifikasi resmi** dan tidak terjangkau dari VM ini. `app.js` selalu
  fallback ke alamat terpotong (`0x1234…abcd`) dan tidak pernah membiarkan kegagalan
  resolve merusak board. Jalur resmi yang direkomendasikan: Web3 Name SDK
  (`@web3-name-sdk/core`, `getDomainName({ address, tld: "ai" })`) — lihat TODO di `app.js`.
- **Accept offer** otomatis approve `tokenWant` bila allowance belum cukup, lalu `acceptOffer`.
- **Create offer** dua langkah: `Approve tokenGive` → `Create Offer` (escrow ke kontrak).
- **Reputasi** dibaca on-chain via `getReputation` (completed / cancelled).
- Peringatan risiko tampil permanen di atas halaman (wajib aturan hackathon).
