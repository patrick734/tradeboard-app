"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { formatUnits, parseEther, parseUnits, type Address } from "viem";
import { useAccount, useBalance, usePublicClient, useReadContract, useWriteContract } from "wagmi";
import { ELYSIUM, IS_LIVE, SITE } from "@/config/site";
import { erc20Abi } from "@/lib/abis";
import { tradeboard } from "@/lib/coins";
import { explorerTx } from "@/lib/chain";
import { amount as fmt } from "@/lib/format";
import { confirmed, explain, useReadyWallet } from "@/lib/hooks";
import { useQuote, withSlippage } from "@/lib/trades";

const chip = (on: boolean) => `chip ${on ? "border-gold/60 text-gold" : "text-muted"}`;

/** Buy or sell a coin through Tradeboard, with a live quote and a slippage limit; every trade goes on your record. */
export function TradeBox({ coin, symbol, decimals = 18, onDone }: { coin: Address; symbol?: string; decimals?: number; onDone?: () => unknown }) {
  const qc = useQueryClient();
  const pc = usePublicClient({ chainId: ELYSIUM.id });
  const { address } = useAccount();
  const { ensure } = useReadyWallet();
  const { writeContractAsync } = useWriteContract();
  const [side, setSide] = useState<"buy" | "sell">("buy");
  const [amt, setAmt] = useState<string>(SITE.buyAmounts[0]);
  const [slip, setSlip] = useState<number>(SITE.slippages[1]);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; tx?: string } | null>(null);
  const buy = side === "buy";
  const sym = symbol ?? "tokens";
  const hype = useBalance({ address, chainId: ELYSIUM.id, query: { enabled: !!address, refetchInterval: 10_000 } }).data?.value;
  const held = useReadContract({
    address: coin,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [address!],
    chainId: ELYSIUM.id,
    query: { enabled: !!address, refetchInterval: 10_000 },
  }).data as bigint | undefined;
  const feeBps = useReadContract({ ...tradeboard, functionName: "feeBps", query: { enabled: IS_LIVE } }).data as number | undefined;
  const share = useReadContract({ ...tradeboard, functionName: "creatorShareBps", query: { enabled: IS_LIVE } }).data as number | undefined;
  let amountIn = 0n;
  try {
    amountIn = amt ? (buy ? parseEther(amt) : parseUnits(amt, decimals)) : 0n;
  } catch {
    amountIn = 0n;
  }
  const q = useQuote(coin, buy, amountIn);
  const out = q.data;
  const minOut = out != null ? withSlippage(out, slip) : undefined;
  const have = buy ? hype : held;
  const tooMuch = have != null && amountIn > have;
  const noPool = q.isError;

  const pick = (v: string) => (setAmt(v), setMsg(null));
  const switchSide = (s: "buy" | "sell") => {
    setSide(s);
    setMsg(null);
    setAmt(s === "buy" ? SITE.buyAmounts[0] : held ? formatUnits(held, decimals) : "");
  };

  const run = async () => {
    if (minOut == null) return;
    setMsg(null);
    try {
      setBusy("Preparing…");
      await ensure();
      const deadline = BigInt(Math.floor(Date.now() / 1000) + SITE.deadlineSeconds);
      let hash: `0x${string}`;
      if (buy) {
        setBusy("Confirm the buy in your wallet…");
        hash = await writeContractAsync({ ...tradeboard, functionName: "buy", args: [coin, minOut, deadline], value: amountIn });
      } else {
        const allowed = await pc!.readContract({ address: coin, abi: erc20Abi, functionName: "allowance", args: [address!, tradeboard.address] });
        if (allowed < amountIn) {
          setBusy(`Approve ${sym} in your wallet…`);
          const h = await writeContractAsync({ address: coin, abi: erc20Abi, functionName: "approve", args: [tradeboard.address, amountIn], chainId: ELYSIUM.id });
          setBusy("Approving…");
          await confirmed(pc!, h);
        }
        setBusy("Confirm the sell in your wallet…");
        hash = await writeContractAsync({ ...tradeboard, functionName: "sell", args: [coin, amountIn, minOut, deadline] });
      }
      setBusy(buy ? "Buying…" : "Selling…");
      await confirmed(pc!, hash);
      setMsg({ text: buy ? `Bought about ${fmt(out!, decimals)} ${sym}.` : `Sold for about ${fmt(out!)} HYPE.`, tx: hash });
      await Promise.all([qc.invalidateQueries(), onDone?.()]);
    } catch (e) {
      setMsg({ text: explain(e) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-1.5">
        <button onClick={() => switchSide("buy")} className={`btn h-10 ${buy ? "btn-gold" : ""}`}>
          Buy
        </button>
        <button onClick={() => switchSide("sell")} className={`btn h-10 ${!buy ? "btn-sea !bg-sea/15" : ""}`}>
          Sell
        </button>
      </div>
      <div>
        <div className="flex items-center justify-between">
          <span className="label">{buy ? "You pay (HYPE)" : `You sell (${sym})`}</span>
          <span className="num text-[11px] text-muted">{have != null ? `you hold ${buy ? fmt(have) : fmt(have, decimals)}` : ""}</span>
        </div>
        <input
          value={amt}
          onChange={(e) => pick(e.target.value.replace(/[^0-9.]/g, ""))}
          inputMode="decimal"
          aria-label="amount"
          className="num mt-2 h-12 w-full border border-line bg-panel-2 px-3 text-[16px] outline-none focus:border-gold/60"
        />
        <div className="mt-2 flex flex-wrap gap-1.5">
          {buy
            ? SITE.buyAmounts.map((a) => (
                <button key={a} onClick={() => pick(a)} className={chip(amt === a)}>
                  {a}
                </button>
              ))
            : SITE.sellShares.map((p) => (
                <button key={p} onClick={() => held && pick(formatUnits((held * BigInt(p)) / 100n, decimals))} className="chip text-muted" disabled={!held}>
                  {p === 100 ? "all" : `${p}%`}
                </button>
              ))}
        </div>
      </div>
      <div className="num border border-line bg-panel-2 px-3.5 py-3 text-[12.5px] leading-relaxed">
        <div className="flex justify-between">
          <span className="text-muted">You get about</span>
          <b className="text-gold">{noPool ? "—" : out != null ? (buy ? `${fmt(out, decimals)} ${sym}` : `${fmt(out)} HYPE`) : amountIn > 0n ? "…" : "—"}</b>
        </div>
        <div className="flex justify-between">
          <span className="text-muted">At least, with {slip}% slippage</span>
          <span className="text-soft">{minOut != null ? (buy ? fmt(minOut, decimals) : fmt(minOut)) : "—"}</span>
        </div>
        {feeBps != null && (
          <div className="mt-1 text-[11px] text-dim">
            Includes the pool&apos;s own fee and Tradeboard&apos;s {feeBps / 100}%, of which {share != null ? share / 100 : "…"}% goes to the coin&apos;s creator.
          </div>
        )}
        {noPool && <div className="mt-1 text-[11.5px] text-amber">This coin has no Montra pool to trade in.</div>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="label">Slippage</span>
        {SITE.slippages.map((s) => (
          <button key={s} onClick={() => setSlip(s)} className={chip(slip === s)}>
            {s}%
          </button>
        ))}
      </div>
      {tooMuch && <p className="num text-[11.5px] text-amber">More than you hold.</p>}
      <button
        onClick={() => void run()}
        disabled={!IS_LIVE || !!busy || amountIn === 0n || tooMuch || minOut == null}
        className={`btn h-12 w-full ${buy ? "btn-gold" : "btn-sea !bg-sea/15"}`}
      >
        {busy ?? (!IS_LIVE ? "Opens at launch" : buy ? `Buy ${sym}` : `Sell ${sym}`)}
      </button>
      {msg && (
        <p className="num text-[12.5px] text-soft">
          {msg.text}{" "}
          {msg.tx && (
            <a href={explorerTx(msg.tx)} target="_blank" rel="noreferrer" className="text-sea hover:underline">
              tx ↗
            </a>
          )}
        </p>
      )}
      <p className="text-[11px] leading-relaxed text-dim">
        Prices on new coins move fast and you can lose what you put in. Trades go straight through the coin&apos;s Montra pool. Only trades made here go on your record: tokens you
        got elsewhere and sell here aren&apos;t scored.
      </p>
    </div>
  );
}
