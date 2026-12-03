import type { Metadata } from "next";
import { Bullets, DocLayout, type DocSection } from "@/components/doc-layout";
import { ELYSIUM, SITE } from "@/config/site";
import { explorerAddress } from "@/lib/chain";

export const metadata: Metadata = { title: `Docs · ${SITE.brand.name}` };

function A({ address }: { address?: string }) {
  if (!address) return <span className="num text-[12px] text-dim">at launch</span>;
  return (
    <a href={explorerAddress(address)} target="_blank" rel="noreferrer" className="num break-all text-[12px] text-sea hover:underline">
      {address} ↗
    </a>
  );
}

export default function Docs() {
  const t = SITE.brand.ticker;
  const sections: DocSection[] = [
    {
      id: "what",
      title: "What Tradeboard does",
      body: (
        <p>
          Tradeboard is a router for any coin launched on Montra on Elysium (chain {ELYSIUM.id}) that keeps a record of every trade made through it. Each coin gets a leaderboard of
          its traders, built from the contract&apos;s own records.
        </p>
      ),
    },
    {
      id: "trade",
      title: "Trading",
      body: (
        <Bullets
          items={[
            <>Open a coin, pick Buy or Sell, enter the amount and your slippage. The quote comes from the pool itself and includes every fee.</>,
            <>Sells need an approval the first time. Tokens and HYPE go straight to your wallet.</>,
          ]}
        />
      ),
    },
    {
      id: "record",
      title: "Records and results",
      body: (
        <Bullets
          items={[
            <>Each buy adds the HYPE you paid to your cost and the tokens to your open amount.</>,
            <>Each sell books profit or loss at average cost: what you got for the tokens minus what they cost you on average.</>,
            <>If you sell more than you bought here, only the part bought here is scored; the rest isn&apos;t counted either way.</>,
            <>Result = profit booked on sells plus what your open tokens are worth at the pool price, minus their cost. The leaderboard ranks by it.</>,
          ]}
        />
      ),
    },
    {
      id: "token",
      title: `Fees and $${t}`,
      body: (
        <p>
          Each trade pays 0.3% (capped at 1%). Half goes to the coin&apos;s creator, who can claim it any time; the rest goes to the fee vault, which sends it only to the treasury.
          ${t} is Tradeboard&apos;s token on Montra.
        </p>
      ),
    },
    {
      id: "contracts",
      title: "Contracts & addresses",
      body: (
        <div className="space-y-2">
          {[
            ["Tradeboard", SITE.addresses.tradeboard],
            ["Fee vault", SITE.addresses.feeVault],
            [`$${t} token`, SITE.addresses.token],
          ].map(([k, v]) => (
            <div key={k} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-line pb-2">
              <span className="text-text">{k}</span>
              <A address={v || undefined} />
            </div>
          ))}
        </div>
      ),
    },
    {
      id: "devs",
      title: "For developers",
      body: (
        <p>
          <span className="num">buy(coin, minOut, deadline)</span> (payable), <span className="num">sell(coin, amount, minOut, deadline)</span>,{" "}
          <span className="num">quoteBuy</span> / <span className="num">quoteSell</span> (revert with <span className="num">QuoteResult</span>),{" "}
          <span className="num">claim(creator)</span>. Reads: <span className="num">positionOf(coin, trader)</span>, <span className="num">board(coin, start, limit)</span>,{" "}
          <span className="num">portfolio(trader)</span>, <span className="num">coins(start, limit)</span>, <span className="num">volume</span>,{" "}
          <span className="num">traderCount</span>. Event: <span className="num">Traded</span>.
        </p>
      ),
    },
  ];
  return (
    <DocLayout
      label="Docs"
      title={`How ${SITE.brand.name} works`}
      summary={<p>A router for any Montra coin that keeps an on-chain record of every trade: profit and loss at average cost, and a leaderboard for every coin.</p>}
      sections={sections}
    />
  );
}
