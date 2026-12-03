/**
 * Every setting for the Tradeboard site lives here. Until Tradeboard's address is set, the site shows its pre-launch state.
 */

export const SITE = {
  brand: {
    name: "Tradeboard",
    ticker: "BOARD",
    tagline: "Trade any Montra coin on Elysium and get an on-chain record of every trade: cost, profit and loss, and a leaderboard of every coin's traders.",
  },

  /** On-chain addresses on Elysium mainnet (chain 99901). Empty = not deployed yet. */
  addresses: {
    tradeboard: "0xDf00C18f2Ab78Bb9429C53a72fAE6dD4d2D9f620" as `0x${string}` | "",
    feeVault: "0x0216e25477C83Bb3134E7e8C761633afe4B0E5eC" as `0x${string}` | "",
    /** The $BOARD token, once launched on Montra. */
    token: "0x7Bf3F85eDEBFcC585939481e37e1463b9Bc0Ea42" as `0x${string}` | "",
  },
  /** Block Tradeboard was deployed at. */
  deployBlock: 16448150,

  /** Montra's pools (Uniswap v4): read for each coin's live price. */
  montra: {
    poolManager: "0xE2e105d3F7209A9DA11f83cCf3E7398a753823F1" as `0x${string}`,
    hook: "0x6b1216A40B65c83e9c9e18a562C446697B8cf8EC" as `0x${string}`,
    fee: 8388608,
    tickSpacing: 200,
  },

  /** ElyNames on Elysium, for showing names next to wallets. */
  elyNames: {
    resolver: "0xa4E247B5ACE7c8dCD0215018B296e6FBE2AD0B25" as `0x${string}`,
    reverse: "0xCa82F7456C08E7412F5F861D1eBA488428D9f283" as `0x${string}`,
  },

  /** How ipfs:// links (coin metadata and images) are fetched. */
  ipfsGateway: "https://ipfs.io/ipfs/",
  /** Quick picks for buying, in HYPE. */
  buyAmounts: ["0.1", "0.5", "1", "5"],
  /** Quick picks for selling, in percent of what you hold. */
  sellShares: [25, 50, 100],
  /** Slippage choices, in percent. */
  slippages: [1, 3, 5, 10],
  /** How long a trade may wait to confirm before it's refused, in seconds. */
  deadlineSeconds: 300,
  /** How many of a coin's traders are read for its leaderboard (the newest beyond this aren't ranked). */
  boardScan: 500,
  /** How many leaderboard rows to show. */
  boardShown: 25,
  /** How many coins the home page lists. */
  coinsShown: 30,

  links: {
    /** The site's own address: share cards and links on X point here. NEXT_PUBLIC_SITE_URL overrides it. */
    site: process.env.NEXT_PUBLIC_SITE_URL || "https://tradeboard.example",
    montraTrade: "https://montramarkets.xyz",
    x: "",
    telegram: "",
  },
} as const;

/** Elysium mainnet (Kinetiq's Hyperliquid L2). */
export const ELYSIUM = {
  id: 99901,
  name: "Elysium",
  rpc: process.env.NEXT_PUBLIC_ELYSIUM_RPC_URL || "https://rpc.elysium.kinetiq.xyz",
  explorer: "https://elysium.kinetiq.xyz/explorer",
  multicall3: "0xcA11bde05977b3631167028862bE2a173976CA11" as `0x${string}`,
} as const;

/** Live once Tradeboard's address is set. */
export const IS_LIVE = Boolean(SITE.addresses.tradeboard);
