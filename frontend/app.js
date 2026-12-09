// AgentCounter frontend — static, no backend, no secrets.
// Semua alamat & ABI dibaca dari config.js / abi.js. Tulis on-chain hanya via MetaMask.
"use strict";

const ZERO = "0x0000000000000000000000000000000000000000";
const $ = (id) => document.getElementById(id);

let provider = null;      // BrowserProvider (MetaMask) bila terhubung
let readProvider = null;  // JsonRpcProvider publik — untuk baca board tanpa wallet
let signer = null;
let account = null;
let contract = null;      // AgentCounter (read) — signer dipakai saat transaksi
let registry = null;

const isConfigured = () =>
  CONFIG.contractAddress && CONFIG.contractAddress.toLowerCase() !== ZERO;

// ---------- util ----------
const shortAddr = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : "—");
const isAddress = (a) => { try { return !!a && ethers.isAddress(a); } catch { return false; } };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const explorerTx = (hash) => `${CONFIG.testnetExplorer}/tx/${hash}`;
const explorerAddr = (addr) => `${CONFIG.testnetExplorer}/address/${addr}`;

function fmtRemaining(expirySec) {
  const now = Math.floor(Date.now() / 1000);
  const diff = Number(expirySec) - now;
  if (diff <= 0) return "kedaluwarsa";
  const d = Math.floor(diff / 86400), h = Math.floor((diff % 86400) / 3600), m = Math.floor((diff % 3600) / 60);
  return d > 0 ? `${d}h ${h}j ${m}m` : h > 0 ? `${h}j ${m}m` : `${m}m`;
}

// ---------- SPACE ID .ai name resolution (best-effort, selalu fallback) ----------
// Riset: SPACE ID tidak mempublikasikan endpoint REST reverse-resolve yang stabil
// untuk .ai; jalur resminya adalah Web3 Name SDK (@web3-name-sdk/core, getDomainName).
// Endpoint api.space.id di bawah ini adalah kandidat yang belum terverifikasi —
// dari VM ini host-nya bahkan tidak terjangkau. Karena itu resolveAiName():
//   1. coba 1-2 kandidat endpoint REST (timeout 5 detik),
//   2. bila semuanya gagal / tidak ada nama → fallback alamat terpotong,
//   3. TIDAK PERNAH throw — board tidak boleh rusak karena resolve gagal.
const nameCache = new Map();
async function fetchWithTimeout(url, ms = 5000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetch(url, { signal: ctrl.signal }); return r.ok ? await r.json() : null; }
  catch { return null; } finally { clearTimeout(t); }
}
async function resolveAiName(address) {
  if (!address) return "—";
  if (nameCache.has(address)) return nameCache.get(address);
  let name = null;
  try {
    const candidates = [
      `${CONFIG.spaceIdApiBase}/getName?tld=ai&address=${address}`,
      `${CONFIG.spaceIdApiBase}/getName?address=${address}&tld=ai`
    ];
    for (const url of candidates) {
      const data = await fetchWithTimeout(url);
      const n = data && (data.name || data.data?.name || data.result?.name || data.domain);
      if (typeof n === "string" && n.length > 0) { name = n; break; }
    }
    // TODO (bila .ai resmi lewat SPACE ID SDK): ganti blok di atas dengan
    //   import { SID } from "@web3-name-sdk/core"; const sid = new SID({ provider });
    //   name = await sid.getDomainName({ address, tld: "ai" });
    // SDK itu on-chain dan tidak bergantung pada endpoint REST yang belum terverifikasi.
  } catch { name = null; }
  const display = name || shortAddr(address);
  nameCache.set(address, display);
  return display;
}

// ---------- token helpers ----------
const tokenMetaCache = new Map();
async function tokenMeta(tokenAddr) {
  if (tokenMetaCache.has(tokenAddr)) return tokenMetaCache.get(tokenAddr);
  const meta = { decimals: 18, symbol: shortAddr(tokenAddr) };
  try {
    const t = new ethers.Contract(tokenAddr, CONFIG.erc20Abi, readProvider);
    try { meta.decimals = Number(await t.decimals()); } catch { /* fallback 18 */ }
    try { const s = await t.symbol(); if (s) meta.symbol = s; } catch { /* fallback alamat */ }
  } catch { /* token tidak bisa dibaca — tetap tampilkan alamat terpotong */ }
  tokenMetaCache.set(tokenAddr, meta);
  return meta;
}
const fmtAmount = (raw, decimals) => {
  try { return ethers.formatUnits(raw, decimals); } catch { return String(raw); }
};

