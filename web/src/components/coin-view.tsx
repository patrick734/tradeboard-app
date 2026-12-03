"use client";

import type { Address } from "viem";
import { useAccount, useReadContract } from "wagmi";
import { IS_LIVE } from "@/config/site";
import { tradeboard, useCoin, useNames } from "@/lib/coins";
import { explorerAddress } from "@/lib/chain";
import { amount as fmt, short } from "@/lib/format";
import { useMarketPrice } from "@/lib/pool";
import { signed, tone, valued, toPosition } from "@/lib/trades";
import { Leaderboard } from "./board-boxes";
import { ClaimBox } from "./claim-box";
import { CoinArt } from "./coin-art";
import { TradeBox } from "./trade-box";
import { Stat } from "./ui";

/** A coin's page: trade it, see its traders ranked, and your own record. */
export function CoinView({ coin }: { coin: Address }) {
  const { address } = useAccount();
  const c = useCoin(coin);
  const price = useMarketPrice(coin);
  const q = { enabled: IS_LIVE, refetchInterval: 12_000 };
  const volume = useReadContract({ ...tradeboard, functionName: "volume", args: [coin], query: q }).data as bigint | undefined;
  const traders = useReadContract({ ...tradeboard, functionName: "traderCount", args: [coin], query: q }).data as bigint | undefined;
  const raw = useReadContract({ ...tradeboard, functionName: "positionOf", args: [coin, address!], query: { ...q, enabled: IS_LIVE && !!address } }).data;
  const mineP = raw ? toPosition(raw) : undefined;
  const v = mineP ? valued(mineP, price) : undefined;
  const creatorName = useNames(c.creator ? [c.creator] : [])(c.creator ?? "");
  const mine = !!address && !!c.creator && address.toLowerCase() === c.creator.toLowerCase();
  const dec = c.decimals ?? 18;
  return (
    <div className="space-y-4">
      <div className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-4">
          <CoinArt src={c.image} symbol={c.symbol} size={72} />
          <div className="min-w-0 flex-1">
            <span className="label">Tradeboard</span>
            <h1 className="mt-1 break-words text-[24px] font-semibold tracking-tight sm:text-[32px]">
              {c.name ?? "…"} <span className="text-gold">{c.symbol ? `$${c.symbol}` : ""}</span>
            </h1>
            {c.description && <p className="mt-1 line-clamp-2 text-[13.5px] leading-relaxed text-soft">{c.description}</p>}
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <Stat label="Traded here" accent="gold" value={`${fmt(volume ?? 0n)} HYPE`} sub={`${String(traders ?? 0n)} traders`} />
          <Stat
            label="Your result"
            value={v && mineP && mineP.trades > 0 ? <span className={tone(v.total)}>{signed(v.total, (x) => fmt(x))}</span> : "—"}
            sub={mineP && mineP.trades > 0 ? `HYPE · ${mineP.trades} trade${mineP.trades === 1 ? "" : "s"}` : "no trades here yet"}
          />
          <Stat
            label="Creator"
            value={c.creator ? (creatorName ?? short(c.creator)) : c.loading ? "…" : "none"}
            sub={c.creator ? "earns half of each trade fee" : "this coin names no creator"}
          />
          <Stat
            label="Coin"
            accent="sea"
            value={short(coin)}
            sub={
              <a href={explorerAddress(coin)} target="_blank" rel="noreferrer" className="hover:text-sea">
                explorer ↗
              </a>
            }
          />
        </div>
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_400px]">
        <div className="panel p-4 sm:p-5">
          <span className="label block">Leaderboard · {c.symbol ? `$${c.symbol}` : "this coin"}</span>
          <div className="mt-3">
            <Leaderboard coin={coin} decimals={dec} symbol={c.symbol} />
          </div>
        </div>
        <div className="space-y-4">
          <div className="panel p-4 sm:p-5">
            <TradeBox coin={coin} symbol={c.symbol} decimals={dec} />
          </div>
          {c.creator && (
            <div className="panel p-4 sm:p-5">
              <span className="label">{mine ? "Your share of Tradeboard's fees" : "The creator's earnings"}</span>
              <div className="mt-3">
                <ClaimBox creator={c.creator} mine={mine} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
