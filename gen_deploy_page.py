#!/usr/bin/env python3
"""Generate a standalone Quetta deploy page for AgentCounter (BSC testnet).

Reads forge build artifacts (bytecode + ABI) and writes a single HTML file
that deploys, from the user's own injected wallet:
  MockAgentRegistry -> AgentCounter(registry) -> MockERC20 mJAGENT
  -> MockERC20 mUSDT, then mints 1,000,000 of each mock token to the deployer.
No private key is ever embedded; signing happens in the user's browser.
"""
import json, pathlib

BASE = pathlib.Path.home() / "workspace" / "agentcounter"
OUT = BASE / "out"

def load(name):
    with open(OUT / f"{name}.sol" / f"{name}.json") as f:
        j = json.load(f)
    return j["abi"], j["bytecode"]["object"]

REG_ABI, REG_BIN = load("MockAgentRegistry")
CTR_ABI, CTR_BIN = load("AgentCounter")
ERC_ABI, ERC_BIN = load("MockERC20")

html = """<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AgentCounter — Deploy Testnet (Quetta)</title>
<script src="https://cdn.jsdelivr.net/npm/ethers@6.13.0/dist/ethers.umd.min.js"></script>
<style>
body{font-family:system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;padding:20px;color:#111;background:#fff}
h1{font-size:22px} p{line-height:1.5}
button{font-size:17px;padding:12px 22px;border:0;border-radius:10px;background:#f0b90b;color:#111;font-weight:700;cursor:pointer;margin:6px 0}
button:disabled{opacity:.5;cursor:default}
#log{white-space:pre-wrap;background:#f6f6f6;border-radius:10px;padding:12px;font-size:13px;line-height:1.6;margin-top:14px}
.ok{color:#0a7d2c}.err{color:#c00}.addr{font-family:monospace;word-break:break-all}
.card{border:1px solid #ddd;border-radius:12px;padding:14px;margin-top:14px}
</style>
</head>
<body>
<h1>AgentCounter — Deploy ke BSC Testnet</h1>
<p>Halaman ini men-deploy 4 kontrak dari <b>dompet kamu sendiri</b> (yang sudah berisi 0,3 tBNB): MockAgentRegistry, AgentCounter, mJAGENT, mUSDT — lalu mencetak 1.000.000 mJAGENT dan 1.000.000 mUSDT ke dompet kamu. Tidak ada private key di halaman ini; semua tanda tangan kamu setujui sendiri di dompet.</p>
<p><b>Langkah:</b> 1) Buka halaman ini di Quetta &nbsp;2) Ketuk "Hubungkan Dompet" &nbsp;3) Ketuk "Deploy Semua" dan setujui tiap permintaan tanda tangan di dompet (total 6 transaksi).</p>
<button id="connect">1. Hubungkan Dompet</button>
<div id="wallet"></div>
<button id="deploy" disabled>2. Deploy Semua (6 transaksi)</button>
<button id="copy" disabled>Salin Hasil</button>
<div id="log">Belum terhubung.</div>
<div id="result"></div>
<script>
const ART = __ART__;
const TESTNET = { chainId: "0x61", chainName: "BNB Smart Chain Testnet",
  nativeCurrency: { name: "tBNB", symbol: "tBNB", decimals: 18 },
  rpcUrls: ["https://data-seed-prebsc-1-s1.binance.org:8545"],
  blockExplorerUrls: ["https://testnet.bscscan.com"] };
const logEl = document.getElementById("log");
const resEl = document.getElementById("result");
function log(m, cls){ const d=document.createElement("div"); if(cls)d.className=cls; d.textContent=m; logEl.appendChild(d); }
let provider, signer, account;
async function ensureTestnet(){
  const net = await provider.getNetwork();
  if (Number(net.chainId) === 97) return;
  try { await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: "0x61" }] }); }
  catch(e){ if (e && e.code === 4902) { await window.ethereum.request({ method: "wallet_addEthereumChain", params: [TESTNET] }); } else throw e; }
}
document.getElementById("connect").onclick = async () => {
  try {
    if (!window.ethereum) { log("Dompet tidak terdeteksi di browser ini. Buka halaman ini di Quetta dengan dompet (MetaMask/OKX) aktif.", "err"); return; }
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send("eth_requestAccounts", []);
    await ensureTestnet();
    signer = await provider.getSigner();
    account = await signer.getAddress();
    const bal = await provider.getBalance(account);
    document.getElementById("wallet").innerHTML = "Dompet: <span class='addr'>" + account + "</span><br>Saldo tBNB: " + ethers.formatEther(bal);
    log("Terhubung: " + account + " — saldo " + ethers.formatEther(bal) + " tBNB", "ok");
    document.getElementById("deploy").disabled = false;
  } catch(e){ log("Gagal terhubung: " + (e && e.message ? e.message : e), "err"); }
};
async function deployOne(label, abi, bin, args){
  log("Men-deploy " + label + "... (setujui di dompet)");
  const f = new ethers.ContractFactory(abi, bin, signer);
  const c = await f.deploy(...args);
  const tx = c.deploymentTransaction();
  log(label + " tx dikirim: " + tx.hash);
  await c.waitForDeployment();
  const addr = await c.getAddress();
  log(label + " jadi: " + addr, "ok");
  return { contract: c, address: addr };
}
document.getElementById("deploy").onclick = async () => {
  const btn = document.getElementById("deploy"); btn.disabled = true;
  try {
    await ensureTestnet();
    const out = {};
    const reg = await deployOne("1/6 MockAgentRegistry", ART.registry.abi, ART.registry.bin, []);
    out.registry = reg.address;
    const ctr = await deployOne("2/6 AgentCounter", ART.counter.abi, ART.counter.bin, [reg.address]);
    out.counter = ctr.address;
    const mj = await deployOne("3/6 mJAGENT", ART.erc20.abi, ART.erc20.bin, ["Mock JAGENT", "mJAGENT"]);
    out.mJAGENT = mj.address;
    const mu = await deployOne("4/6 mUSDT", ART.erc20.abi, ART.erc20.bin, ["Mock USDT", "mUSDT"]);
    out.mUSDT = mu.address;
    log("Mencetak 1.000.000 mJAGENT ke dompet kamu... (setujui di dompet)");
    let tx = await mj.contract.mint(account, ethers.parseEther("1000000")); await tx.wait(); log("mJAGENT dicetak.", "ok");
    log("Mencetak 1.000.000 mUSDT ke dompet kamu... (setujui di dompet)");
    tx = await mu.contract.mint(account, ethers.parseEther("1000000")); await tx.wait(); log("mUSDT dicetak.", "ok");
    log("SELESAI — semua kontrak sudah live di BSC Testnet.", "ok");
    let h = "<div class='card'><b>Alamat kontrak (BSC Testnet):</b><br>";
    for (const [k, v] of Object.entries(out)) {
      h += k + ": <span class='addr'>" + v + "</span> — <a target='_blank' href='https://testnet.bscscan.com/address/" + v + "'>BscScan</a><br>";
    }
    h += "<br>Kirim 4 alamat di atas ke Sol (atau screenshot halaman ini).</div>";
    resEl.innerHTML = h;
    window.__agentcounter = out;
    document.getElementById("copy").disabled = false;
  } catch(e){ log("Gagal: " + (e && e.message ? e.message : e), "err"); btn.disabled = false; }
};
document.getElementById("copy").onclick = async () => {
  const o = window.__agentcounter || {};
  const txt = "AgentCounter BSC Testnet\nMockAgentRegistry: " + (o.registry||"") + "\nAgentCounter: " + (o.counter||"") + "\nmJAGENT: " + (o.mJAGENT||"") + "\nmUSDT: " + (o.mUSDT||"");
  try { await navigator.clipboard.writeText(txt); log("Hasil disalin.", "ok"); }
  catch(e){ log(txt); }
};
</script>
</body>
</html>
"""

art = {
    "registry": {"abi": REG_ABI, "bin": REG_BIN},
    "counter": {"abi": CTR_ABI, "bin": CTR_BIN},
    "erc20": {"abi": ERC_ABI, "bin": ERC_BIN},
}
html = html.replace("__ART__", json.dumps(art))
outdir = BASE / "deploy-quetta"
outdir.mkdir(exist_ok=True)
target = outdir / "index.html"
target.write_text(html)
print("written:", target, "bytes:", target.stat().st_size)
print("registry bin len:", len(REG_BIN), "counter bin len:", len(CTR_BIN), "erc20 bin len:", len(ERC_BIN))