// ---------- providers / kontrak ----------
function initReadOnly() {
  readProvider = new ethers.JsonRpcProvider(CONFIG.testnetRpcUrl);
  if (isConfigured()) {
    contract = new ethers.Contract(CONFIG.contractAddress, AGENT_COUNTER_ABI, readProvider);
    registry = new ethers.Contract(CONFIG.registryAddress, CONFIG.erc721Abi, readProvider);
  }
  $("contractAddrLabel").textContent = isConfigured() ? CONFIG.contractAddress : "belum dikonfigurasi";
  $("registryAddrLabel").textContent =
    (CONFIG.registryAddress && CONFIG.registryAddress.toLowerCase() !== ZERO) ? CONFIG.registryAddress : "belum dikonfigurasi";
  $("configWarning").hidden = isConfigured();
}

async function checkHolder(addr) {
  const badge = $("holderBadge");
  if (!isConfigured() || !registry || CONFIG.registryAddress.toLowerCase() === ZERO) {
    badge.textContent = "registry belum dikonfigurasi"; badge.className = "badge"; return false;
  }
  try {
    const bal = await registry.balanceOf(addr);
    const ok = bal > 0n;
    badge.textContent = ok ? `✓ Agent ID holder (${bal})` : "✗ Bukan holder Agent ID";
    badge.className = "badge " + (ok ? "ok" : "no");
    return ok;
  } catch (e) {
    badge.textContent = "gagal cek holder"; badge.className = "badge"; return false;
  }
}

async function connectWallet() {
  if (!window.ethereum) { alert("MetaMask tidak terdeteksi. Pasang MetaMask dulu, lalu refresh halaman ini."); return; }
  try {
    provider = new ethers.BrowserProvider(window.ethereum);
    const accounts = await provider.send("eth_requestAccounts", []);
    account = accounts[0];
    signer = await provider.getSigner();
    $("walletAddress").textContent = shortAddr(account);
    $("walletInfo").hidden = false;
    $("btnConnect").textContent = "Terhubung ✓";
    await ensureTestnet();
    await checkHolder(account);
    await refreshBoard();
    await refreshMyOffers();
  } catch (e) { alert("Gagal connect wallet: " + (e?.message || e)); }
}

async function ensureTestnet() {
  const net = await provider.getNetwork();
  const showSwitch = Number(net.chainId) !== CONFIG.testnetChainId;
  $("btnSwitchChain").hidden = !showSwitch;
  if (showSwitch) {
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: "0x" + CONFIG.testnetChainId.toString(16) }]
      });
      $("btnSwitchChain").hidden = true;
    } catch (e) {
      if (e?.code === 4902) await addTestnetChain();
      // code 4001 = user menolak switch — biarkan tombol switch tampil
    }
  }
}
async function addTestnetChain() {
  try {
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: "0x" + CONFIG.testnetChainId.toString(16),
        chainName: CONFIG.testnetChainName,
        nativeCurrency: { name: "BNB", symbol: CONFIG.testnetCurrencySymbol, decimals: 18 },
        rpcUrls: [CONFIG.testnetRpcUrl],
        blockExplorerUrls: [CONFIG.testnetBlockExplorerUrl]
      }]
    });
    $("btnSwitchChain").hidden = true;
  } catch (e) { alert("Gagal menambah BSC Testnet: " + (e?.message || e)); }
}

