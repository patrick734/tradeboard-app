"use client";

import Link from "next/link";
import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE, SITE } from "@/config/site";
import { ago, tradeboard, useNames, useTickers } from "@/lib/coins";
import { amount as fmt, short } from "@/lib/format";
import { useNow } from "@/lib/hooks";
import { useMarketPrice } from "@/lib/pool";
import { signed, tone, useBoard, usePortfolio, valued, type Position } from "@/lib/trades";
import { ClaimBox } from "./claim-box";
import { Section } from "./ui";

const hype = (v: bigint) => fmt(v);

/** A coin's traders, ranked by result: realized profit plus what the tokens still open are worth at the pool price, minus their cost. */
export function Leaderboard({ coin, decimals = 18, symbol }: { coin: Address; decimals?: number; symbol?: string }) {
  const { address } = useAccount();
  const now = useNow();
  const price = useMarketPrice(coin);
  const { rows, isLoading } = useBoard(coin, price);
  const shown = rows.slice(0, SITE.boardShown);
  const names = useNames(shown.map((r) => r.wallet));
  const me = address?.toLowerCase();
  const myRank = rows.findIndex((r) => r.wallet.toLowerCase() === me);
  const sym = symbol ? `$${symbol}` : "tokens";
  if (!IS_LIVE) return <p className="text-[13px] text-muted">The leaderboard appears here once Tradeboard is live.</p>;
  if (isLoading) return <p className="text-[13px] text-muted">Loading…</p>;
  if (!rows.length) return <p className="text-[13px] text-muted">Nobody has traded this coin here yet. The first trade puts you on the board.</p>;
  return (
    <div className="space-y-2">
      <div className="hidden grid-cols-[2.2rem_1.4fr_1fr_1fr_1fr] gap-2 px-1 text-[10.5px] uppercase tracking-[0.12em] text-dim sm:grid">
        <span>#</span>
        <span>Trader</span>
        <span className="text-right">Result</span>
        <span className="text-right">Realized</span>
        <span className="text-right">Still open</span>
      </div>
      <div className="divide-y divide-line border-y border-line">
        {shown.map((r, i) => {
          const mine = r.wallet.toLowerCase() === me;
          return (
            <div
              key={r.wallet}
              data-trader={r.wallet}
              className={`num grid grid-cols-[2.2rem_1fr_auto] gap-x-2 gap-y-0.5 px-1 py-2.5 text-[12.5px] sm:grid-cols-[2.2rem_1.4fr_1fr_1fr_1fr] sm:items-center ${mine ? "bg-gold/5" : ""}`}
            >
              <span className={i < 3 ? "text-gold" : "text-muted"}>{i + 1}</span>
              <span className="min-w-0">
                <span className={`block truncate ${mine ? "text-gold" : "text-soft"}`}>{mine ? "you" : (names(r.wallet) ?? short(r.wallet))}</span>
                <span className="block text-[11px] text-dim">
                  {r.p.trades} trade{r.p.trades === 1 ? "" : "s"} · {fmt(r.p.spent)} HYPE in · {ago(r.p.lastTrade, now)}
                </span>
              </span>
              <b className={`text-right ${tone(r.total)}`}>{signed(r.total, hype)} HYPE</b>
              <span className={`col-start-2 text-[11.5px] sm:col-start-auto sm:text-right sm:text-[12.5px] ${tone(r.p.realized)}`}>
                <span className="text-dim sm:hidden">realized </span>
                {signed(r.p.realized, hype)}
              </span>
              <span className="text-right text-[11.5px] text-muted sm:text-[12.5px]">
                {r.p.held > 0n ? (
                  <>
                    {fmt(r.p.held, decimals)} <span className="text-dim">≈ {fmt(r.open)} HYPE</span>
                  </>
                ) : (
                  "closed"
                )}
              </span>
            </div>
          );
        })}
      </div>
      <p className="text-[11.5px] leading-relaxed text-dim">
        {rows.length} trader{rows.length === 1 ? "" : "s"}
        {myRank >= SITE.boardShown ? ` · you're #${myRank + 1}` : ""}. Result = profit booked on sells (average cost) plus open {sym} valued at the pool price
        {price == null ? " (no pool price right now)" : ""}, minus their cost. Only trades made through Tradeboard count.
      </p>
    </div>
  );
}