// ---------- board ----------
let lastOffers = [];
async function refreshBoard() {
  const status = $("boardStatus"), table = $("boardTable"), body = $("boardBody");
  if (!isConfigured()) {
    status.textContent = "Board nonaktif — alamat kontrak belum diisi di config.js.";
    table.hidden = true; return;
  }
  status.textContent = "Memuat penawaran…";
  try {
    const ids = await contract.getOpenOfferIds(0, 50);
    lastOffers = [];
    body.innerHTML = "";
    if (ids.length === 0) {
      status.textContent = "Belum ada penawaran terbuka. Jadilah yang pertama membuat penawaran!";
      table.hidden = true; await refreshMyOffers(); return;
    }
    table.hidden = false;
    status.textContent = `${ids.length} penawaran terbuka (klik Refresh untuk memperbarui).`;
    for (const id of ids) {
      const o = await contract.getOffer(id);
      lastOffers.push({ id: Number(id), ...o });
    }
    // Reputasi + nama maker + meta token dibaca paralel per baris
    for (const o of lastOffers) {
      const [name, rep, metaGive, metaWant] = await Promise.all([
        resolveAiName(o.maker),
        contract.getReputation(o.maker).catch(() => ({ completed: 0n, cancelled: 0n })),
        tokenMeta(o.tokenGive),
        tokenMeta(o.tokenWant)
      ]);
      const isMine = account && o.maker.toLowerCase() === account.toLowerCase();
      const restricted = o.counterparty !== ZERO;
      const canAccept = account && !isMine && (!restricted || o.counterparty.toLowerCase() === account.toLowerCase());
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="mono">#${o.id}</td>
        <td><strong>${esc(name)}</strong><span class="sub mono">${esc(shortAddr(o.maker))}</span>${restricted ? `<span class="sub">🔒 khusus ${esc(shortAddr(o.counterparty))}</span>` : ""}</td>
        <td>✅ ${rep.completed} selesai<br>❌ ${rep.cancelled} batal</td>
        <td><strong>${esc(fmtAmount(o.amountGive, metaGive.decimals))} ${esc(metaGive.symbol)}</strong><span class="sub mono">${esc(shortAddr(o.tokenGive))}</span></td>
        <td><strong>${esc(fmtAmount(o.amountWant, metaWant.decimals))} ${esc(metaWant.symbol)}</strong><span class="sub mono">${esc(shortAddr(o.tokenWant))}</span></td>
        <td>${esc(fmtRemaining(o.expiry))}<span class="sub">${new Date(Number(o.expiry) * 1000).toLocaleString("id-ID")}</span></td>
        <td>${isMine ? `<span class="sub">penawaran Anda</span>`
          : canAccept ? `<button class="btn small primary" data-accept="${o.id}">Accept</button>`
          : `<button class="btn small" disabled>${account ? "bukan untuk Anda" : "connect dulu"}</button>`}</td>`;
      body.appendChild(tr);
    }
    body.querySelectorAll("[data-accept]").forEach((b) =>
      b.addEventListener("click", () => acceptOffer(Number(b.dataset.accept))));
    await refreshMyOffers();
  } catch (e) {
    status.textContent = "Gagal memuat board: " + (e?.message || e);
  }
}

async function acceptOffer(offerId) {
  if (!signer) { alert("Hubungkan wallet dulu."); return; }
  const o = lastOffers.find((x) => x.id === offerId);
  if (!o) return;
  if (!confirm(`Terima penawaran #${offerId}?\nAnda membayar ${fmtAmount(o.amountWant, (await tokenMeta(o.tokenWant)).decimals)} tokenWant ke maker dan menerima escrow tokenGive.\nPastikan alamat token sudah Anda verifikasi di BscScan!`)) return;
  try {
    const write = new ethers.Contract(CONFIG.contractAddress, AGENT_COUNTER_ABI, signer);
    // Tak perlu approve di sini? Perlu: acceptOffer menarik tokenWant dari taker.
    const want = new ethers.Contract(o.tokenWant, CONFIG.erc20Abi, signer);
    const meta = await tokenMeta(o.tokenWant);
    const allowance = await want.allowance(account, CONFIG.contractAddress);
    if (allowance < o.amountWant) {
      $("boardStatus").textContent = `Approve tokenWant untuk #${offerId}…`;
      const txA = await want.approve(CONFIG.contractAddress, o.amountWant);
      await txA.wait();
    }
    const tx = await write.acceptOffer(offerId);
    $("boardStatus").innerHTML = `Accept #${offerId} terkirim: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${esc(tx.hash)}</a> — menunggu konfirmasi…`;
    await tx.wait();
    $("boardStatus").innerHTML = `✅ Penawaran #${offerId} berhasil diterima. <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">Lihat di BscScan</a>`;
    await refreshBoard();
  } catch (e) { $("boardStatus").textContent = "Accept gagal: " + (e?.reason || e?.message || e); }
}

// ---------- create offer ----------
async function approveGive() {
  const st = $("createStatus");
  if (!signer) { alert("Hubungkan wallet dulu."); return; }
  const tokenGive = $("inTokenGive").value.trim();
  const amountGive = $("inAmountGive").value.trim();
  if (!isAddress(tokenGive)) { st.textContent = "Alamat tokenGive tidak valid."; return; }
  if (!amountGive || Number(amountGive) <= 0) { st.textContent = "Jumlah tokenGive harus > 0."; return; }
  try {
    const meta = await tokenMeta(tokenGive);
    const raw = ethers.parseUnits(amountGive, meta.decimals);
    const token = new ethers.Contract(tokenGive, CONFIG.erc20Abi, signer);
    const allowance = await token.allowance(account, CONFIG.contractAddress);
    if (allowance >= raw) { st.textContent = `Allowance sudah cukup (${fmtAmount(allowance, meta.decimals)} ${meta.symbol}). Lanjut ke Create Offer.`; return; }
    st.textContent = `Approve ${amountGive} ${meta.symbol} untuk kontrak… (konfirmasi di MetaMask)`;
    const tx = await token.approve(CONFIG.contractAddress, raw);
    st.innerHTML = `Approve terkirim: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${esc(tx.hash)}</a> — menunggu konfirmasi…`;
    await tx.wait();
    st.textContent = `✅ Approve selesai. Sekarang klik "2. Create Offer".`;
  } catch (e) { st.textContent = "Approve gagal: " + (e?.reason || e?.message || e); }
}

async function createOffer() {
  const st = $("createStatus");
  if (!signer) { alert("Hubungkan wallet dulu."); return; }
  const tokenGive = $("inTokenGive").value.trim();
  const tokenWant = $("inTokenWant").value.trim();
  const amountGive = $("inAmountGive").value.trim();
  const amountWant = $("inAmountWant").value.trim();
  const days = Number($("inDays").value);
  const counterparty = $("inCounterparty").value.trim() || ZERO;
  if (!isAddress(tokenGive) || !isAddress(tokenWant)) { st.textContent = "Alamat tokenGive / tokenWant tidak valid."; return; }
  if (tokenGive.toLowerCase() === tokenWant.toLowerCase()) { st.textContent = "tokenGive dan tokenWant tidak boleh sama."; return; }
  if (!amountGive || Number(amountGive) <= 0 || !amountWant || Number(amountWant) <= 0) { st.textContent = "Jumlah harus > 0."; return; }
  if (!days || days < 1 || days > 365) { st.textContent = "Masa berlaku harus 1–365 hari."; return; }
  if (counterparty !== ZERO && !isAddress(counterparty)) { st.textContent = "Alamat counterparty tidak valid (kosongkan bila terbuka)."; return; }
  try {
    const metaGive = await tokenMeta(tokenGive);
    const metaWant = await tokenMeta(tokenWant);
    const rawGive = ethers.parseUnits(amountGive, metaGive.decimals);
    const rawWant = ethers.parseUnits(amountWant, metaWant.decimals);
    const expiry = Math.floor(Date.now() / 1000) + days * 86400;
    const write = new ethers.Contract(CONFIG.contractAddress, AGENT_COUNTER_ABI, signer);
    st.textContent = "Mengirim createOffer… (konfirmasi di MetaMask; pastikan approve sudah dilakukan)";
    const tx = await write.createOffer(tokenGive, rawGive, tokenWant, rawWant, expiry, counterparty);
    st.innerHTML = `createOffer terkirim: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${esc(tx.hash)}</a> — menunggu konfirmasi…`;
    const rc = await tx.wait();
    st.innerHTML = `✅ Penawaran dibuat! <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">Lihat di BscScan</a>`;
    await refreshBoard();
  } catch (e) { st.textContent = "Create offer gagal: " + (e?.reason || e?.message || e); }
}

// ---------- penawaranku ----------
async function refreshMyOffers() {
  const box = $("myOffersStatus"), list = $("myOffersList");
  list.innerHTML = "";
  if (!account) { box.textContent = "Hubungkan wallet untuk melihat penawaran Anda."; return; }
  if (!isConfigured()) { box.textContent = "Kontrak belum dikonfigurasi."; return; }
  const mine = lastOffers.filter((o) => o.maker.toLowerCase() === account.toLowerCase());
  if (mine.length === 0) { box.textContent = "Anda belum punya penawaran aktif."; return; }
  box.textContent = `${mine.length} penawaran aktif milik Anda:`;
  for (const o of mine) {
    const [mg, mw] = await Promise.all([tokenMeta(o.tokenGive), tokenMeta(o.tokenWant)]);
    const div = document.createElement("div");
    div.className = "offer-row";
    div.innerHTML = `<span><strong>#${o.id}</strong> — beri ${esc(fmtAmount(o.amountGive, mg.decimals))} ${esc(mg.symbol)} ↔ minta ${esc(fmtAmount(o.amountWant, mw.decimals))} ${esc(mw.symbol)} · sisa ${esc(fmtRemaining(o.expiry))}</span>
      <button class="btn small danger" data-cancel="${o.id}">Cancel</button>`;
    list.appendChild(div);
  }
  list.querySelectorAll("[data-cancel]").forEach((b) =>
    b.addEventListener("click", () => cancelOffer(Number(b.dataset.cancel))));
}
async function cancelOffer(offerId) {
  if (!confirm(`Batalkan penawaran #${offerId}? Escrow token Anda akan kembali penuh.`)) return;
  try {
    const write = new ethers.Contract(CONFIG.contractAddress, AGENT_COUNTER_ABI, signer);
    const tx = await write.cancelOffer(offerId);
    $("myOffersStatus").innerHTML = `Cancel #${offerId} terkirim: <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">${esc(tx.hash)}</a>`;
    await tx.wait();
    $("myOffersStatus").textContent = `✅ Penawaran #${offerId} dibatalkan, escrow kembali.`;
    await refreshBoard();
  } catch (e) { $("myOffersStatus").textContent = "Cancel gagal: " + (e?.reason || e?.message || e); }
}

// ---------- reputasi ----------
async function checkReputation() {
  const addr = $("inRepAddress").value.trim();
  const out = $("repResult");
  if (!isAddress(addr)) { out.textContent = "Masukkan alamat wallet yang valid (0x…)."; return; }
  if (!isConfigured()) { out.textContent = "Kontrak belum dikonfigurasi."; return; }
  try {
    const [rep, name] = await Promise.all([contract.getReputation(addr), resolveAiName(addr)]);
    out.innerHTML = `<strong>${esc(name)}</strong> <span class="mono">${esc(shortAddr(addr))}</span><br>
      ✅ Completed: <strong>${rep.completed}</strong> &nbsp;·&nbsp; ❌ Cancelled: <strong>${rep.cancelled}</strong><br>
      <a href="${explorerAddr(addr)}" target="_blank" rel="noopener">Lihat di BscScan</a>`;
  } catch (e) { out.textContent = "Gagal cek reputasi: " + (e?.message || e); }
}

// ---------- init ----------
$("btnConnect").addEventListener("click", connectWallet);
$("btnSwitchChain").addEventListener("click", ensureTestnet);
$("btnRefresh").addEventListener("click", refreshBoard);
$("btnApprove").addEventListener("click", approveGive);
$("btnCreate").addEventListener("click", createOffer);
$("btnCheckRep").addEventListener("click", checkReputation);
if (window.ethereum) {
  window.ethereum.on("accountsChanged", () => window.location.reload());
  window.ethereum.on("chainChanged", () => window.location.reload());
}
initReadOnly();
refreshBoard();