function PositionRow({ coin, p, ticker }: { coin: Address; p: Position; ticker?: string }) {
  const price = useMarketPrice(coin);
  const v = valued(p, price);
  return (
    <Link href={`/coin/${coin}`} className="num grid grid-cols-[1fr_auto] gap-x-3 gap-y-0.5 py-2.5 text-[12.5px] hover:bg-panel-2 sm:grid-cols-[1.2fr_1fr_1fr_1fr] sm:items-center">
      <span className="text-soft">
        {ticker ?? short(coin)}
        <span className="block text-[11px] text-dim">
          {p.trades} trade{p.trades === 1 ? "" : "s"} · {fmt(p.spent)} in · {fmt(p.received)} out
        </span>
      </span>
      <b className={`text-right ${tone(v.total)}`}>{signed(v.total, hype)} HYPE</b>
      <span className={`text-[11.5px] sm:text-right sm:text-[12.5px] ${tone(p.realized)}`}>
        <span className="text-dim">realized </span>
        {signed(p.realized, hype)}
      </span>
      <span className="text-right text-[11.5px] text-muted sm:text-[12.5px]">{p.held > 0n ? `${fmt(p.held)} open ≈ ${fmt(v.open)} HYPE` : "closed"}</span>
    </Link>
  );
}

export function MyTrades({ index }: { index: string }) {
  const { address } = useAccount();
  const list = usePortfolio(address);
  const tickers = useTickers(list.map((x) => x.coin));
  const realized = list.reduce((a, x) => a + x.p.realized, 0n);
  return (
    <Section
      id="mine"
      index={index}
      title="My trades"
      right={list.length ? <span className={`num text-[11.5px] ${tone(realized)}`}>{signed(realized, hype)} HYPE realized</span> : undefined}
    >
      {!address ? (
        <p className="text-[13px] text-muted">Connect your wallet to see your record.</p>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          {list.length ? (
            <div className="divide-y divide-line border-y border-line">
              {list.map((x) => (
                <PositionRow key={x.coin} coin={x.coin} p={x.p} ticker={tickers(x.coin)} />
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-muted">You haven&apos;t traded through Tradeboard yet. Open a coin to make your first trade.</p>
          )}
          <div>
            <span className="label">If you launched a coin: your share of Tradeboard&apos;s fees on it</span>
            <div className="mt-3">
              <ClaimBox creator={address} mine />
            </div>
          </div>
        </div>
      )}
    </Section>
  );
}

/** Coins traded here, busiest first. */
export function TopCoins({ index }: { index: string }) {
  const count = useReadContract({ ...tradeboard, functionName: "coinCount", query: { enabled: IS_LIVE, refetchInterval: 15_000 } }).data as bigint | undefined;
  const q = useReadContract({ ...tradeboard, functionName: "coins", args: [0n, count ?? 0n], query: { enabled: IS_LIVE && !!count, refetchInterval: 15_000 } });
  const d = q.data as readonly [readonly Address[], readonly bigint[], readonly bigint[]] | undefined;
  const rows = (d?.[0] ?? []).map((coin, i) => ({ coin, volume: d![1][i], traders: Number(d![2][i]) }));
  rows.sort((a, b) => (b.volume > a.volume ? 1 : b.volume < a.volume ? -1 : 0));
  const shown = rows.slice(0, SITE.coinsShown);
  const tickers = useTickers(shown.map((r) => r.coin));
  return (
    <Section id="coins" index={index} title="Coins traded here" right={<span className="num text-[11.5px] text-muted">{String(count ?? 0n)} in all</span>}>
      {!shown.length ? (
        <p className="text-[13px] text-muted">{!IS_LIVE ? "Coins appear here once Tradeboard is live." : "No trades yet. Open a coin to make the first one."}</p>
      ) : (
        <div className="divide-y divide-line border-y border-line">
          {shown.map((r, i) => (
            <Link key={r.coin} href={`/coin/${r.coin}`} className="num grid grid-cols-[2rem_1fr_auto] items-center gap-2 py-2.5 text-[12.5px] hover:bg-panel-2">
              <span className="text-muted">{i + 1}</span>
              <span className="truncate text-soft">{tickers(r.coin) ?? short(r.coin)}</span>
              <span className="text-right text-muted">
                <span className="text-gold">{fmt(r.volume)} HYPE</span> · {r.traders} trader{r.traders === 1 ? "" : "s"}
              </span>
            </Link>
          ))}
        </div>
      )}
    </Section>
  );
}
